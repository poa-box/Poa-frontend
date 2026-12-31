import { ethers } from 'ethers';
import { parse } from 'graphql';
import { OrgRegistryAbi } from '@poa-box/core/abis/OrgRegistry';
import { UniversalAccountRegistryAbi } from '@poa-box/core/abis/UniversalAccountRegistry';
import { getClient } from '@/util/apolloClient';
import { getNetworkByChainId } from '@/config/networks';
import { createChainClients } from '@/services/web3/utils/chainClients';
import { resolveAccountDeployment, restoreCredentialKeys } from '@/services/web3/passkey/accountReadiness';
import { signRegistration, getSkipRegistrationDefaults } from '@/services/web3/utils/registrySigner';

const DEPLOY_ADDRESSES = parse(`
  query LaunchAddresses($passkey: Boolean!) {
    poaManagerContracts(first: 1) {
      orgDeployerProxy orgRegistryProxy globalAccountRegistryProxy paymasterHubProxy
    }
    passkeyAccountFactories(first: 1) @include(if: $passkey) { id }
  }
`);
const valid = value => ethers.utils.isAddress(value || '') && value !== ethers.constants.AddressZero;

export async function readLaunchAddresses(network, passkey) {
  const { data } = await getClient(network.subgraphUrl).query({
    query: DEPLOY_ADDRESSES, variables: { passkey }, fetchPolicy: 'network-only',
  });
  const manager = data?.poaManagerContracts?.[0];
  const addresses = {
    orgDeployerAddress: manager?.orgDeployerProxy,
    registryAddress: manager?.globalAccountRegistryProxy,
    orgRegistryAddress: manager?.orgRegistryProxy,
  };
  if (!Object.values(addresses).every(valid)) {
    throw new Error(`We couldn’t find the launch service on ${network.name}. Check your network choice or try again.`);
  }
  return {
    ...addresses, paymasterHubProxy: manager.paymasterHubProxy,
    factoryAddress: data?.passkeyAccountFactories?.[0]?.id,
  };
}

// Verify actual registry state, including the normalized ID of any renamed
// or retired organization. Discovery intentionally hides unsupported entries.
export async function checkRegistries({ provider, addresses, orgId, account, username }) {
  const organizations = new ethers.Contract(addresses.orgRegistryAddress, OrgRegistryAbi, provider);
  const users = new ethers.Contract(addresses.registryAddress, UniversalAccountRegistryAbi, provider);
  const [org, existing] = await Promise.all([organizations.orgOf(orgId), users.getUsername(account)]);
  if (org.exists) throw new Error('An organization already uses this name. Choose another name in Details.');
  if (existing) return { username: existing, register: false };
  if (!username?.trim()) throw new Error('Choose a username before launching.');
  const owner = await users.getAddressOfUsername(username);
  if (owner !== ethers.constants.AddressZero && owner.toLowerCase() !== account.toLowerCase()) {
    throw new Error('Someone already uses that username on this network. Choose another network in Tools or update your account username before trying again.');
  }
  return { username, register: true };
}

export async function prepareRegistration({ signer, refresh, provider, registryAddress, chainId, registration, guard }) {
  if (!signer || !registration.register) return getSkipRegistrationDefaults();
  const sign = async wallet => {
    const { deadline, nonce, signature } = await signRegistration({
      signer: wallet, registryAddress, username: registration.username, deadlineSeconds: 1209600,
      chainId, readProvider: provider, guard,
    });
    return { regDeadline: deadline, regNonce: nonce, regSignature: signature };
  };
  try {
    return await sign(signer);
  } catch (error) {
    if (isCancelled(error)) throw error;
    // After a network switch the connector's signer can still be stale.
    guard();
    return sign(await refresh());
  }
}

export function isCancelled(error) {
  return ['ACTION_REJECTED', 4001].includes(error?.code) || error?.name === 'NotAllowedError'
    || error?.cause?.code === 4001 || error?.error?.code === 4001;
}

export async function prepareAccount({ network, addresses, passkey, guard }) {
  const clients = createChainClients(network.chainId);
  try {
    const credential = await restoreCredentialKeys(passkey, {
      clientForChain: id => createChainClients(id)?.publicClient, guard,
    });
    const { initCode } = await resolveAccountDeployment({
      credential, factoryAddress: addresses.factoryAddress, publicClient: clients.publicClient,
      chainId: network.chainId, guard,
    });
    return { ...clients, initCode };
  } catch {
    guard();
    const home = getNetworkByChainId(passkey.credentialChainId);
    const help = home && home.chainId !== network.chainId
      ? `Select ${home.name} in Tools or use a different account.`
      : 'Check your connection or sign in again.';
    throw new Error(`We couldn’t verify this passkey on ${network.name}. ${help}`);
  }
}
