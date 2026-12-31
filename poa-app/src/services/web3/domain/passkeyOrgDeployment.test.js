import { beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeFunctionData, encodeFunctionResult, zeroHash } from 'viem';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { NETWORKS, getNetworkByChainId } from '@/config/networks';
import { deployerReducer, initialState, ACTION_TYPES } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults, TEMPLATE_IDS } from '@/features/deployer/templates/templateDefinitions';
import { mapStateToAccessV2DeploymentParams } from '@/features/deployer/utils/deploymentMapperV2';
import { ORG_DEPLOYER_SCHEMA, getOrgDeployerInterface, encodeOrgDeploymentCalldata } from '@/features/deployer/utils/orgDeployerBoundary';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { ORG_DEPLOYER, registrationNetwork } from '@/services/web3/passkey/automaticSponsorship';
import { getUserOpHash } from '@/services/web3/passkey/userOpBuilder';
import { signUserOpWithPasskey } from '@/services/web3/passkey/passkeySign';
import { preparePasskeyOrgDeployment } from './passkeyOrgDeployment';

vi.mock('@/services/web3/passkey/passkeySign', () => ({ signUserOpWithPasskey: vi.fn() }));
beforeEach(() => { signUserOpWithPasskey.mockReset().mockResolvedValue('0xbeef'); });

vi.mock('viem', async original => {
  const actual = await original();
  return { ...actual, keccak256: value => value === '0xfacade'
    ? '0x33b73f9f2b1478e2bdfe7763d1aa7f2110d357f3854c3a0059ad5c81e2ed7c58' : actual.keccak256(value) };
});

const sender = '0x' + '44'.repeat(20);
const day = 21_101n;
const fee = 1_575_000_000n;
const defaultEstimate = { callGasLimit: 6_000_000n, verificationGasLimit: 200_000n, preVerificationGas: 100_000n };

const schema = ORG_DEPLOYER_SCHEMA.ACCESS_V2;
const deployer = getOrgDeployerInterface(schema);
const state = deployerReducer(structuredClone(initialState), {
  type: ACTION_TYPES.APPLY_TEMPLATE, payload: getTemplateDefaults(TEMPLATE_IDS.WORKER_COOP),
});
const deployment = mapStateToAccessV2DeploymentParams({
  ...state, organization: { ...state.organization, name: 'Radio', description: 'Independent radio' },
}, sender, { registryAddress: registrationNetwork.registryAddress });
const calldata = encodeOrgDeploymentCalldata({ schema, params: deployment });
const result = deployer.encodeFunctionResult('deployFullOrg', [Array(10).fill(sender)]);

function fixture({ chainId = NETWORKS.gnosis.chainId, funding = 0n, deployed = true, username = 'founder', existing = 'founder', allowed = true } = {}) {
  const responses = { hub: registrationNetwork.paymasterAddress, balanceOf: 0n, getNonce: 1n, wouldValidate: [allowed, 'OrgDeploy'] };
  const publicClient = {
    getChainId: vi.fn(async () => chainId),
    getBytecode: vi.fn(async () => '0xfacade'),
    getBalance: vi.fn(async () => 10n ** 18n),
    getBlock: vi.fn(async () => ({ number: 123n, timestamp: day * 86400n + 100n })),
    readContract: vi.fn(async ({ functionName }) => responses[functionName]),
    call: vi.fn(async () => ({ data: encodeFunctionResult({ abi: PasskeyAccountAbi, functionName: 'execute', result }) })),
  };
  const bundlerClient = {
    getUserOperationGasPrice: vi.fn(async () => ({ standard: { maxFeePerGas: fee, maxPriorityFeePerGas: fee } })),
    estimateUserOperationGas: vi.fn(async () => defaultEstimate),
    sendUserOperation: vi.fn(async op => getUserOpHash(op, ENTRY_POINT_ADDRESS, chainId)),
    waitForUserOperationReceipt: vi.fn(async () => ({ success: true })),
  };
  const guard = vi.fn();
  const params = {
    network: getNetworkByChainId(chainId), account: sender, funding, schema, expectedAuthority: sender,
    registration: { username: existing || username, register: Boolean(!existing && username) },
    calldata,
    orgDeployerAddress: ORG_DEPLOYER, paymasterHubProxy: registrationNetwork.paymasterAddress,
    registryAddress: registrationNetwork.registryAddress, factoryAddress: registrationNetwork.factoryAddress,
    passkey: { accountAddress: sender, rawCredentialId: 'test', credentialId: zeroHash, publicKeyX: zeroHash, publicKeyY: zeroHash, salt: '1' },
    clients: { publicClient, bundlerClient, initCode: deployed ? '0x' : registrationNetwork.factoryAddress + '1234' }, guard,
  };
  return { responses, publicClient, bundlerClient, guard, params, prepare: () => preparePasskeyOrgDeployment(params) };
}

