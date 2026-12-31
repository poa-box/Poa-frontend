import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { zeroHash } from 'viem';
import { SubjectType, encodeAutomaticPaymasterData, encodeSolidarityOnboardingPaymasterData, encodeOrgDeployPaymasterData } from './paymasterData';
import { hashUserOperationV07 } from '@poa-box/core/accounts/userop-v07';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import {
  registrationNetwork, getRegistrationTerms, checkRegistrationCoverage, recheckSignedRegistration,
} from './automaticSponsorship';

vi.mock('viem', async original => {
  const actual = await original();
  return { ...actual, keccak256: value => value === '0xfacade'
    ? '0x33b73f9f2b1478e2bdfe7763d1aa7f2110d357f3854c3a0059ad5c81e2ed7c58' : actual.keccak256(value) };
});

const sponsor = registrationNetwork.paymasterAddress;
const lens = '0x47318384694A34e8A0debaC4d9e42cd27ECBD9a8';
const day = 21111n;
const timestamp = day * 86400n + 1n;
const number = 123n;
function context() {
  const userOp = {
    sender: '0x' + '44'.repeat(20), nonce: 0n,
    factory: registrationNetwork.factoryAddress, factoryData: '0x' + '12'.repeat(132), callData: '0x1234',
    callGasLimit: 300000n, verificationGasLimit: 1500000n, preVerificationGas: 100000n,
    maxFeePerGas: 1575000000n, maxPriorityFeePerGas: 1575000000n,
    paymaster: sponsor, paymasterData: encodeAutomaticPaymasterData(SubjectType.ONBOARDING, Number(day)),
    paymasterVerificationGasLimit: 500000n, paymasterPostOpGasLimit: 100000n,
    signature: '0x1234face',
  };
  const responses = {
    hub: sponsor,
    getAutomaticBudget: [25_000_000_000_000_000n, 0n, Number(day)],
    getOnboardingConfig: {
      currentDay: Number(day), attemptsToday: 0n, dailyCreationLimit: 1000n, accountRegistry: registrationNetwork.registryAddress,
      enabled: true, maxGasPerCreation: 10n ** 16n,
    },
    getSolidarityFund: { balance: 10n ** 18n, distributionPaused: false },
    wouldValidate: [true, 'Onboarding'],
  };
  const publicClient = {
    getBytecode: vi.fn(async () => '0xfacade'),
    getChainId: vi.fn(async () => 100),
    getBlock: vi.fn(async () => ({ timestamp, number })),
    readContract: vi.fn(async ({ functionName }) => responses[functionName]),
  };
  const bundlerClient = { getUserOperationGasPrice: vi.fn(async () => ({ standard: {
    maxFeePerGas: 1_600_000_000n, maxPriorityFeePerGas: 1_600_000_000n,
  } })) };
  return { ...registrationNetwork, responses, publicClient, bundlerClient, userOp, userOpHash: hashUserOperationV07(userOp, ENTRY_POINT_ADDRESS, 100) };
}

