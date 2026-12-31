import { decodeFunctionResult, formatEther } from 'viem';
import { PasskeyAccountAbi } from '@poa-box/core/abis/PasskeyAccount';
import { PasskeyAccountFactoryAbi } from '@poa-box/core/abis/PasskeyAccountFactory';
import { UniversalAccountRegistryAbi } from '@poa-box/core/abis/UniversalAccountRegistry';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { encodePasskeyDeploymentCall, encodeDeploymentAccountInitCode } from '@/lib/deployment/passkeyCalls';
import { createChainClients } from '@/services/web3/utils/chainClients';
import { buildSponsoredOrgDeploymentOp, buildUserOp, getUserOpHash } from '@/services/web3/passkey/userOpBuilder';
import { signUserOpWithPasskey } from '@/services/web3/passkey/passkeySign';
import { requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import {
  registrationNetwork, ORG_DEPLOYER, getOrgDeploymentTerms, checkOrgDeploymentCoverage, recheckSignedDeployment,
} from '@/services/web3/passkey/automaticSponsorship';

const same = (a, b) => a?.toLowerCase() === b.toLowerCase();

async function deploymentInitCode(publicClient, factoryAddress, passkey) {
  const { accountAddress, credentialId, publicKeyX, publicKeyY, salt } = passkey;
  const code = await publicClient.getBytecode({ address: accountAddress });
  if (code && code !== '0x') return '0x';
  if (!factoryAddress) throw new Error('Your account cannot be set up on this network.');
  const expected = await publicClient.readContract({
    address: factoryAddress, abi: PasskeyAccountFactoryAbi, functionName: 'getAddress',
    args: [credentialId, publicKeyX, publicKeyY, BigInt(salt)],
  });
  if (!same(expected, accountAddress)) throw new Error('Your account has a different address on this network.');
  return encodeDeploymentAccountInitCode({ factoryAddress, credentialId, publicKeyX, publicKeyY, salt });
}

/**
 * Prepare a single payment choice before showing the deployment preview. Keep the
 * exact operation private to this closure. The preview must explicitly confirm
 * that choice and no failed or stale confirmation may retry with another payer.
 */
export async function preparePasskeyOrgDeployment({
  chainId, passkey, factoryAddress, registryAddress, orgDeployerAddress, paymasterHubProxy,
  username, calldata, funding, guard, clients = createChainClients(chainId),
}) {
  const { publicClient, bundlerClient } = clients;
  const { accountAddress: sender, rawCredentialId } = passkey;
  const assertChain = async () => {
    guard();
    if (await publicClient.getChainId() !== chainId) throw new Error('The network changed. Please review setup again.');
    guard();
  };
  await assertChain();
  const gnosis = chainId === registrationNetwork.chainId;
  // Even a self-paid confirmation must never send a deposit to a substituted
  // Gnosis deployment target supplied by an old or untrusted index.
  if (gnosis && (!same(orgDeployerAddress, ORG_DEPLOYER) || !same(registryAddress, registrationNetwork.registryAddress)
      || (factoryAddress && !same(factoryAddress, registrationNetwork.factoryAddress)))) {
    throw new Error('We could not verify the setup addresses on Gnosis. Please refresh and try again.');
  }
  const initCode = await deploymentInitCode(publicClient, factoryAddress, passkey);
  let existingName;
  if (registryAddress && (username || gnosis)) {
    existingName = await publicClient.readContract({
      address: registryAddress, abi: UniversalAccountRegistryAbi, functionName: 'getUsername', args: [sender],
    });
  }
  const register = Boolean(username && registryAddress && !existingName);
  const callData = encodePasskeyDeploymentCall({
    accountAddress: sender, registryAddress, username, register, to: orgDeployerAddress,
    data: calldata, value: funding.toString(),
  });
  const base = { sender, initCode, callData, publicClient, bundlerClient };
  const eligible = gnosis && initCode === '0x' && !register
    && existingName && funding === 0n
    && same(paymasterHubProxy, registrationNetwork.paymasterAddress);
  let userOp;
  if (eligible) {
    try {
      const terms = await getOrgDeploymentTerms({ publicClient, chainId, paymasterAddress: paymasterHubProxy });
      const candidate = await buildSponsoredOrgDeploymentOp({ ...base, ...terms });
      await checkOrgDeploymentCoverage({ userOp: candidate, publicClient, chainId, guard });
      // The direct preview simulated the target, but the complete account call
      // must also fit the exact covered execution limit. Never estimate a
      // sponsored operation with a bundler that rewrites its signed envelope.
      const { data } = await publicClient.call({ account: ENTRY_POINT_ADDRESS, to: sender, data: callData, gas: candidate.callGasLimit });
      // Some RPCs return revert bytes instead of throwing. A successful execute
      // returns the encoded deployment result, never a selector or empty bytes.
      const result = decodeFunctionResult({ abi: PasskeyAccountAbi, functionName: 'execute', data });
      if (!result || result === '0x') throw new Error('No deployment result.');
      userOp = candidate;
    } catch {
      // An ineligible action may be offered for explicit payment in the preview.
      guard();
    }
  }
  guard();
  if (!userOp) {
    try {
      userOp = await buildUserOp({ ...base, gasOverrides: { requireEstimate: true } });
    } catch (error) {
      if (/AA21|didn't pay prefund/i.test(error.message)) {
        throw new Error('Setup fees aren’t covered and your account has insufficient funds. Add funds or try again later.');
      }
      throw error;
    }
  }
  const payer = userOp.paymaster ? 'sponsored' : 'account';
  const maxFee = requiredPrefund(userOp);
  if (maxFee <= 0n) throw new Error('Could not check the setup fee. Please try again.');
  const userOpHash = getUserOpHash(userOp, ENTRY_POINT_ADDRESS, chainId);
  const context = { publicClient, chainId, userOp, userOpHash, guard };
  guard();
  let started = false;
  return {
    payment: { payer, maxFee: formatEther(maxFee) },
    async submit(confirmedPayer) {
      if (started || confirmedPayer !== payer) throw new Error('Please review your payment choice again.');
      started = true;
      await assertChain();
      if (payer === 'sponsored') await checkOrgDeploymentCoverage(context);
      userOp.signature = await signUserOpWithPasskey(userOpHash, rawCredentialId);
      await assertChain();
      if (payer === 'sponsored') await recheckSignedDeployment(context);
      if (userOpHash !== getUserOpHash(userOp, ENTRY_POINT_ADDRESS, chainId)) throw new Error('Your setup changed. Please review it again.');
      guard();
      const hash = await bundlerClient.sendUserOperation({ ...userOp, entryPointAddress: ENTRY_POINT_ADDRESS });
      if (hash !== userOpHash) throw new Error('The confirmation did not match. Check your organization before trying again.');
      const receipt = await bundlerClient.waitForUserOperationReceipt({ hash, timeout: 120_000 });
      if (!receipt.success) throw new Error('Your organization could not be created.');
      return receipt;
    },
  };
}
