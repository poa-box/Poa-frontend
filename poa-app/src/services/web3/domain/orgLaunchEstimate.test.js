import { describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { entryPoint07Abi } from 'viem/account-abstraction';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { NETWORKS } from '@/config/networks';
import { ENTRY_POINT_ADDRESS, MAX_USEROP_GAS } from '@/config/passkey';
import { deployerReducer, initialState, ACTION_TYPES } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults, TEMPLATE_IDS } from '@/features/deployer/templates/templateDefinitions';
import { mapStateToAccessV2DeploymentParams } from '@/features/deployer/utils/deploymentMapperV2';
import { encodeOrgDeploymentCalldata, getOrgDeployerInterface, ORG_DEPLOYER_SCHEMA } from '@/features/deployer/utils/orgDeployerBoundary';
import { estimateAccountLaunch } from '@/services/web3/domain/orgLaunchEstimate';
import { preparePasskeyOrgDeployment } from '@/services/web3/domain/passkeyOrgDeployment';
import { ORG_DEPLOYER, registrationNetwork } from '@/services/web3/passkey/automaticSponsorship';
import { requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import { formatEther } from 'viem';

const network = NETWORKS.gnosis;
const sender = '0x' + '11'.repeat(20);
const proxyAddress = ORG_DEPLOYER;
const expectedAuthority = '0x' + '33'.repeat(20);
const { registryAddress } = registrationNetwork;
const schema = ORG_DEPLOYER_SCHEMA.ACCESS_V2;
const draft = deployerReducer(structuredClone(initialState), {
  type: ACTION_TYPES.APPLY_TEMPLATE, payload: getTemplateDefaults(TEMPLATE_IDS.STUDENT_ORG),
});
const params = mapStateToAccessV2DeploymentParams({
  ...draft, organization: { ...draft.organization, name: 'Studio', description: 'Independent radio' },
}, sender, { registryAddress });
const calldata = encodeOrgDeploymentCalldata({ schema, params });
const account = new ethers.utils.Interface(PasskeyAccountAbi);
const entry = new ethers.utils.Interface(entryPoint07Abi);
const abi = ethers.utils.defaultAbiCoder;
const direct = getOrgDeployerInterface(schema).encodeFunctionResult('deployFullOrg', [[
  ...Array(8).fill(proxyAddress), expectedAuthority, ethers.constants.AddressZero,
]]);
const callData = account.encodeFunctionData('execute', [proxyAddress, 0, calldata]);
const signature = '0x' + 'ff'.repeat(640);
const prices = { maxFeePerGas: 1_575_000_000n, maxPriorityFeePerGas: 1_575_000_000n };
const userOp = { sender, callData, nonce: 42n, signature, ...prices };

function fixture({ response = direct, valid = true, accountStatus = 1, sponsorStatus = 0, paid = 18_000_000_000_000_000n } = {}) {
  // The actual Gnosis simulator's optional follow-up is absent, so it
  // returns false and bytes("0x") even for successful account execution.
  const result = abi.encode(['tuple(uint,uint,uint,uint,uint,uint,bool,bytes)'],
    [[145_000n, paid, accountStatus, sponsorStatus, 158, 0, false, '0x3078']]);
  const wrapped = entry.encodeErrorResult('DelegateAndRevert', [valid, result]);
  const publicClient = {
    getChainId: vi.fn(async () => network.chainId),
    getBytecode: vi.fn(async () => '0x12'),
    estimateGas: vi.fn(async () => 11_853_176n),
    getBalance: vi.fn(async () => 10n ** 18n),
    readContract: vi.fn(async ({ functionName }) => functionName === 'getNonce' ? 42n : 0n),
    call: vi.fn(async ({ to }) => ({
      data: to === sender ? account.encodeFunctionResult('execute', [response]) : abi.encode(['bytes[]'], [[wrapped]]),
    })),
  };
  return { network, publicClient, userOp, calldata, schema, proxyAddress, expectedAuthority };
}

describe('read-only Gnosis launch estimate', () => {
  it('uses the complete account execution and the final operation with measured, bounded fees', async () => {
    const input = fixture();
    const op = await estimateAccountLaunch(input);
    expect(op).toMatchObject({ ...userOp, callGasLimit: 13_038_494n, verificationGasLimit: 500_000n });
    expect(op.preVerificationGas).toBeGreaterThan(50_000n);
    expect(op.preVerificationGas + op.verificationGasLimit + op.callGasLimit).toBeLessThanOrEqual(MAX_USEROP_GAS);
    expect(input.publicClient.call).toHaveBeenCalledWith(expect.objectContaining({
      account: ENTRY_POINT_ADDRESS, to: sender, data: callData, gas: op.callGasLimit,
    }));
    expect(input.publicClient.call).toHaveBeenCalledTimes(2);
    expect(userOp.callGasLimit).toBeUndefined();
  });

  it('reaches the fallback only for an empty self-funded execution simulation', async () => {
    const { publicClient } = fixture();
    const bundlerClient = {
      getUserOperationGasPrice: async () => ({ standard: prices }),
      estimateUserOperationGas: vi.fn().mockRejectedValue(new Error('UserOperation reverted during simulation with reason: 0x')),
    };
    const input = { network, account: sender, registration: { register: false, username: 'founder' }, funding: 0n,
      passkey: { accountAddress: sender }, registryAddress, orgDeployerAddress: proxyAddress, schema, calldata, expectedAuthority, guard: vi.fn(),
      clients: { initCode: '0x', publicClient, bundlerClient } };
    const expected = await estimateAccountLaunch(fixture());
    expect((await preparePasskeyOrgDeployment(input)).payment).toEqual({ payer: 'account', maxFee: formatEther(requiredPrefund(expected)) });
    expect(publicClient.getBalance).toHaveBeenCalledTimes(1);
    expect(publicClient.readContract.mock.calls.filter(([query]) => query.functionName === 'balanceOf')).toHaveLength(1);
    bundlerClient.estimateUserOperationGas.mockRejectedValue(new Error('UserOperation reverted during simulation with reason: 0xdeadbeef'));
    await expect(preparePasskeyOrgDeployment(input)).rejects.toThrow();
    expect(publicClient.estimateGas).toHaveBeenCalledTimes(1);
  });

  it.each([
    { network: NETWORKS.arbitrum }, { proxyAddress: sender }, { calldata: calldata + '00' },
    ...[{ factory: sender }, { paymaster: sender }, { initCode: '0x1234' }, { authorization: {} }, { signature: '0x1234' },
      { callData: account.encodeFunctionData('executeBatch', [[proxyAddress], [0], [calldata]]) }]
      .map(change => ({ userOp: { ...userOp, ...change } })),
  ])('refuses a different operation or network (%#)', async patch => {
    const input = fixture();
    await expect(estimateAccountLaunch({ ...input, ...patch })).rejects.toThrow();
    expect(input.publicClient.estimateGas).not.toHaveBeenCalled();
  });

  it.each([{ valid: false }, { response: '0x' }, { response: direct + '00' }, { accountStatus: 0 },
    { sponsorStatus: 1 }, { paid: 1n }, { paid: 10n ** 18n }])('rejects malformed or unsuccessful simulations (%#)', async options => {
    await expect(estimateAccountLaunch(fixture(options))).rejects.toThrow();
  });

  it('rejects a changed authority, unsupported size, missing account or inadequate funds', async () => {
    const input = fixture();
    await expect(estimateAccountLaunch({ ...input, expectedAuthority: sender })).rejects.toThrow();
    input.publicClient.estimateGas.mockResolvedValueOnce(MAX_USEROP_GAS);
    await expect(estimateAccountLaunch(input)).rejects.toThrow(/too large/);
    input.publicClient.getBytecode.mockResolvedValueOnce(undefined);
    await expect(estimateAccountLaunch(input)).rejects.toThrow();
    input.publicClient.getBalance.mockResolvedValueOnce(0n);
    await expect(estimateAccountLaunch(input)).rejects.toThrow(/needs more/);
  });
});
