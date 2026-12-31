import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { print } from 'graphql';
import { p256 } from '@noble/curves/p256';
import { OrgRegistryAbi } from '@poa-box/core/abis/OrgRegistry';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { UniversalAccountRegistryAbi } from '@poa-box/core/abis/UniversalAccountRegistry';
import { getNetworkByChainId } from '@/config/networks';
import { ENTRY_POINT_ADDRESS, MAX_USEROP_GAS } from '@/config/passkey';
import { getClient } from '@/util/apolloClient';
import { createChainClients } from '@/services/web3/utils/chainClients';
import { signUserOpWithPasskey } from '@/services/web3/passkey/passkeySign';
import { ORG_DEPLOYER, registrationNetwork } from '@/services/web3/passkey/automaticSponsorship';
import { preparePasskeyOrgDeployment } from '@/services/web3/domain/passkeyOrgDeployment';
import { buildUserOpWithFallback, getUserOpHash } from '@/services/web3/passkey/userOpBuilder';
import {
  readLaunchAddresses, checkRegistries, prepareRegistration, prepareAccount,
} from '@/services/web3/domain/orgLaunchAccount';

vi.mock('@/util/apolloClient', () => ({ getClient: vi.fn() }));
vi.mock('@/services/web3/utils/chainClients', () => ({ createChainClients: vi.fn() }));
vi.mock('@/services/web3/passkey/passkeySign', () => ({ signUserOpWithPasskey: vi.fn() }));

const network = getNetworkByChainId(100);
const address = digit => '0x' + digit.repeat(40);
const account = address('1');
const addresses = {
  orgDeployerAddress: address('2'), registryAddress: address('3'), orgRegistryAddress: address('4'),
  paymasterHubProxy: address('5'), factoryAddress: address('6'),
};
const orgId = ethers.utils.id('test-org');
const username = 'founder';
const registration = { username, register: false };
const point = Buffer.from(p256.getPublicKey('01'.padStart(64, '0'), false)).toString('hex');
const passkey = {
  accountAddress: account, credentialChainId: 42161, salt: '0', rawCredentialId: 'AQID',
  credentialId: ethers.utils.keccak256([1, 2, 3]),
  publicKeyX: '0x' + point.slice(2, 66), publicKeyY: '0x' + point.slice(66),
};
const guard = vi.fn();

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network request'); }));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('launch sources', () => {
  const manager = { orgDeployerProxy: addresses.orgDeployerAddress, globalAccountRegistryProxy: addresses.registryAddress,
    orgRegistryProxy: addresses.orgRegistryAddress, paymasterHubProxy: addresses.paymasterHubProxy };

  it('reads the selected endpoint once and only requests a factory for passkeys', async () => {
    const query = vi.fn(async ({ variables }) => ({ data: { poaManagerContracts: [manager],
      passkeyAccountFactories: variables.passkey ? [{ id: addresses.factoryAddress }] : undefined } }));
    getClient.mockReturnValue({ query });
    expect(await readLaunchAddresses(network, true)).toEqual(addresses);
    expect((await readLaunchAddresses(network, false)).factoryAddress).toBeUndefined();
    expect(getClient).toHaveBeenCalledWith(network.subgraphUrl);
    expect(query).toHaveBeenCalledTimes(2);
    const document = print(query.mock.calls[0][0].query);
    expect(document).toContain('passkeyAccountFactories(first: 1) @include(if: $passkey)');
    expect(document).not.toMatch(/beacons|totalAccounts/);
    expect(query.mock.calls[0][0].fetchPolicy).toBe('network-only');
  });

  it.each(['orgDeployerProxy', 'orgRegistryProxy', 'globalAccountRegistryProxy'])('blocks a missing %s', async key => {
    getClient.mockReturnValue({ query: async () => ({ data: { poaManagerContracts: [{
      ...manager, [key]: ethers.constants.AddressZero,
    }] } }) });
    await expect(readLaunchAddresses(network, false)).rejects.toThrow(/launch service/);
  });
});

