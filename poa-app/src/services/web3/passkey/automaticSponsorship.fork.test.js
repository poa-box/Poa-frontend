// Run with POA_SPONSORSHIP_FORK_TEST=1 POA_V24_PLAN=/path/to/paymaster-v24-candidates.json POA_V24_LENS_ARTIFACT=/path/to/PaymasterHubV24Lens.json yarn test automaticSponsorship.fork
// Only the child Anvil on loopback receives writes. The upstream RPC serves historical state.
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { createInterface } from 'node:readline';
import { readFile } from 'node:fs/promises';
import { expect, it, vi } from 'vitest';
import {
  createPublicClient, encodeDeployData, encodeFunctionData, http, keccak256, parseAbi, parseEventLogs, toFunctionSelector, toHex, zeroAddress,
} from 'viem';
import { entryPoint07Abi } from 'viem/account-abstraction';
import { computeCounterfactualAddress, resolveAccountDeployment } from '@poa-box/core/browser/passkeys';
import { packUserOperationV07 } from '@poa-box/core/accounts/userop-v07';
import { requiredPrefundV07 } from '@poa-box/core/sponsorship/budget';
import { buildRegisterAccount } from '@poa-box/core/tx/user';
import { encodeIntent } from '@poa-box/core/tx/intent';
import { OrgDeployerNewAbi } from '@poa-box/core/abis/OrgDeployerNew';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { NETWORKS } from '@/config/networks';
import { fakeBrowserLocks, recoveryTestStorage } from '@/services/web3/core/submissionTestHelpers';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { buildSolidarityRegistrationOp, buildUserOp, getUserOpHash } from '@/services/web3/passkey/userOpBuilder';
import { signUserOpWithPasskey } from '@/services/web3/passkey/passkeySign';
import {
  ORG_DEPLOYER, getRegistrationTerms, checkRegistrationCoverage, recheckSignedRegistration,
} from '@/services/web3/passkey/automaticSponsorship';

const HUB = '0xdEf1038C297493c0b5f82F0CDB49e929B53B4108';
const FACTORY = '0x6B5E116688A0903a80d9eb9E0CbBDbd3aD3ce025';
const REGISTRY = '0x55F72CEB09cBC1fAAED734b6505b99b0a1DFA1cA';
const SATELLITE = '0x4Ad70029a9247D369a5bEA92f90840B9ee58eD06';
const OWNER = '0xA6F4D9f44Dd980b7168D829d5f74c2b00a46b2c9';
const DEPLOYER = '0x4aC8B5ebEb9D8C3dE3180ddF381D552d59e8835a';
const { chainId } = NETWORKS.gnosis;
// The observed Gnosis quote. The local test must never contact the public bundler.
const FEE = 1_575_000_000n;
const PREFUND = 2_500_000n * FEE;
const abi = parseAbi([
  'function getUsername(address) view returns (string)',
  'function adminCall(address,bytes) returns (bytes)',
  'function computeSalt(string,string) pure returns (bytes32)',
  'function computeAddress(bytes32) view returns (address)',
  'function deploy(bytes32,bytes) returns (address)',
  'function setAutomaticBudget(uint8,uint128)',
  'function getAutomaticBudget(uint8) view returns (uint128,uint128,uint32)',
  'function setSponsorshipGasCaps(uint8,(uint64,uint64,uint32,uint32,uint32,uint32))',
  'function setOrgDeployConfig(uint128,uint128,uint8,bool,address)',
  'function getOrgDeployCount(address) view returns (uint8)',
  'function upgradeBeaconDirect(string,address,string)',
  'function pauseSolidarityDistribution()',
  'function unpauseSolidarityDistribution()',
  'function getLiquidity() view returns (bool,uint256,uint256,uint256)',
  'function getSharedSpendApproval(bytes32) view returns (uint128,uint48)',
]);

