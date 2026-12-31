import { keccak256, parseAbi, zeroHash } from 'viem';
import { packUserOperationV07, hashUserOperationV07 } from '@poa-box/core/accounts/userop-v07';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { NETWORKS } from '@/config/networks';
import { SubjectType, encodeAutomaticPaymasterData } from '@/services/web3/passkey/paymasterData';
import { requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import { SIGNUP_GAS, AUTOMATIC_MAX_FEE, checkRegistrationFees } from '@/services/web3/passkey/userOpBuilder';

// Only the Gnosis deployment has a reviewed automatic policy.
export const registrationNetwork = Object.freeze({
  chainId: NETWORKS.gnosis.chainId,
  factoryAddress: '0x6B5E116688A0903a80d9eb9E0CbBDbd3aD3ce025',
  registryAddress: '0x55F72CEB09cBC1fAAED734b6505b99b0a1DFA1cA',
  paymasterAddress: '0xdEf1038C297493c0b5f82F0CDB49e929B53B4108',
});
export const ORG_DEPLOYER = '0x1Ad59E785E3aec1c53069f78bEcC24EcFE6a5d1c';
// The lens is immutable. Verify its deployment before trusting a quote.
const LENS_CODE_HASH = '0x33b73f9f2b1478e2bdfe7763d1aa7f2110d357f3854c3a0059ad5c81e2ed7c58';
const lens = {
  address: '0x47318384694A34e8A0debaC4d9e42cd27ECBD9a8',
  abi: parseAbi([
    'function hub() view returns (address)',
    'function wouldValidate(bytes32 orgId, (address sender, uint256 nonce, bytes initCode, bytes callData, bytes32 accountGasLimits, uint256 preVerificationGas, bytes32 gasFees, bytes paymasterAndData, bytes signature) op, uint256 maxCost) view returns (bool, string)',
  ]),
};
const hub = {
  address: registrationNetwork.paymasterAddress,
  abi: parseAbi([
    'function getAutomaticBudget(uint8) view returns (uint128 dailyLimit, uint128 reserved, uint32 currentDay)',
    'function getOnboardingConfig() view returns ((uint128 maxGasPerCreation, uint128 dailyCreationLimit, uint128 attemptsToday, uint32 currentDay, bool enabled, address accountRegistry, uint8 maxOnboardingsPerAccount))',
    'function getSolidarityFund() view returns ((uint128 balance, uint32 numActiveOrgs, uint16 feePercentageBps, bool distributionPaused))',
  ]),
};
const unavailable = () => new Error('We can’t cover account setup right now. Please try again later.');
const sameAddress = (a, b) => a?.toLowerCase() === b.toLowerCase();

async function verifiedLens(publicClient, blockNumber) {
  const [code, target] = await Promise.all([
    publicClient.getBytecode({ address: lens.address, blockNumber }),
    publicClient.readContract({ ...lens, functionName: 'hub', blockNumber }),
  ]);
  if (!code || keccak256(code) !== LENS_CODE_HASH || !sameAddress(target, hub.address)) throw unavailable();
}

async function snapshot(publicClient, chainId, minimumSeconds) {
  if (chainId !== registrationNetwork.chainId || await publicClient.getChainId() !== chainId) throw unavailable();
  const { number, timestamp } = await publicClient.getBlock({ blockTag: 'latest' });
  // The day comes from the network. Avoid prompting for a signature about to expire.
  if (typeof number !== 'bigint' || typeof timestamp !== 'bigint' || timestamp < 86400n
    || 86400n - timestamp % 86400n <= minimumSeconds) throw unavailable();
  return { blockNumber: number, day: Number(timestamp / 86400n) };
}

// Before a credential exists, only the global limits can be checked. The lens
// checks the actual operation after creation and once more after signing.
export async function getRegistrationTerms({ publicClient, bundlerClient, chainId, factoryAddress, registryAddress, paymasterAddress }, quotedFee) {
  try {
    if (!sameAddress(factoryAddress, registrationNetwork.factoryAddress)
      || !sameAddress(registryAddress, registrationNetwork.registryAddress)
      || !sameAddress(paymasterAddress, hub.address)) throw unavailable();
    const maxFee = quotedFee ?? (await checkRegistrationFees(bundlerClient)).maxFeePerGas;
    if (typeof maxFee !== 'bigint' || maxFee <= 0n || maxFee > AUTOMATIC_MAX_FEE) throw unavailable();
    const { blockNumber, day } = await snapshot(publicClient, chainId, 60n);
    const [, [limit, reserved, budgetDay], config, fund] = await Promise.all([
      verifiedLens(publicClient, blockNumber),
      publicClient.readContract({ ...hub, functionName: 'getAutomaticBudget', args: [SubjectType.ONBOARDING], blockNumber }),
      publicClient.readContract({ ...hub, functionName: 'getOnboardingConfig', blockNumber }),
      publicClient.readContract({ ...hub, functionName: 'getSolidarityFund', blockNumber }),
    ]);
    const prefund = SIGNUP_GAS * maxFee;
    const attempts = config.currentDay === day ? config.attemptsToday : 0n;
    const used = budgetDay === day ? reserved : 0n;
    if (!sameAddress(config.accountRegistry, registryAddress)
      || config.enabled !== true || fund.distributionPaused !== false || !(fund.balance >= prefund)
      || !(config.maxGasPerCreation >= prefund) || !(attempts < config.dailyCreationLimit)
      || !(limit >= used + prefund)) throw unavailable();
    return { paymasterAddress, paymasterData: encodeAutomaticPaymasterData(SubjectType.ONBOARDING, day) };
  } catch {
    throw unavailable();
  }
}

export async function getOrgDeploymentTerms({ publicClient, chainId, paymasterAddress }) {
  if (!sameAddress(paymasterAddress, hub.address)) throw unavailable();
  const { blockNumber, day } = await snapshot(publicClient, chainId, 60n);
  await verifiedLens(publicClient, blockNumber);
  return { paymasterAddress, paymasterData: encodeAutomaticPaymasterData(SubjectType.ORG_DEPLOY, day) };
}

async function checkOperation({ userOp, publicClient, chainId, guard = () => {}, userOpHash }, subject, afterSigning) {
  guard();
  try {
    if (!sameAddress(userOp.paymaster, hub.address) || userOp.authorization
      || (subject === SubjectType.ONBOARDING && !sameAddress(userOp.factory, registrationNetwork.factoryAddress))
      || (subject === SubjectType.ORG_DEPLOY && (userOp.factory || userOp.factoryData))
      || (afterSigning && userOpHash !== hashUserOperationV07(userOp, ENTRY_POINT_ADDRESS, chainId))) throw unavailable();
    const { blockNumber, day } = await snapshot(publicClient, chainId, afterSigning ? 30n : 60n);
    guard();
    if (userOp.paymasterData !== encodeAutomaticPaymasterData(subject, day)) throw unavailable();
    // Never send the passkey assertion to the preflight RPC.
    const operation = packUserOperationV07({ ...userOp, signature: '0x' });
    const [covered] = await publicClient.readContract({
      ...lens, functionName: 'wouldValidate', args: [zeroHash, operation, requiredPrefund(userOp)], blockNumber,
    });
    if (covered !== true) throw unavailable();
  } catch {
    guard();
    if (subject === SubjectType.ORG_DEPLOY) throw new Error('We can’t cover organization setup right now. Review your payment options and try again.');
    throw new Error('We can’t cover account setup right now. Your passkey is saved. Please try again later.');
  }
  guard();
}

export const checkRegistrationCoverage = context => checkOperation(context, SubjectType.ONBOARDING, false);
export const recheckSignedRegistration = context => checkOperation(context, SubjectType.ONBOARDING, true);
export const checkOrgDeploymentCoverage = context => checkOperation(context, SubjectType.ORG_DEPLOY, false);
export const recheckSignedDeployment = context => checkOperation(context, SubjectType.ORG_DEPLOY, true);
