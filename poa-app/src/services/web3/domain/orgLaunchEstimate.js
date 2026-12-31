import { ethers } from 'ethers';
import { entryPoint07Abi } from 'viem/account-abstraction';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { packUserOperationV07 } from '@poa-box/core/accounts/userop-v07';
import { NETWORKS } from '@/config/networks';
import { ENTRY_POINT_ADDRESS, MAX_USEROP_GAS } from '@/config/passkey';
import { requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import {
  ORG_DEPLOYER_SCHEMA, getOrgDeployerInterface, decodeOrgDeploymentResult,
} from '@/features/deployer/utils/orgDeployerBoundary';

// v0.7 simulator deployed at the address used by permissionless's
// getEstimationCallData.ts. The helper itself isn't a public package export.
const SIMULATOR = '0x949CeCa936909f75E5A40bD285d9985eFBb9B0D3';
const simulator = new ethers.utils.Interface([
  'function simulateEntryPoint(address ep,bytes[] data) returns (bytes[])',
  'function simulateHandleOpLast((address sender,uint256 nonce,bytes initCode,bytes callData,bytes32 accountGasLimits,uint256 preVerificationGas,bytes32 gasFees,bytes paymasterAndData,bytes signature)[] ops) returns ((uint256 preOpGas,uint256 paid,uint256 accountValidationData,uint256 paymasterValidationData,uint256 paymasterVerificationGasLimit,uint256 paymasterPostOpGasLimit,bool targetSuccess,bytes targetResult))',
]);
const entry = new ethers.utils.Interface(entryPoint07Abi);
const account = new ethers.utils.Interface(PasskeyAccountAbi);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const unavailable = () => new Error('We couldn’t verify the full launch cost with this passkey. Try again or use a wallet.');

export async function readLaunchFunds(client, sender) {
  try {
    const [balance, deposit] = await Promise.all([
      client.getBalance({ address: sender }),
      client.readContract({ address: ENTRY_POINT_ADDRESS, abi: entryPoint07Abi, functionName: 'balanceOf', args: [sender] }),
    ]);
    if ([balance, deposit].some(value => typeof value !== 'bigint' || value < 0n)) throw unavailable();
    return { balance, deposit };
  } catch { throw unavailable(); }
}

export function assertLaunchFunds({ balance, deposit }, amount, op, network) {
  // EntryPoint deposits can pay fees but cannot fund the organization's balance.
  if (balance < amount || balance + deposit < amount + requiredPrefund(op)) {
    throw new Error(`Your account needs more ${network.nativeCurrency.symbol} to cover the launch fee and any starting deposit.`);
  }
}

function preVerification(op) {
  // Charge the whole single-operation envelope. Use nonzero placeholder
  // bytes for the variable cost word, beneficiary and existing dummy signature.
  const encoded = ethers.utils.arrayify(entry.encodeFunctionData('handleOps', [[
    packUserOperationV07({ ...op, preVerificationGas: ethers.constants.MaxUint256.toString() }),
  ], '0x' + 'ff'.repeat(20)]));
  const dataCost = encoded.reduce((sum, byte) => sum + (byte ? 16 : 4), 0);
  // Conservative allowance for single-operation overhead and encoding variance.
  return BigInt(50_000 + Math.ceil(encoded.length / 32) * 4 + Math.ceil(dataCost * 1.5));
}

function decodeExact(iface, method, data) {
  const result = iface.decodeFunctionResult(method, data);
  if (!same(iface.encodeFunctionResult(method, result), data)) throw unavailable();
  return result[0];
}

// Validate the account's wrapped deployment result against the independent
// direct preview, whether the launch is covered or paid by the founder.
export function verifyLaunchExecution({ data, schema, calldata, expectedAuthority }) {
  const raw = decodeExact(account, 'execute', data);
  const result = decodeOrgDeploymentResult({ schema, calldata, data: raw });
  const deployment = getOrgDeployerInterface(schema);
  if (!same(result.membershipAuthority, expectedAuthority)) {
    throw Object.assign(new Error('The setup preview changed. Review your organization and try again.'), {
      code: 'LAUNCH_PREVIEW_CHANGED',
    });
  }
  if (!same(deployment.encodeFunctionResult(calldata.slice(0, 10), [result]), raw)) throw unavailable();
}

async function validatePrefund(client, op) {
  const inner = simulator.encodeFunctionData('simulateHandleOpLast', [[packUserOperationV07(op)]]);
  const data = simulator.encodeFunctionData('simulateEntryPoint', [ENTRY_POINT_ADDRESS, [inner]]);
  const response = await client.call({ to: SIMULATOR, data });
  const rows = decodeExact(simulator, 'simulateEntryPoint', response.data);
  if (rows.length !== 1) throw unavailable();
  const { args, name } = entry.parseError(rows[0]);
  if (name !== 'DelegateAndRevert' || !args[0] || !same(entry.encodeErrorResult(name, args), rows[0])) throw unavailable();
  const result = decodeExact(simulator, 'simulateHandleOpLast', args[1]);
  // The unsigned estimate uses a deliberately invalid dummy signature. A
  // targetSuccess flag describes an optional follow-up, not account.execute.
  const preOp = result.preOpGas.toBigInt();
  const paid = result.paid.toBigInt();
  if (!result.accountValidationData.eq(1) || !result.paymasterValidationData.isZero()
      || preOp <= op.preVerificationGas || preOp > op.preVerificationGas + op.verificationGasLimit
      || paid <= 0n || paid < preOp * op.maxPriorityFeePerGas || paid > requiredPrefund(op)) throw unavailable();
}

/** Read-only fallback for a large Gnosis launch when the bundler's execution
 * simulation returns an empty revert. Only already-deployed self-paying
 * accounts can be checked with an isolated EntryPoint-to-account call. */
export async function estimateAccountLaunch({
  userOp, publicClient, network, calldata, schema, proxyAddress, expectedAuthority,
}) {
  if (network?.chainId !== NETWORKS.gnosis.chainId || schema !== ORG_DEPLOYER_SCHEMA.ACCESS_V2
      || userOp.factory || userOp.factoryData || userOp.initCode || userOp.authorization
      || userOp.paymaster || userOp.paymasterData || userOp.paymasterAndData || userOp.paymasterSignature
      || userOp.paymasterVerificationGasLimit != null || userOp.paymasterPostOpGasLimit != null
      || userOp.signature !== '0x' + 'ff'.repeat(640)
      || typeof userOp.maxFeePerGas !== 'bigint' || userOp.maxFeePerGas <= 0n
      || typeof userOp.maxPriorityFeePerGas !== 'bigint' || userOp.maxPriorityFeePerGas < 0n
      || userOp.maxPriorityFeePerGas > userOp.maxFeePerGas || typeof userOp.nonce !== 'bigint' || userOp.nonce < 0n
      || !ethers.utils.isAddress(expectedAuthority) || same(expectedAuthority, ethers.constants.AddressZero)) throw unavailable();

  let amount;
  const deployment = getOrgDeployerInterface(schema);
  try {
    const [to, value, data] = account.decodeFunctionData('execute', userOp.callData);
    const exact = account.encodeFunctionData('execute', [proxyAddress, value, calldata]);
    const [params] = deployment.decodeFunctionData(calldata.slice(0, 10), calldata);
    if (!same(to, proxyAddress) || !same(data, calldata) || !same(exact, userOp.callData)
      || !same(params.deployerAddress, userOp.sender)) throw unavailable();
    amount = value.toBigInt();
  } catch { throw unavailable(); }

  const request = { account: ENTRY_POINT_ADDRESS, to: userOp.sender, data: userOp.callData };
  let measured, funds;
  try {
    if (await publicClient.getChainId() !== network.chainId) throw unavailable();
    const code = await publicClient.getBytecode({ address: userOp.sender });
    if (!/^0x(?:[0-9a-f]{2})+$/i.test(code)) throw unavailable();
    [measured, funds] = await Promise.all([
      publicClient.estimateGas(request),
      readLaunchFunds(publicClient, userOp.sender),
    ]);
    if (typeof measured !== 'bigint' || measured <= 0n) throw unavailable();
  } catch { throw unavailable(); }

  // Keep the normal deployed-passkey verification floor. The dummy
  // credential short-circuits signature validation and cannot measure it.
  const op = { ...userOp, callGasLimit: (measured * 110n + 99n) / 100n, verificationGasLimit: 500_000n };
  op.preVerificationGas = preVerification(op);
  if (op.callGasLimit + op.verificationGasLimit + op.preVerificationGas > MAX_USEROP_GAS) {
    throw new Error('This setup is too large to launch with a passkey. Try fewer starting projects or tasks.');
  }
  assertLaunchFunds(funds, amount, op, network);
  try {
    const [execution] = await Promise.all([
      publicClient.call({ ...request, gas: op.callGasLimit }),
      validatePrefund(publicClient, op),
    ]);
    verifyLaunchExecution({ data: execution.data, schema, calldata, expectedAuthority });
    return op;
  } catch { throw unavailable(); }
}
