import { ethers } from 'ethers';
import { deriveOrgId } from '@poa-box/core/tx/org';
import { requireDeploymentModuleAddresses } from '@poa-box/core/deployment/policy';
import { validateDeployerState } from '@/features/deployer/validation/schemas';
import { resolveRoleUsernames } from '@/features/deployer/utils/usernameResolver';
import { prepareLaunchMetadata } from '@/features/deployer/utils/prepareLaunchMetadata';
import { mapStateToAccessV2DeploymentParams, validateAccessV2Representability } from '@/features/deployer/utils/deploymentMapperV2';
import { getCoreFundingValue } from '@/lib/deployment/coreDeployment';
import {
  assertDeployedOrgDeployerSchema, detectOrgDeployerSchema, encodeOrgDeploymentCalldata,
} from '@/features/deployer/utils/orgDeployerBoundary';
import { simulateDeployCalldata } from '@/services/web3/domain/orgLaunchSimulation';
import { saveLaunch, clearLaunch } from '@/services/web3/domain/orgLaunchReceipt';
import {
  readLaunchAddresses, checkRegistries, prepareRegistration, prepareAccount,
} from '@/services/web3/domain/orgLaunchAccount';
import { preparePasskeyOrgDeployment } from '@/services/web3/domain/passkeyOrgDeployment';
import { deployWithCalldata } from '../../../../scripts/newDeployment';

export function launchErrorMessage(error, network) {
  const message = error?.message || '';
  if (/AA21|prefund|insufficient funds|insufficient balance|no funds|balance too low/i.test(message)) {
    return `This account needs ${network.nativeCurrency.symbol} on ${network.name} to launch. Check your account balance and any optional deposit in Tools.`;
  }
  // Provider failures can include full calldata, service URLs or signed requests.
  if (!message || message.length > 350 || /0x[0-9a-f]{40}|https?:|Request Arguments|JSON-RPC/i.test(message)) {
    return 'We couldn’t verify this launch. Check your connection, account and network, then try again.';
  }
  return message;
}

export async function launchOrganization({
  state, network, account, passkey, username, walletForNetwork, upload, confirm, onProgress, onSubmitted, guard,
}) {
  const { chainId } = network;
  const orgName = state.organization.name;
  const { orgId } = deriveOrgId(orgName);
  const validation = validateDeployerState(state);
  if (!validation.isValid) throw new Error(Object.values(validation.errors).flat().join(' '));
  onProgress('Checking your name, founding members and voting rules…');
  const provider = new ethers.providers.JsonRpcProvider(network.rpcUrl, { chainId, name: network.name });
  const [addresses, roles] = await Promise.all([
    readLaunchAddresses(network, !!passkey),
    resolveRoleUsernames(state.roles),
  ]);
  const proxyAddress = addresses.orgDeployerAddress;
  const resolved = { ...state, roles };
  const valid = validateAccessV2Representability(resolved, account, { membersResolved: true });
  if (!valid.isValid) throw new Error(valid.errors.join(' '));
  guard();

  const [boundary, registration, clients] = await Promise.all([
    detectOrgDeployerSchema({ provider, address: proxyAddress }),
    checkRegistries({ provider, addresses, orgId, account, username }),
    passkey ? prepareAccount({ network, addresses, passkey, guard }) : null,
  ]);
  guard();
  const valueWei = getCoreFundingValue(state.paymaster);
  if (!valueWei.isZero() && (await provider.getBalance(account)).lt(valueWei)) {
    throw new Error('Your account balance is below the optional deposit. Lower the deposit in Tools.');
  }
  let signer = passkey ? null : await walletForNetwork();
  guard();
  if (signer && registration.register) onProgress('Confirm your username in your wallet. This signature won’t launch the organization.');
  const regSignatureData = await prepareRegistration({
    signer, refresh: async () => { signer = await walletForNetwork(true); return signer; }, provider,
    registryAddress: addresses.registryAddress, chainId, registration, guard,
  });
  guard();
  const prepared = await prepareLaunchMetadata(resolved);
  guard();
  const params = mapStateToAccessV2DeploymentParams(prepared.state, account, {
    ...addresses, metadataHash: prepared.metadataHash, deployerUsername: registration.username, regSignatureData,
  });
  const { schema } = boundary;
  const zkEmailEnabled = state.features.zkEmailInvitesEnabled === true;
  const rewardLimits = state.features.rewardLimits;
  const calldata = encodeOrgDeploymentCalldata({ schema, params, zkEmailEnabled, rewardLimits });
  onProgress(`Testing this setup on ${network.name} and checking fees…`);
  const predicted = await simulateDeployCalldata({
    provider, to: proxyAddress, from: account, calldata, valueWei, orgDeployerSchema: schema,
  });
  const required = ['membershipAuthority'];
  if (zkEmailEnabled) required.push('zkEmailInvites');
  if (state.features.educationHubEnabled) required.push('educationHub');
  try {
    requireDeploymentModuleAddresses(predicted, required);
  } catch {
    throw new Error(`${network.name} couldn’t start all the selected tools. Check your choices in Tools or choose another network.`);
  }
  guard();
  const plan = passkey ? await preparePasskeyOrgDeployment({
    ...addresses, network, clients, account, passkey, registration, calldata, funding: valueWei.toBigInt(),
    schema, expectedAuthority: predicted.membershipAuthority, guard,
  }) : null;
  const feeMode = plan?.payment.payer ?? 'wallet';
  guard();
  onProgress('Review your final settings before you confirm.');
  const confirmed = await confirm({
    orgName, isPasskey: !!passkey, deployerAddress: account, networkName: network.name,
    nativeSymbol: network.nativeCurrency.symbol, fundingEth: valueWei.isZero() ? '0' : ethers.utils.formatEther(valueWei),
    params, metadata: prepared.metadata, predicted, rewardLimits,
    feeMode, maxFee: feeMode === 'account' ? `${plan.payment.maxFee} ${network.nativeCurrency.symbol}` : undefined,
  });
  if (!confirmed) return null;
  if (confirmed !== feeMode) throw new Error('Please review your payment choice again.');
  guard();
  onProgress('Saving your public organization and role descriptions…');
  await prepared.publish(upload);
  guard();
  const record = hash => ({
    hash, chainId, orgName, orgId, deployerAddress: account, proxyAddress, kind: passkey ? 'passkey' : 'wallet',
  });
  const submitted = hash => onSubmitted(record(hash));
  if (passkey) {
    onProgress('Confirm with your passkey to launch.');
    await assertDeployedOrgDeployerSchema({ provider, address: proxyAddress, schema });
    return plan.submit(confirmed, {
      onSubmitted: submitted,
      onSending: hash => {
        const identity = record(hash);
        saveLaunch(identity);
        return () => clearLaunch(identity);
      },
    });
  }
  onProgress('Check the network fee in your wallet and confirm to launch.');
  const result = await deployWithCalldata({
    wallet: signer, to: proxyAddress, calldata, valueWei, orgDeployerSchema: schema,
    expectedChainId: chainId, expectedAccount: account, beforeSend: guard, onSubmitted: submitted,
  });
  return result.receipt;
}
