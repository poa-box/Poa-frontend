import { formatEther } from 'viem';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { encodePasskeyDeploymentCall } from '@/lib/deployment/passkeyCalls';
import { submitUserOperation, unknownSubmissionError } from '@/services/web3/core/userOperationSubmission';
import { buildSponsoredOrgDeploymentOp, buildUserOp, getUserOpHash } from '@/services/web3/passkey/userOpBuilder';
import { signUserOpWithPasskey } from '@/services/web3/passkey/passkeySign';
import { requiredPrefund } from '@/services/web3/passkey/sponsorshipBudget';
import {
  registrationNetwork, ORG_DEPLOYER, getOrgDeploymentTerms, checkOrgDeploymentCoverage, recheckSignedDeployment,
} from '@/services/web3/passkey/automaticSponsorship';

const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

async function selfPaidOperation(base, { network, calldata, schema, orgDeployerAddress, expectedAuthority, funding, registration }) {
  const { readLaunchFunds, assertLaunchFunds, estimateAccountLaunch } = await import('@/services/web3/domain/orgLaunchEstimate');
  const gasOverrides = { requireEstimate: true };
  let checkedEstimate;
  if (network.chainId === registrationNetwork.chainId && base.initCode === '0x' && !registration.register) {
    // A large launch sometimes fails in the estimation service with an empty
    // execution result. Never treat it as success or reuse a placeholder fee.
    gasOverrides.estimateSelfFunded = async (userOp, error) => {
      const reason = error.cause || error;
      const emptyResult = [reason.details, reason.message, reason.cause?.message]
        .some(text => /UserOperation reverted during simulation with reason: 0x(?:\s|$)/i.test(text));
      if (!emptyResult || !expectedAuthority) throw error;
      checkedEstimate = await estimateAccountLaunch({
        userOp, publicClient: base.publicClient, network, calldata, schema,
        proxyAddress: orgDeployerAddress, expectedAuthority,
      });
      return checkedEstimate;
    };
  }
  const userOp = await buildUserOp({ ...base, gasOverrides });
  // The builder increases the bundler's estimate to allow for the actual
  // signature. Only our independent simulation has already checked this cost.
  if (userOp !== checkedEstimate) {
    const funds = await readLaunchFunds(base.publicClient, base.sender);
    assertLaunchFunds(funds, funding, userOp, network);
  }
  return userOp;
}

/**
 * Prepare a single payment choice before showing the deployment preview. Keep the
 * exact operation private to this closure. The preview must explicitly confirm
 * that choice and no failed or stale confirmation may retry with another payer.
 * Account readiness and registry checks run once in launchOrganization.
 */
export async function preparePasskeyOrgDeployment(params) {
  const {
    network: { chainId }, passkey, account, factoryAddress, registryAddress, orgDeployerAddress, paymasterHubProxy,
    registration: { register, username }, calldata, funding, guard, clients: { publicClient, bundlerClient, initCode },
  } = params;
  const { accountAddress: sender, rawCredentialId } = passkey;
  if (!same(sender, account) || !initCode) throw new Error('Please check your account and try again.');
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
  const callData = encodePasskeyDeploymentCall({
    accountAddress: sender, registryAddress, username, register, to: orgDeployerAddress,
    data: calldata, value: funding.toString(),
  });
  const base = { sender, initCode, callData, publicClient, bundlerClient };
  const eligible = gnosis && initCode === '0x' && !register
    && username && funding === 0n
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
      const { verifyLaunchExecution } = await import('@/services/web3/domain/orgLaunchEstimate');
      verifyLaunchExecution({ data, schema: params.schema, calldata, expectedAuthority: params.expectedAuthority });
      userOp = candidate;
    } catch (error) {
      if (error.code === 'LAUNCH_PREVIEW_CHANGED') throw error;
      // An ineligible action may be offered for explicit payment in the preview.
      guard();
    }
  }
  guard();
  if (!userOp) {
    try {
      userOp = await selfPaidOperation(base, params);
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
    async submit(confirmedPayer, { onSending, onSubmitted } = {}) {
      if (started || confirmedPayer !== payer) throw new Error('Please review your payment choice again.');
      started = true;
      await assertChain();
      if (payer === 'sponsored') await checkOrgDeploymentCoverage(context);
      userOp.signature = await signUserOpWithPasskey(userOpHash, rawCredentialId);
      await assertChain();
      if (payer === 'sponsored') await recheckSignedDeployment(context);
      if (userOpHash !== getUserOpHash(userOp, ENTRY_POINT_ADDRESS, chainId)) throw new Error('Your setup changed. Please review it again.');
      let clearPending;
      try {
        await submitUserOperation({
          bundlerClient, userOp, entryPoint: ENTRY_POINT_ADDRESS, computedHash: userOpHash, chainId,
          beforeSend: () => {
            guard();
            // A reload while the request is in flight must not lose its identity.
            clearPending = onSending?.(userOpHash);
          },
        });
      } catch (error) {
        if (unknownSubmissionError(error)) onSubmitted?.(userOpHash);
        else clearPending?.();
        throw error;
      }
      onSubmitted?.(userOpHash);
      return bundlerClient.waitForUserOperationReceipt({ hash: userOpHash, timeout: 120_000 });
    },
  };
}