describe('Gnosis organization coverage and payment confirmation', () => {
  it('checks the exact fixed operation and first simulates execution from EntryPoint', async () => {
    const { publicClient, bundlerClient, prepare, params } = fixture();
    const plan = await prepare();
    expect(plan.payment).toEqual({ payer: 'sponsored', maxFee: '0.02260125' });
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
    await expect(plan.submit('account')).rejects.toThrow(/payment choice/);
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
    await plan.submit('sponsored');
    const [op] = bundlerClient.sendUserOperation.mock.calls[0];
    expect(op).toMatchObject({
      paymaster: registrationNetwork.paymasterAddress, callGasLimit: 12_000_000n, verificationGasLimit: 1_500_000n,
      paymasterVerificationGasLimit: 500_000n, paymasterPostOpGasLimit: 100_000n, preVerificationGas: 250_000n,
      maxFeePerGas: fee, maxPriorityFeePerGas: fee, sender, nonce: 1n, signature: '0xbeef',
    });
    expect(publicClient.call).toHaveBeenCalledWith({ account: ENTRY_POINT_ADDRESS, to: sender, data: op.callData, gas: 12_000_000n });
    expect(decodeFunctionData({ abi: PasskeyAccountAbi, data: op.callData })).toEqual({
      functionName: 'execute', args: [ORG_DEPLOYER, 0n, params.calldata],
    });
    expect(op.paymasterData).toBe('0x02' + '00'.repeat(32) + '04' + '00'.repeat(44) + '504f41340000526d');
    const lensReads = publicClient.readContract.mock.calls.filter(([request]) => request.functionName === 'wouldValidate');
    expect(lensReads).toHaveLength(3);
    for (const [{ args }] of lensReads) {
      expect(args).toEqual([zeroHash, expect.objectContaining({ signature: '0x', initCode: '0x', callData: op.callData }), 14_350_000n * fee]);
    }
    expect(bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
    await expect(plan.submit('sponsored')).rejects.toThrow(/payment choice/);
    expect(bundlerClient.sendUserOperation).toHaveBeenCalledOnce();
  });

  it.each([
    { chainId: 42161 }, { funding: 42n }, { deployed: false }, { existing: '' }, { existing: '', username: '' }, { allowed: false },
  ])('requires explicit payment and keeps the selected call intact for %o', async context => {
    const { prepare, bundlerClient, params } = fixture(context);
    const plan = await prepare();
    expect(plan.payment).toMatchObject({ payer: 'account' });
    expect(Number(plan.payment.maxFee)).toBeGreaterThan(0);
    expect(bundlerClient.estimateUserOperationGas).toHaveBeenCalledOnce();
    await expect(plan.submit('sponsored')).rejects.toThrow(/payment choice/);
    await expect(plan.submit(true)).rejects.toThrow(/payment choice/);
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
    await plan.submit('account');
    const [op] = bundlerClient.sendUserOperation.mock.calls[0];
    expect(op).not.toHaveProperty('paymaster');
    expect(op.factory).toBe(context.deployed === false ? registrationNetwork.factoryAddress : undefined);
    const decoded = decodeFunctionData({ abi: PasskeyAccountAbi, data: op.callData });
    if (context.existing === '' && params.registration.username) {
      expect(decoded.functionName).toBe('executeBatch');
      expect(decoded.args[0]).toEqual([params.registryAddress, ORG_DEPLOYER]);
    } else {
      expect(decoded).toEqual({ functionName: 'execute', args: [ORG_DEPLOYER, params.funding, params.calldata] });
    }
  });

  it.each(['orgDeployerAddress', 'registryAddress', 'factoryAddress'])('refuses to send a deposit to a substituted %s', async field => {
    const { prepare, params, publicClient } = fixture({ funding: 1n });
    params[field] = sender;
    await expect(prepare()).rejects.toThrow(/verify the setup addresses/);
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
    expect(publicClient.getBlock).not.toHaveBeenCalled();
  });

  it('does not offer coverage through a substituted hub', async () => {
    const { prepare, params, publicClient } = fixture();
    params.paymasterHubProxy = sender;
    expect((await prepare()).payment.payer).toBe('account');
    expect(publicClient.getBlock).not.toHaveBeenCalled();
  });

  it('stops when the account simulation and direct preview produce different authorities', async () => {
    const { prepare, params, bundlerClient } = fixture();
    params.expectedAuthority = ORG_DEPLOYER;
    await expect(prepare()).rejects.toThrow(/preview changed/);
    expect(bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
  });

  it.each(['fee', 'execution', 'revert bytes', 'empty', 'disabled'])('only quotes account payment after a failed %s check', async kind => {
    const { prepare, bundlerClient, publicClient, responses } = fixture();
    if (kind === 'fee') bundlerClient.getUserOperationGasPrice.mockResolvedValue({ standard: { maxFeePerGas: 1_600_000_001n, maxPriorityFeePerGas: fee } });
    if (kind === 'execution') publicClient.call.mockRejectedValue(new Error('out of gas'));
    if (kind === 'revert bytes') publicClient.call.mockResolvedValue({ data: '0x6427d1a0' });
    if (kind === 'empty') publicClient.call.mockResolvedValue({ data: '0x' });
    if (kind === 'disabled') responses.wouldValidate = [false, 'Disabled'];
    expect((await prepare()).payment.payer).toBe('account');
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
    expect(bundlerClient.sendUserOperation).not.toHaveBeenCalled();
  });

  it.each(['budget', 'day', 'chain', 'session'])('never retries with user funds when %s changes while signing', async change => {
    const { prepare, publicClient, guard, responses, bundlerClient } = fixture();
    const plan = await prepare();
    signUserOpWithPasskey.mockImplementationOnce(async () => {
      if (change === 'budget') responses.wouldValidate = [false, 'Busy'];
      if (change === 'day') publicClient.getBlock.mockResolvedValue({ number: 124n, timestamp: (day + 1n) * 86400n });
      if (change === 'chain') publicClient.getChainId.mockResolvedValue(42161);
      if (change === 'session') guard.mockImplementation(() => { throw new Error('Session changed'); });
      return '0xabcd';
    });
    await expect(plan.submit('sponsored')).rejects.toThrow();
    expect(bundlerClient.sendUserOperation).not.toHaveBeenCalled();
    expect(bundlerClient.estimateUserOperationGas).not.toHaveBeenCalled();
  });

  it('stops before signing a stale preview', async () => {
    const { prepare, responses } = fixture();
    const plan = await prepare();
    responses.wouldValidate = [false, 'Daily budget exhausted'];
    await expect(plan.submit('sponsored')).rejects.toThrow(/cover organization/);
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
  });

  it.each(['invalid gas', 'over cap', 'estimator', 'quote', 'balance'])('never signs a paid operation without a valid estimate (%s)', async failure => {
    const { prepare, bundlerClient } = fixture({ allowed: false });
    const estimate = bundlerClient.estimateUserOperationGas;
    if (failure === 'invalid gas') estimate.mockResolvedValue({ ...defaultEstimate, callGasLimit: 0n });
    if (failure === 'over cap') estimate.mockResolvedValue({ ...defaultEstimate, callGasLimit: 15_000_000n });
    if (failure === 'estimator') estimate.mockRejectedValue(new Error('Offline'));
    if (failure === 'quote') bundlerClient.getUserOperationGasPrice.mockRejectedValue(new Error('Offline'));
    if (failure === 'balance') estimate.mockRejectedValue(new Error('AA21'));
    await expect(prepare()).rejects.toThrow(failure === 'balance' ? /insufficient funds/ : /setup/);
    expect(signUserOpWithPasskey).not.toHaveBeenCalled();
  });

  it('rejects a mismatched confirmation hash before reporting success', async () => {
    const { prepare, bundlerClient } = fixture();
    const plan = await prepare();
    bundlerClient.sendUserOperation.mockResolvedValue(zeroHash);
    await expect(plan.submit('sponsored')).rejects.toThrow(/did not match/);
    expect(bundlerClient.waitForUserOperationReceipt).not.toHaveBeenCalled();
  });
});
