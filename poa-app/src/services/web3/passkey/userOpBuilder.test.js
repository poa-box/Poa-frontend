import { describe, expect, it, vi } from 'vitest';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { SubjectType, encodeAutomaticPaymasterData, encodeOrgDeployPaymasterData, encodeSolidarityOnboardingPaymasterData } from '@/services/web3/passkey/paymasterData';
import { isPaymasterRejection, requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import { buildSolidarityRegistrationOp, buildUserOp, buildUserOpWithFallback } from '@/services/web3/passkey/userOpBuilder';

const FACTORY = '0x1111111111111111111111111111111111111111';
const FACTORY_DATA = '0x12345678' + 'aa'.repeat(128);
const MAX_QUOTE = { maxFeePerGas: 1_600_000_000n, maxPriorityFeePerGas: 1_600_000_000n };
const ESTIMATE = { callGasLimit: 80_000n, verificationGasLimit: 150_000n, preVerificationGas: 45_000n };

function registration() {
  return {
    sender: '0x2222222222222222222222222222222222222222',
    paymasterAddress: '0x3333333333333333333333333333333333333333',
    paymasterData: encodeSolidarityOnboardingPaymasterData(),
    callData: '0xabcdef',
    initCode: FACTORY + FACTORY_DATA.slice(2),
    publicClient: { readContract: vi.fn().mockResolvedValue(0n) },
    bundlerClient: {
      getUserOperationGasPrice: vi.fn().mockResolvedValue({ standard: MAX_QUOTE }),
      estimateUserOperationGas: vi.fn().mockResolvedValue(ESTIMATE),
    },
  };
}

describe.each([buildUserOp, buildUserOpWithFallback])('%s postOp gas', build => {
  it.each([
    [undefined, 100_000n],
    [0n, 80_000n],
    [61_130n, 80_000n],
    [100_000n, 110_000n],
    [140_000n, 150_000n],
    [150_000n, 150_000n],
  ])('uses an in-range starting value and buffers %s to %s', async (estimate, expected) => {
    const params = registration();
    params.bundlerClient.estimateUserOperationGas.mockResolvedValue({ ...ESTIMATE, paymasterPostOpGasLimit: estimate });
    const op = await build(params);
    expect(params.bundlerClient.estimateUserOperationGas).toHaveBeenCalledWith(expect.objectContaining({
      paymaster: params.paymasterAddress, paymasterPostOpGasLimit: 100_000n,
    }));
    expect(op.paymaster).toBe(params.paymasterAddress);
    expect(op.paymasterPostOpGasLimit).toBe(expected);
  });

  it('leaves a self-funded operation free of paymaster fields even if the estimator supplies them', async () => {
    const params = registration();
    params.bundlerClient.estimateUserOperationGas.mockResolvedValue({
      ...ESTIMATE, paymasterPostOpGasLimit: 175_000n, paymasterVerificationGasLimit: 100_000n,
    });
    const op = await build({ ...params, paymasterAddress: undefined });
    expect(op).not.toHaveProperty('paymaster');
    expect(op).not.toHaveProperty('paymasterPostOpGasLimit');
    expect(op).not.toHaveProperty('paymasterVerificationGasLimit');
  });
});

describe('paymaster refusal handling', () => {
  it('refuses to clip a required estimate above the limit', async () => {
    const params = registration();
    params.bundlerClient.estimateUserOperationGas.mockResolvedValue({ paymasterPostOpGasLimit: 150_001n });
    await expect(buildUserOp(params)).rejects.toMatchObject({ code: 'SPONSOR_POST_OP_LIMIT' });
  });

  it('tries the next entry when the first estimate exceeds the limit', async () => {
    const params = registration();
    params.bundlerClient.estimateUserOperationGas.mockResolvedValueOnce({ ...ESTIMATE, paymasterPostOpGasLimit: 150_001n });
    const entries = [encodeOrgDeployPaymasterData(), params.paymasterData];
    const op = await buildUserOpWithFallback({ ...params, paymasterDataEntries: entries });
    expect(op.paymasterData).toBe(entries[1]);
    expect(op.paymasterPostOpGasLimit).toBe(100_000n);
    expect(params.bundlerClient.estimateUserOperationGas).toHaveBeenCalledTimes(2);
    expect(params.publicClient.readContract).toHaveBeenCalledTimes(1);
    expect(params.bundlerClient.getUserOperationGasPrice).toHaveBeenCalledTimes(1);
  });

  it('retains the refusal if no sponsorship entry fits and the caller permits self-payment', async () => {
    const params = registration();
    params.bundlerClient.estimateUserOperationGas.mockResolvedValueOnce({ ...ESTIMATE, paymasterPostOpGasLimit: 150_001n });
    const authorization = { nonce: 22 };
    const op = await buildUserOpWithFallback({
      ...params, initCode: '0x', authorization, dummySignatureLength: 65,
    });
    expect(op.authorization).toEqual(authorization);
    expect(op.signature).toBe('0x' + 'ff'.repeat(65));
    expect(op).not.toHaveProperty('paymaster');
    expect(isPaymasterRejection(op.paymasterRejection)).toBe(true);
    expect({ ...op }).not.toHaveProperty('paymasterRejection');
  });
});

describe('automatic registration', () => {
  const signup = () => ({ ...registration(), paymasterData: encodeAutomaticPaymasterData(SubjectType.ONBOARDING, 20818) });
  it.each([MAX_QUOTE, { maxFeePerGas: 1_575_000_000n, maxPriorityFeePerGas: 1_575_000_000n }, { maxFeePerGas: 1n, maxPriorityFeePerGas: 0n }])(
    'fixes every gas field without a bundler override for %o',
    async quote => {
      const params = signup();
      params.bundlerClient.getUserOperationGasPrice.mockResolvedValue({ standard: quote });
      const op = await buildSolidarityRegistrationOp(params);
      expect(params.publicClient.readContract).toHaveBeenCalledWith(expect.objectContaining({
        address: ENTRY_POINT_ADDRESS, functionName: 'getNonce', args: [params.sender, 0n],
      }));
      expect(params.bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
      expect(op).toMatchObject({
        sender: params.sender, nonce: 0n, factory: FACTORY, factoryData: FACTORY_DATA, callData: params.callData,
        paymaster: params.paymasterAddress, paymasterData: params.paymasterData,
        ...quote, callGasLimit: 300_000n, verificationGasLimit: 1_500_000n, preVerificationGas: 100_000n,
        paymasterVerificationGasLimit: 500_000n, paymasterPostOpGasLimit: 100_000n,
      });
      expect(requiredPrefund(op)).toBe(2_500_000n * quote.maxFeePerGas);
    },
  );

  it.each([
    undefined, null, {}, { maxFeePerGas: 1n }, { maxPriorityFeePerGas: 1n },
    { ...MAX_QUOTE, maxFeePerGas: 1_600_000_001n },
    { ...MAX_QUOTE, maxPriorityFeePerGas: 1_600_000_001n },
    { maxFeePerGas: 0n, maxPriorityFeePerGas: 0n },
    { maxFeePerGas: 2n, maxPriorityFeePerGas: 3n },
    { ...MAX_QUOTE, maxPriorityFeePerGas: -1n },
    { ...MAX_QUOTE, maxFeePerGas: '50000' },
    { ...MAX_QUOTE, maxPriorityFeePerGas: 1 },
  ])('refuses a missing or invalid standard fee quote %o', async standard => {
    const params = signup();
    params.bundlerClient.getUserOperationGasPrice.mockResolvedValue({ standard });
    await expect(buildSolidarityRegistrationOp(params)).rejects.toThrow(/cover account creation/);
    expect(params.bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
  });

  it('refuses unavailable prices while preserving general account defaults', async () => {
    const params = signup();
    params.bundlerClient.getUserOperationGasPrice.mockRejectedValue(new Error('Unavailable'));
    await expect(buildSolidarityRegistrationOp(params)).rejects.toThrow(/cover account creation/);
    expect(params.bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
    const op = await buildUserOp({ ...params, paymasterAddress: undefined });
    expect(op.maxFeePerGas).toBe(500_000_000n);
    expect(op.maxPriorityFeePerGas).toBe(100_000_000n);
  });

  it('rejects an account with prior operations', async () => {
    const params = signup();
    params.publicClient.readContract.mockResolvedValueOnce(1n);
    await expect(buildSolidarityRegistrationOp(params)).rejects.toThrow(/new account/);
  });

  it.each([{ paymasterData: encodeSolidarityOnboardingPaymasterData() }, { initCode: '0x' }, { initCode: FACTORY }, { paymasterData: '0x' }, { paymasterAddress: undefined }])(
    'does not silently switch an incomplete registration to self-payment',
    async missing => {
      const params = signup();
      await expect(buildSolidarityRegistrationOp({ ...params, ...missing })).rejects.toThrow(/incomplete|already exists/);
      expect(params.publicClient.readContract).not.toHaveBeenCalled();
    },
  );
});