beforeEach(() => vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No issuer service'); })));
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

describe('Gnosis registration sponsorship', () => {
  it.each(['factoryAddress', 'paymasterAddress', 'registryAddress'])('rejects a different %s before reading the sponsor', async field => {
    const c = context();
    c[field] = lens;
    await expect(getRegistrationTerms(c)).rejects.toThrow(/cover account/);
    expect(c.publicClient.readContract).not.toHaveBeenCalled();
  });

  it.each([
    ['v23', { getAutomaticBudget: undefined }],
    ['wrong lens', { hub: lens }],
    ['disabled', { getAutomaticBudget: [0n, 0n, 0] }],
    ['spent', { getAutomaticBudget: [4_000_000_000_000_000n, 1n, Number(day)] }],
    ['unfunded', { getSolidarityFund: { balance: 0n, distributionPaused: false } }],
    ['paused', { getSolidarityFund: { balance: 10n ** 18n, distributionPaused: true } }],
  ])('hides coverage when %s', async (_, override) => {
    const c = context();
    Object.assign(c.responses, override);
    await expect(getRegistrationTerms(c)).rejects.toThrow(/cover account/);
  });

  it.each([
    { enabled: false }, { accountRegistry: sponsor }, { maxGasPerCreation: 1n }, { attemptsToday: 1000n },
  ])('respects the onboarding configuration %o', async override => {
    const c = context();
    Object.assign(c.responses.getOnboardingConfig, override);
    await expect(getRegistrationTerms(c)).rejects.toThrow(/cover account/);
  });

  it.each([undefined, '0x', '0x1234'])('does not trust missing or mismatched lens bytecode (%s)', async code => {
    const c = context();
    c.publicClient.getBytecode.mockResolvedValue(code);
    await expect(getRegistrationTerms(c)).rejects.toThrow();
    expect(c.publicClient.getBytecode).toHaveBeenCalledWith({ address: lens, blockNumber: number });
  });

  it('checks the quoted price at the exact budget boundary before offering account creation', async () => {
    const c = context();
    c.responses.getAutomaticBudget = [3_937_500_000_000_000n, 0n, Number(day)];
    await expect(getRegistrationTerms(c)).rejects.toThrow();
    c.bundlerClient.getUserOperationGasPrice.mockResolvedValue({ standard: {
      maxFeePerGas: 1_575_000_000n, maxPriorityFeePerGas: 1_575_000_000n,
    } });
    await expect(getRegistrationTerms(c)).resolves.toMatchObject({ paymasterAddress: sponsor });
    c.bundlerClient.getUserOperationGasPrice.mockResolvedValue({ standard: {
      maxFeePerGas: 1_600_000_001n, maxPriorityFeePerGas: 1n,
    } });
    c.responses.getAutomaticBudget = [10n ** 18n, 0n, Number(day)];
    await expect(getRegistrationTerms(c)).rejects.toThrow();
  });

  it('uses one block for the hub and lens and resets prior-day counters', async () => {
    const c = context();
    c.responses.getAutomaticBudget = [4_000_000_000_000_000n, 4_000_000_000_000_000n, Number(day) - 1];
    Object.assign(c.responses.getOnboardingConfig, { attemptsToday: 1000n, currentDay: Number(day) - 1 });
    expect(await getRegistrationTerms(c)).toEqual({ paymasterAddress: sponsor, paymasterData: c.userOp.paymasterData });
    for (const [request] of c.publicClient.readContract.mock.calls) {
      expect(request).toMatchObject({ blockNumber: number, address: request.functionName === 'hub' ? lens : sponsor });
    }
  });

  it('previews the unsigned request twice at the latest block and sends no assertion to the RPC', async () => {
    const c = context();
    await checkRegistrationCoverage(c);
    await recheckSignedRegistration(c);
    expect(c.publicClient.getBlock).toHaveBeenCalledTimes(2);
    expect(c.publicClient.readContract).toHaveBeenCalledTimes(2);
    for (const [request] of c.publicClient.readContract.mock.calls) {
      expect(request).toMatchObject({ address: lens, functionName: 'wouldValidate', blockNumber: number });
      expect(request.args).toEqual([zeroHash, expect.objectContaining({ signature: '0x' }), 3_937_500_000_000_000n]);
    }
    expect(c.userOp.signature).toBe('0x1234face');
  });

  it.each([false, undefined, 'true', 1])('stops before signing if coverage is not confirmed (%s)', async result => {
    const c = context();
    c.publicClient.readContract.mockResolvedValue([result, 'Denied']);
    await expect(checkRegistrationCoverage(c)).rejects.toThrow(/passkey is saved/);
  });

  it.each([
    { chainId: 42161 }, { block: { number, timestamp: '1234' } }, { block: { timestamp } },
    { block: { number, timestamp: (day + 1n) * 86400n - 60n } },
    { block: { number, timestamp: (day + 1n) * 86400n } },
    { op: { paymaster: lens } },
    { op: { factory: sponsor } }, { op: { authorization: {} } }, { op: { paymasterData: '0x' } },
  ])('rejects mismatched fields or an expiring day %o', async ({ chainId, block, op }) => {
    const c = context();
    if (chainId) c.publicClient.getChainId.mockResolvedValue(chainId);
    if (block) c.publicClient.getBlock.mockResolvedValue(block);
    Object.assign(c.userOp, op);
    await expect(checkRegistrationCoverage(c)).rejects.toThrow();
    expect(c.publicClient.readContract).not.toHaveBeenCalled();
  });

  it('requires the exact signed hash even for another eligible operation', async () => {
    const c = context();
    await checkRegistrationCoverage(c);
    c.userOp.maxPriorityFeePerGas--;
    await expect(recheckSignedRegistration(c)).rejects.toThrow();
    expect(c.publicClient.readContract).toHaveBeenCalledOnce();
  });

  it('does not send if the daily allowance runs out or the UTC window closes while signing', async () => {
    const c = context();
    await checkRegistrationCoverage(c);
    c.publicClient.readContract.mockResolvedValueOnce(false);
    await expect(recheckSignedRegistration(c)).rejects.toThrow();
    c.publicClient.getBlock.mockResolvedValue({ number, timestamp: (day + 1n) * 86400n - 30n });
    await expect(recheckSignedRegistration(c)).rejects.toThrow();
    expect(c.publicClient.readContract).toHaveBeenCalledTimes(2);
  });

  it('keeps a stale session error when an RPC request finishes after navigation', async () => {
    const c = context();
    let active = true;
    c.guard = () => { if (!active) throw new Error('Session changed'); };
    c.publicClient.readContract.mockImplementation(async () => { active = false; throw new Error('RPC failed'); });
    await expect(recheckSignedRegistration(c)).rejects.toThrow('Session changed');
  });
});

describe('v24 automatic sponsorship payload', () => {
  it.each([
    [SubjectType.ONBOARDING, encodeSolidarityOnboardingPaymasterData, '03'],
    [SubjectType.ORG_DEPLOY, encodeOrgDeployPaymasterData, '04'],
  ])('keeps subject %s distinct from approved version 1 even with trailing data', (subject, legacy, byte) => {
    const fields = '00'.repeat(32) + byte + '00'.repeat(44);
    expect(legacy()).toBe('0x01' + fields);
    expect(encodeAutomaticPaymasterData(subject, 0x10203)).toBe('0x02' + fields + '504f413400010203');
  });

  it.each([0, -1, 1.5, '12', 2 ** 32])('rejects invalid day %s', invalid => {
    expect(() => encodeAutomaticPaymasterData(SubjectType.ONBOARDING, invalid)).toThrow();
  });

  it.each([0, 1, 2, 5, 6])('does not enable other subjects (%s)', subject => {
    expect(() => encodeAutomaticPaymasterData(subject, Number(day))).toThrow();
  });
});