// Use the real ethers adapters with ABI-shaped responses, including named orgOf fields.
const organizations = new ethers.utils.Interface(OrgRegistryAbi);
const users = new ethers.utils.Interface(UniversalAccountRegistryAbi);
function registryProvider({ exists = false, existing = '', owner = ethers.constants.AddressZero } = {}) {
  const call = vi.fn(async ({ to, data }) => {
    const iface = to === addresses.orgRegistryAddress ? organizations : users;
    const { name } = iface.parseTransaction({ data });
    return iface.encodeFunctionResult(name, {
      orgOf: [ethers.constants.AddressZero, 0, false, exists], getUsername: [existing],
      getAddressOfUsername: [owner], nonces: [42],
    }[name]);
  });
  return { _isProvider: true, call, getBlock: async () => ({ timestamp: 1000 }) };
}

describe('target registry checks and authorization', () => {
  const check = provider => checkRegistries({ provider, addresses, orgId, account, username });
  it('checks the immutable id and existing local name before asking about availability', async () => {
    const provider = registryProvider({ existing: 'local' });
    expect(await check(provider)).toEqual({ username: 'local', register: false });
    expect(provider.call).toHaveBeenCalledTimes(2);
    expect(provider.call.mock.calls.map(([tx]) => tx.data)).toContain(organizations.encodeFunctionData('orgOf', [orgId]));
    expect(await check(registryProvider())).toEqual({ username, register: true });
    await expect(check(registryProvider({ exists: true }))).rejects.toThrow(/organization already/);
    await expect(check(registryProvider({ owner: address('7') }))).rejects.toThrow(/that username/);
    const unavailable = registryProvider();
    unavailable.call.mockRejectedValue(new Error('unavailable'));
    await expect(check(unavailable)).rejects.toThrow();
  });

  it('authorizes registration against the target address, chain and fresh nonce, even after a signer refresh', async () => {
    const signer = { getAddress: async () => account, _signTypedData: vi.fn().mockRejectedValue(new Error('stale')) };
    const fresh = { ...signer, _signTypedData: vi.fn().mockResolvedValue('0x12') };
    const refresh = vi.fn(async () => fresh);
    const params = { provider: registryProvider(), registryAddress: addresses.registryAddress,
      chainId: network.chainId, guard, signer, refresh, registration: { username, register: true } };
    const result = await prepareRegistration(params);
    expect(fresh._signTypedData).toHaveBeenCalledWith(
      expect.objectContaining({ chainId: String(network.chainId), verifyingContract: addresses.registryAddress }),
      expect.any(Object), expect.objectContaining({ user: account, username, nonce: ethers.BigNumber.from(42) }),
    );
    expect(result).toMatchObject({ regSignature: '0x12', regNonce: ethers.BigNumber.from(42) });
    expect((await prepareRegistration({ ...params, registration })).regSignature).toBe('0x');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('never reprompts after the user declines a registration', async () => {
    const signer = { getAddress: async () => account, _signTypedData: vi.fn().mockRejectedValue({ code: 4001 }) };
    const refresh = vi.fn();
    await expect(prepareRegistration({ provider: registryProvider(), registryAddress: addresses.registryAddress,
      chainId: network.chainId, guard, signer, refresh, registration: { username, register: true } })).rejects.toMatchObject({ code: 4001 });
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('passkey readiness', () => {
  it('uses the credential source to restore keys, then verifies the actual destination address', async () => {
    const source = { getChainId: async () => 42161, getBytecode: async () => '0x12',
      readContract: vi.fn(async () => ({ ...passkey, active: true })) };
    const target = { getChainId: async () => 100, getBytecode: async ({ address }) => address === account ? undefined : '0x12',
      readContract: vi.fn(async () => account) };
    createChainClients.mockImplementation(id => ({ publicClient: id === 100 ? target : source }));
    const params = { network, addresses, guard, passkey: { ...passkey, publicKeyX: undefined } };
    const result = await prepareAccount(params);
    expect(result.initCode.slice(0, 42)).toBe(addresses.factoryAddress);
    expect(source.readContract).toHaveBeenCalledWith(expect.objectContaining({ functionName: 'getCredential' }));
    expect(target.readContract).toHaveBeenCalledWith(expect.objectContaining({ functionName: 'getAddress' }));
    target.readContract.mockResolvedValueOnce(address('9'));
    await expect(prepareAccount(params)).rejects.toThrow(/Arbitrum/);
  });

  it('accepts already-deployed accounts and stops on a stale session', async () => {
    createChainClients.mockReturnValue({ publicClient: { getChainId: async () => 100, getBytecode: async () => '0x12' } });
    const params = { network, addresses: {}, guard, passkey };
    expect((await prepareAccount(params)).initCode).toBe('0x');
    guard.mockImplementation(() => { throw new Error('Account changed'); });
    await expect(prepareAccount(params)).rejects.toThrow('Account changed');
  });
});

const calldata = '0x972034ae1234';
const accountInterface = new ethers.utils.Interface(PasskeyAccountAbi);
const estimate = { callGasLimit: 9_000_000n, verificationGasLimit: 100_000n, preVerificationGas: 50_000n };
function launch({ deposit = 0n } = {}) {
  const publicClient = { getChainId: async () => network.chainId, getBalance: vi.fn(async () => 10n ** 18n), readContract: vi.fn(async ({ functionName }) => {
    if (functionName === 'getNonce') return 10n;
    if (functionName === 'balanceOf') return deposit;
    throw new Error('Unexpected request');
  }) };
  const bundlerClient = {
    getUserOperationGasPrice: vi.fn(async () => ({ standard: { maxFeePerGas: 500_000_000n, maxPriorityFeePerGas: 100_000_000n } })),
    estimateUserOperationGas: vi.fn(async () => estimate), sendUserOperation: vi.fn(), waitForUserOperationReceipt: vi.fn(),
  };
  return { network, account, passkey, guard, registration, calldata, funding: 0n,
    orgDeployerAddress: ORG_DEPLOYER, registryAddress: registrationNetwork.registryAddress,
    clients: { publicClient, bundlerClient, initCode: '0x' } };
}

describe('actual passkey cost preview and launch data', () => {
  it('preserves the exact deposit and atomic username registration when self-paying', async () => {
    const funding = 9007199254740993n;
    const params = launch();
    const { payment } = await preparePasskeyOrgDeployment({ ...params, funding, registration: { username, register: true } });
    expect(payment.payer).toBe('account');
    const [userOp] = params.clients.bundlerClient.estimateUserOperationGas.mock.calls[0];
    expect(params.clients.publicClient.readContract).toHaveBeenCalledTimes(2);
    expect(params.clients.publicClient.readContract).toHaveBeenCalledWith(expect.objectContaining({
      address: ENTRY_POINT_ADDRESS, functionName: 'balanceOf', args: [account],
    }));
    expect(userOp.callData).toBe(accountInterface.encodeFunctionData('executeBatch', [
      [params.registryAddress, params.orgDeployerAddress], [0, funding], [users.encodeFunctionData('registerAccount', [username]), calldata],
    ]));
  });

  it.each([null, {}, { maxFeePerGas: 1n }, { maxFeePerGas: 0n, maxPriorityFeePerGas: 0n },
    { maxFeePerGas: '123', maxPriorityFeePerGas: 1n }, { maxFeePerGas: 1n, maxPriorityFeePerGas: -1n },
    { maxFeePerGas: 1n, maxPriorityFeePerGas: 2n }, { maxFeePerGas: 1n << 128n, maxPriorityFeePerGas: 0n }])(
    'requires a complete, usable launch fee quote (%#)', async quote => {
      const params = launch();
      const { getUserOperationGasPrice, estimateUserOperationGas } = params.clients.bundlerClient;
      if (quote) getUserOperationGasPrice.mockResolvedValue({ standard: quote });
      else getUserOperationGasPrice.mockRejectedValue(new Error('Offline'));
      await expect(preparePasskeyOrgDeployment(params)).rejects.toThrow(/setup fee/);
      expect(estimateUserOperationGas).not.toHaveBeenCalled();
    });

  it('checks the buffered fee plus the optional deposit and uses EntryPoint funds only for fees', async () => {
    const funding = 100n;
    const params = { ...launch(), funding };
    const { payment } = await preparePasskeyOrgDeployment(params);
    const fee = ethers.utils.parseEther(payment.maxFee).toBigInt();
    expect(fee).toBe((9_900_000n + 500_000n + 55_000n) * 500_000_000n);
    params.clients.publicClient.getBalance.mockResolvedValue(fee + 99n);
    await expect(preparePasskeyOrgDeployment(params)).rejects.toThrow(/needs more/);
    const prepaid = { ...launch({ deposit: fee + 1n }), funding };
    prepaid.clients.publicClient.getBalance.mockResolvedValueOnce(99n).mockResolvedValueOnce(100n);
    await expect(preparePasskeyOrgDeployment(prepaid)).rejects.toThrow(/needs more/);
    await expect(preparePasskeyOrgDeployment(prepaid)).resolves.toMatchObject({ payment: { payer: 'account' } });
  });

  it('rejects an unverifiable account balance, even after a successful estimate', async () => {
    const params = launch();
    params.clients.publicClient.getBalance.mockResolvedValue(undefined);
    await expect(preparePasskeyOrgDeployment(params)).rejects.toThrow(/verify the full launch cost/);
  });

  it('can trim launch headroom when the complete measured work still fits', async () => {
    const params = launch();
    const callGasLimit = 13_000_000n;
    params.clients.bundlerClient.estimateUserOperationGas.mockResolvedValue({ ...estimate, callGasLimit });
    const { payment } = await preparePasskeyOrgDeployment(params);
    expect(ethers.utils.parseEther(payment.maxFee).toBigInt()).toBe(MAX_USEROP_GAS * 500_000_000n);
  });

  it('leaves the existing estimate fallback available to other account actions', async () => {
    const { clients } = launch();
    clients.bundlerClient.getUserOperationGasPrice.mockRejectedValue(new Error('network unavailable'));
    clients.bundlerClient.estimateUserOperationGas.mockRejectedValue(new Error('network unavailable'));
    const ordinary = await buildUserOpWithFallback({ ...clients, sender: account, callData: '0x1234' });
    expect(ordinary.callGasLimit).toBe(500_000n);
    expect(ordinary.maxFeePerGas).toBe(500_000_000n);
  });
});

describe('signed passkey submission', () => {
  it.each(['confirmed', 'timeout', 'wrong hash', 'denied', 'account changed'])('preserves consent and recovery on %s', async outcome => {
    const params = launch();
    const plan = await preparePasskeyOrgDeployment(params);
    const expected = getUserOpHash({
      ...params.clients.bundlerClient.estimateUserOperationGas.mock.calls[0][0],
      callGasLimit: 9_900_000n, verificationGasLimit: 500_000n, preVerificationGas: 55_000n,
    }, ENTRY_POINT_ADDRESS, network.chainId);
    const { sendUserOperation, waitForUserOperationReceipt } = params.clients.bundlerClient;
    const onSubmitted = vi.fn();
    const clear = vi.fn();
    const onSending = vi.fn(() => clear);
    let current = true;
    guard.mockImplementation(() => { if (!current) throw new Error('Account changed'); });
    signUserOpWithPasskey.mockImplementation(async () => { current = outcome !== 'account changed'; return '0x1234'; });
    sendUserOperation.mockResolvedValue(expected);
    if (outcome === 'timeout') sendUserOperation.mockRejectedValue(new Error('timeout while submitting'));
    if (outcome === 'wrong hash') sendUserOperation.mockResolvedValue(orgId);
    if (outcome === 'denied') sendUserOperation.mockRejectedValue(new Error('AA33 paymaster rejected'));
    const send = plan.submit('account', { onSending, onSubmitted });
    if (outcome === 'confirmed') {
      await send;
      expect(waitForUserOperationReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash: expected }));
      expect(onSubmitted).toHaveBeenCalledBefore(waitForUserOperationReceipt);
    } else {
      await expect(send).rejects.toThrow();
      expect(waitForUserOperationReceipt).not.toHaveBeenCalled();
    }
    expect(sendUserOperation).toHaveBeenCalledTimes(outcome === 'account changed' ? 0 : 1);
    if (outcome === 'account changed') expect(onSending).not.toHaveBeenCalled();
    else {
      expect(onSending).toHaveBeenCalledExactlyOnceWith(expected);
      expect(onSending).toHaveBeenCalledBefore(sendUserOperation);
    }
    expect(clear).toHaveBeenCalledTimes(outcome === 'denied' ? 1 : 0);
    if (['denied', 'account changed'].includes(outcome)) expect(onSubmitted).not.toHaveBeenCalled();
    else expect(onSubmitted).toHaveBeenCalledExactlyOnceWith(expected);
  });
});