async function fork(onTestFinished) {
  const anvil = spawn('anvil', [
    '--host', '127.0.0.1', '--port', '0', '--accounts', '0',
    '--fork-url', 'https://rpc.gnosischain.com',
    '--fork-block-number', '50067294',
  ], { stdio: ['ignore', 'pipe', 'inherit'] });
  onTestFinished(() => { anvil.kill(); });
  const lines = createInterface({ input: anvil.stdout });
  const port = await new Promise((resolve, reject) => {
    anvil.once('error', reject);
    anvil.once('exit', () => reject(new Error('Anvil exited before it was ready')));
    lines.on('line', line => {
      const match = line.match(/Listening on 127\.0\.0\.1:(\d+)/);
      if (match) resolve(match[1]);
    });
  });
  const url = 'http://127.0.0.1:' + port;
  const rpcFetch = globalThis.fetch;
  vi.stubGlobal('fetch', (input, options) => {
    if (new URL(input.url ?? input).origin !== url) throw new Error('Unexpected non-local request');
    return rpcFetch(input, options);
  });
  const client = createPublicClient({ transport: http(url, { retryCount: 0 }), pollingInterval: 100, cacheTime: 0 });
  expect(await client.request({ method: 'web3_clientVersion' })).toMatch(/anvil/i);
  expect(await client.getChainId()).toBe(chainId);
  await client.request({ method: 'anvil_impersonateAccount', params: [OWNER] });
  await client.request({ method: 'anvil_setBalance', params: [OWNER, toHex(10n ** 18n)] });
  async function send(to, data, value = 0n, status = 'success') {
    expect(anvil.exitCode).toBeNull();
    const hash = await client.request({
      method: 'eth_sendTransaction', params: [{ from: OWNER, to, data, gas: toHex(16_500_000n), value: toHex(value) }],
    });
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 60_000 });
    if (receipt.status !== status) {
      const trace = await client.request({ method: 'debug_traceTransaction', params: [hash, { tracer: 'callTracer' }] });
      throw new Error(`Expected ${status}, got ${receipt.status} at ${to}, gas used ${receipt.gasUsed}, revert ${trace.output?.slice(0, 512)}`);
    }
    return receipt;
  }
  const read = (address, functionName, args) => client.readContract({ address, abi, functionName, args });
  return { client, send, read };
}

// Deterministic, test-only identities keep the historical RPC reads reproducible.
let credentialNumber = 0;
function freshVirtualCredential() {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_E2E_PASSKEY_SEED', toHex(++credentialNumber, { size: 32 }));
}

async function signedRegistration(client, terms, username) {
  // The virtual authenticator caches one key. Start with a fresh one for each registration.
  freshVirtualCredential();
  const { getVirtualPasskeyCredential } = await import('@/services/e2e/virtualPasskey');
  const credential = getVirtualPasskeyCredential();
  const sender = await computeCounterfactualAddress(client, FACTORY, credential);
  const { initCode } = await resolveAccountDeployment({
    publicClient: client, credential: { ...credential, accountAddress: sender }, factoryAddress: FACTORY, chainId,
  });
  const callData = encodeFunctionData({
    abi: PasskeyAccountAbi, functionName: 'execute',
    args: [REGISTRY, 0n, encodeIntent(buildRegisterAccount({ registryAddress: REGISTRY, username })).data],
  });
  const build = terms ? buildSolidarityRegistrationOp : buildUserOp;
  const userOp = await build({
    ...terms, sender, initCode, callData, publicClient: client,
    bundlerClient: {
      getUserOperationGasPrice: async () => ({
        standard: { maxFeePerGas: FEE, maxPriorityFeePerGas: FEE },
      }),
      estimateUserOperationGas: async () => ({
        callGasLimit: 300_000n, verificationGasLimit: 1_500_000n, preVerificationGas: 100_000n,
      }),
    },
  });
  const context = { publicClient: client, chainId, userOp };
  if (terms) await checkRegistrationCoverage(context);
  const hash = getUserOpHash(userOp, ENTRY_POINT_ADDRESS, chainId);
  expect(await client.readContract({
    address: ENTRY_POINT_ADDRESS, abi: entryPoint07Abi, functionName: 'getUserOpHash', args: [packUserOperationV07(userOp)],
  })).toBe(hash);
  userOp.signature = await signUserOpWithPasskey(hash, credential.rawCredentialId);
  if (terms) await recheckSignedRegistration({ ...context, userOpHash: hash });
  const cost = BigInt(requiredPrefundV07({ paymasterVerificationGasLimit: 0n, paymasterPostOpGasLimit: 0n, ...userOp }));
  return { hash, packed: packUserOperationV07(userOp), context, cost };
}

it.runIf(process.env.POA_SPONSORSHIP_FORK_TEST === '1')('sponsors Gnosis passkey signup and organization setup through the upgraded hub', async ({ onTestFinished }) => {
  const { entries } = JSON.parse(await readFile(process.env.POA_V24_PLAN, 'utf8'));
  const artifact = JSON.parse(await readFile(process.env.POA_V24_LENS_ARTIFACT, 'utf8'));
  vi.stubEnv('NEXT_PUBLIC_E2E_MODE', 'true');
  vi.stubGlobal('window', { location: new URL('https://poa.box') });
  onTestFinished(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const { client, read, send } = await fork(onTestFinished);
  const terms = () => getRegistrationTerms({
    publicClient: client, chainId, factoryAddress: FACTORY, registryAddress: REGISTRY, paymasterAddress: HUB,
  }, FEE);
  const originalLiquidity = await read(HUB, 'getLiquidity');
  const deposit = originalLiquidity[3];
  await expect(terms()).rejects.toThrow(); // v23
  for (const { name, version, predicted, creationCode, runtimeHash } of entries) {
    const salt = await read(DEPLOYER, 'computeSalt', [name, version]);
    expect((await read(DEPLOYER, 'computeAddress', [salt])).toLowerCase()).toBe(predicted.toLowerCase());
    if (!await client.getCode({ address: predicted })) {
      await send(DEPLOYER, encodeFunctionData({ abi, functionName: 'deploy', args: [salt, creationCode] }));
    }
    expect(keccak256(await client.getCode({ address: predicted }))).toBe(runtimeHash);
  }
  const lensSalt = await read(DEPLOYER, 'computeSalt', ['PaymasterHubLens', 'v24']);
  expect((await read(DEPLOYER, 'computeAddress', [lensSalt])).toLowerCase()).toBe('0x47318384694a34e8a0debac4d9e42cd27ecbd9a8');
  const code = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object, args: [HUB] });
  await send(DEPLOYER, encodeFunctionData({ abi, functionName: 'deploy', args: [lensSalt, code] }));
  const implementation = entries.find(entry => entry.name === 'PaymasterHub').predicted;
  await send(SATELLITE, encodeFunctionData({ abi, functionName: 'upgradeBeaconDirect', args: ['PaymasterHub', implementation, 'v24'] }));
  const adminCall = (target, functionName, args) => {
    const data = encodeFunctionData({ abi, functionName, args });
    return send(SATELLITE, encodeFunctionData({ abi, functionName: 'adminCall', args: [target, data] }));
  };
  for (const [subject, call, pre] of [[3, 500_000, 100_000], [4, 30_000_000, 250_000]]) {
    await adminCall(HUB, 'setSponsorshipGasCaps', [subject, [1_600_000_000n, 1_600_000_000n, call, 1_500_000, pre, 500_000]]);
  }
  await adminCall(HUB, 'setOrgDeployConfig', [24_000_000_000_000_000n, 50n, 2, true, ORG_DEPLOYER]);
  await expect(terms()).rejects.toThrow(); // New automatic path starts disabled.
  const setLimit = value => adminCall(HUB, 'setAutomaticBudget', [3, value]);
  await setLimit(2n * PREFUND);
  expect(await read(HUB, 'getLiquidity')).toEqual(originalLiquidity);
  const fund = (account, value) => send(ENTRY_POINT_ADDRESS, encodeFunctionData({
    abi: entryPoint07Abi, functionName: 'depositTo', args: [account],
  }), value);
  const balance = (account = HUB) => client.readContract({
    address: ENTRY_POINT_ADDRESS, abi: entryPoint07Abi, functionName: 'balanceOf', args: [account],
  });
  const config = await terms();
  const day = Number((await client.getBlock()).timestamp / 86400n);
  expect(config.paymasterAddress.toLowerCase()).toBe(HUB.toLowerCase());
  expect(config.paymasterData.endsWith('504f4134' + toHex(day, { size: 4 }).slice(2))).toBe(true);
  async function expectUsage(utcDay, count) {
    const [, reserved, lastDay] = await read(HUB, 'getAutomaticBudget', [3]);
    expect(lastDay === utcDay ? reserved : 0n).toBe(BigInt(count) * PREFUND);
  }
  const bundle = (ops, status) => send(ENTRY_POINT_ADDRESS, encodeFunctionData({
    abi: entryPoint07Abi, functionName: 'handleOps', args: [ops.map(op => op.packed), OWNER],
  }), 0n, status);

  const username = 'v24signup';
  const first = await signedRegistration(client, config, username);
  expect(first.cost).toBe(PREFUND);
  const duplicate = await signedRegistration(client, config, username);
  const mixedCase = await signedRegistration(client, config, 'V24Signup');
  const second = await signedRegistration(client, config, 'v24race');
  const third = await signedRegistration(client, config, 'overquota');
  expect(await read(HUB, 'getSharedSpendApproval', [first.hash])).toEqual([0n, 0]);
  await adminCall(HUB, 'pauseSolidarityDistribution');
  await expect(terms()).rejects.toThrow();
  await bundle([first], 'reverted');
  await adminCall(HUB, 'unpauseSolidarityDistribution');
  await bundle([{ packed: { ...first.packed, signature: second.packed.signature } }], 'reverted');
  await expectUsage(day, 0);
  expect(await balance()).toBe(deposit);
  await bundle([first, second, third], 'reverted'); // All three cannot fit in the same bundle.
  await expectUsage(day, 0);
  expect(await balance()).toBe(deposit);
  // Two sponsored attempts at the same normalized name reject the entire bundle.
  for (const competing of [duplicate, mixedCase]) {
    await bundle([first, competing], 'reverted');
    expect(await client.getCode({ address: first.packed.sender })).toBeUndefined();
    expect(await client.getCode({ address: competing.packed.sender })).toBeUndefined();
    await expectUsage(day, 0);
    expect(await balance()).toBe(deposit);
  }
  const events = receipt => parseEventLogs({
    abi: entryPoint07Abi, eventName: 'UserOperationEvent', logs: receipt.logs,
  }).map(event => event.args);
  const [created] = events(await bundle([first], 'success'));
  expect(created).toMatchObject({ paymaster: HUB, userOpHash: first.hash, success: true });
  expect(await read(REGISTRY, 'getUsername', [first.packed.sender])).toBe(username);
  await expectUsage(day, 1);
  expect(await balance()).toBe(deposit - created.actualGasCost);

  // A self-funded account can still take the name after validation and before execution.
  const selfPaid = await signedRegistration(client, null, 'v24race');
  await fund(selfPaid.packed.sender, selfPaid.cost);
  const receipt = await bundle([selfPaid, second], 'success');
  const [winner, failed] = events(receipt);
  expect(winner).toMatchObject({ paymaster: zeroAddress, userOpHash: selfPaid.hash, success: true });
  expect(await balance(selfPaid.packed.sender)).toBe(selfPaid.cost - winner.actualGasCost);
  expect(failed).toMatchObject({ paymaster: HUB, userOpHash: second.hash, success: false });
  const [failure] = parseEventLogs({ abi: entryPoint07Abi, eventName: 'UserOperationRevertReason', logs: receipt.logs });
  expect(failure.args).toMatchObject({ userOpHash: second.hash, revertReason: toFunctionSelector('UsernameTaken()') });
  const spent = [created, failed].reduce((sum, event) => {
    expect(event.actualGasCost).toBeGreaterThan(0n);
    expect(event.actualGasCost).toBeLessThanOrEqual(first.cost);
    return sum + event.actualGasCost;
  }, 0n);
  expect(await balance()).toBe(deposit - spent);
  expect(await read(REGISTRY, 'getUsername', [selfPaid.packed.sender])).toBe('v24race');
  expect(await read(REGISTRY, 'getUsername', [second.packed.sender])).toBe('');
  expect(await client.getCode({ address: second.packed.sender })).toBeTruthy();
  await expectUsage(day, 2);
  await expect(terms()).rejects.toThrow();
  await expect(recheckSignedRegistration({ ...third.context, userOpHash: third.hash })).rejects.toThrow();
  await bundle([third], 'reverted'); // Daily cap hit even though the second call failed.

  // Restore one slot so a replay and an expired operation cannot be blocked by the quota.
  await setLimit(25_000_000_000_000_000n);
  await expectUsage(day, 2);
  await recheckSignedRegistration({ ...third.context, userOpHash: third.hash });
  await bundle([first], 'reverted');
  await bundle([second], 'reverted');
  const next = day + 1;
  await client.request({ method: 'evm_setNextBlockTimestamp', params: [next * 86400 + 1] });
  await client.request({ method: 'evm_mine', params: [] });
  const renewed = await terms();
  expect(renewed.paymasterData.endsWith('504f4134' + toHex(next, { size: 4 }).slice(2))).toBe(true);
  await expect(recheckSignedRegistration({ ...third.context, userOpHash: third.hash })).rejects.toThrow();
  await bundle([third], 'reverted'); // Signed before midnight.
  expect(await balance()).toBe(deposit - spent);
  await expectUsage(next, 0);
  const fourth = await signedRegistration(client, renewed, 'newday');
  await bundle([fourth], 'success');
  expect(await read(REGISTRY, 'getUsername', [fourth.packed.sender])).toBe('newday');
  await expectUsage(next, 1);

  // With ample deposit and attempts left, a seventh standard quote would breach 0.025 xDAI.
  const overBudget = await signedRegistration(client, renewed, 'overbudget');
  for (let i = 2; i <= 6; i++) {
    const signup = await signedRegistration(client, renewed, 'newday' + i);
    await bundle([signup], 'success');
    await expectUsage(next, i);
  }
  const availableDeposit = await balance();
  expect(availableDeposit).toBeGreaterThan(PREFUND);
  await expect(terms()).rejects.toThrow();
  await expect(recheckSignedRegistration({ ...overBudget.context, userOpHash: overBudget.hash })).rejects.toThrow();
  await bundle([overBudget], 'reverted');
  await expectUsage(next, 6);
  expect(await balance()).toBe(availableDeposit);
  // Exercise the actual enrollment service as well as the individual builders.
  // The transport adapter submits only to the child fork's real EntryPoint.
  await client.request({ method: 'evm_setNextBlockTimestamp', params: [(next + 1) * 86400 + 1] });
  await client.request({ method: 'evm_mine', params: [] });
  freshVirtualCredential();
  const storage = recoveryTestStorage();
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { location: new URL('https://poa.box'), localStorage: storage, dispatchEvent: vi.fn() });
  vi.stubGlobal('navigator', { locks: fakeBrowserLocks() });
  const { PasskeyOnboardingService } = await import('@/services/web3/domain/PasskeyOnboardingService');
  let serviceReceipt;
  const bundlerClient = {
    getUserOperationGasPrice: async () => ({ standard: { maxFeePerGas: FEE, maxPriorityFeePerGas: FEE } }),
    sendUserOperation: vi.fn(async op => {
      expect(op.paymaster.toLowerCase()).toBe(HUB.toLowerCase());
      expect(op.entryPointAddress.toLowerCase()).toBe(ENTRY_POINT_ADDRESS.toLowerCase());
      serviceReceipt = await bundle([{ packed: packUserOperationV07(op) }], 'success');
      return parseEventLogs({ abi: entryPoint07Abi, eventName: 'UserOperationEvent', logs: serviceReceipt.logs })[0].args.userOpHash;
    }),
    waitForUserOperationReceipt: async () => ({ receipt: serviceReceipt, success: events(serviceReceipt)[0].success }),
  };
  const service = new PasskeyOnboardingService({
    mode: 'solidarity', publicClient: client, bundlerClient, factoryAddress: FACTORY,
    paymasterAddress: HUB, registryAddress: REGISTRY, chainId, initiator: { account: null, authType: null },
  });
  const result = await service.onboard('service_signup');
  expect(result.transactionHash).toBe(serviceReceipt.transactionHash);
  expect(await read(REGISTRY, 'getUsername', [result.accountAddress])).toBe('service_signup');
  expect(bundlerClient.sendUserOperation).toHaveBeenCalledOnce();
  await expectUsage(next + 1, 1);

  // The actual UI mapper, passkey and account.execute run through EntryPoint.
  // Org coverage has a separate budget and does not consume the signup quota.
  const { initialState, deployerReducer, ACTION_TYPES } = await import('@/features/deployer/context/deployerReducer');
  const { getTemplateDefaults, TEMPLATE_IDS } = await import('@/features/deployer/templates/templateDefinitions');
  const { mapStateToAccessV2DeploymentParams } = await import('@/features/deployer/utils/deploymentMapperV2');
  const { encodeOrgDeploymentCalldata, decodeOrgDeploymentResult, ORG_DEPLOYER_SCHEMA } = await import('@/features/deployer/utils/orgDeployerBoundary');
  const { preparePasskeyOrgDeployment } = await import('@/services/web3/domain/passkeyOrgDeployment');
  const state = deployerReducer(structuredClone(initialState), {
    type: ACTION_TYPES.APPLY_TEMPLATE, payload: getTemplateDefaults(TEMPLATE_IDS.WORKER_COOP),
  });
  state.organization = { ...initialState.organization, name: 'Passkey launch', description: 'A new community', username: 'service_signup' };
  state.paymaster = { ...initialState.paymaster, fundingAmountEth: '0' };
  const params = mapStateToAccessV2DeploymentParams(state, result.accountAddress, { registryAddress: REGISTRY });
  const calldata = encodeOrgDeploymentCalldata({ schema: ORG_DEPLOYER_SCHEMA.ACCESS_V2, params });
  const schema = ORG_DEPLOYER_SCHEMA.ACCESS_V2;
  const { data } = await client.call({ account: result.accountAddress, to: ORG_DEPLOYER, data: calldata });
  const expectedAuthority = decodeOrgDeploymentResult({ schema, calldata, data }).membershipAuthority;
  const prepare = () => preparePasskeyOrgDeployment({
    network: NETWORKS.gnosis, account: result.accountAddress, passkey: result, schema, expectedAuthority,
    factoryAddress: FACTORY, registryAddress: REGISTRY, orgDeployerAddress: ORG_DEPLOYER,
    paymasterHubProxy: HUB, registration: { username: 'service_signup', register: false }, funding: 0n, calldata, guard: () => {},
    clients: { publicClient: client, bundlerClient, initCode: '0x' },
  });
  await adminCall(HUB, 'setAutomaticBudget', [4, 50_000_000_000_000_000n]);
  const beforeOrg = await balance();
  const deployment = await prepare();
  expect(deployment.payment).toEqual({ payer: 'sponsored', maxFee: '0.02260125' });
  // This test authenticator uses whole Unix seconds for its signature
  // counter. Ensure the second assertion advances it even on a warm fork.
  await delay(1_001);
  await deployment.submit('sponsored');
  const [orgEvent] = events(serviceReceipt);
  expect(orgEvent).toMatchObject({ paymaster: HUB, success: true });
  const [createdOrg] = parseEventLogs({ abi: OrgDeployerNewAbi, eventName: 'OrgDeployed', logs: serviceReceipt.logs });
  expect(createdOrg.args.orgId).toBe(params.orgId);
  expect(await read(HUB, 'getSharedSpendApproval', [orgEvent.userOpHash])).toEqual([0n, 0]);
  expect(await balance()).toBe(beforeOrg - orgEvent.actualGasCost);
  expect(await read(HUB, 'getOrgDeployCount', [result.accountAddress])).toBe(1);
  expect(await read(HUB, 'getAutomaticBudget', [4])).toEqual([50_000_000_000_000_000n, 14_350_000n * FEE, next + 1]);
  await expectUsage(next + 1, 1);
  const [initialized, orgClaims, fundClaims, remaining] = await read(HUB, 'getLiquidity');
  expect(initialized).toBe(true);
  expect(remaining).toBeGreaterThanOrEqual(orgClaims + fundClaims);
  expect(bundlerClient.sendUserOperation).toHaveBeenCalledTimes(2);
}, 180_000);
