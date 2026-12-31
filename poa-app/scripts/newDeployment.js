import { ethers } from 'ethers';
import { buildDeploymentParams, buildDeployFullOrg, buildDeployFullOrgWithZkEmail, deriveOrgId } from '@poa-box/core/tx/org';
import { encodeIntent } from '@poa-box/core/tx/intent';
import { cidV0ToBytes32 } from '@poa-box/core/encoding/cid';
import { nameDeploymentTuple } from '@/lib/deployment/coreDeployment';
import {
  ORG_DEPLOYER_SCHEMA, OrgDeployerBoundaryError, assertDeployedOrgDeployerSchema,
  assertOrgDeploymentCalldataSchema, parseOrgDeploymentReceipt,
} from '@/features/deployer/utils/orgDeployerBoundary';

/** Pure preparation from the canonical named config. Retired name-derived roles
 * and preassembled legacy tuples must be reviewed in the current wizard. */
export function buildDeployCalldata({ config, deployerAddress, username = '',
  infrastructureAddresses = {}, orgDeployerSchema, infoIPFSHash, regSignatureData,
  zkEmailEnabled = false }) {
  if (orgDeployerSchema !== ORG_DEPLOYER_SCHEMA.ACCESS_V2) {
    throw new OrgDeployerBoundaryError('Legacy organization deployment is retired.');
  }
  if (!config) throw new OrgDeployerBoundaryError('A reviewed native deployment config is required. Reset the draft in the organization wizard.');
  const { orgDeployerAddress, registryAddress } = infrastructureAddresses;
  if (!ethers.utils.isAddress(orgDeployerAddress || '') || orgDeployerAddress === ethers.constants.AddressZero
    || !ethers.utils.isAddress(registryAddress || '') || registryAddress === ethers.constants.AddressZero
    || !ethers.utils.isAddress(deployerAddress || '') || deployerAddress === ethers.constants.AddressZero) {
    throw new OrgDeployerBoundaryError('Valid deployment, registry and founder addresses are required.');
  }
  const orgId = deriveOrgId(config.orgName).orgId;
  const deployParams = buildDeploymentParams(config, {
    orgId, registryAddr: registryAddress, deployerAddress, deployerUsername: username,
    metadataHash: infoIPFSHash ? cidV0ToBytes32(infoIPFSHash) : ethers.constants.HashZero,
    regDeadline: regSignatureData?.regDeadline ?? 0, regNonce: regSignatureData?.regNonce ?? 0,
    regSignature: regSignatureData?.regSignature ?? '0x',
  });
  const args = { orgDeployerAddress, deployParams };
  const intent = zkEmailEnabled ? buildDeployFullOrgWithZkEmail({ ...args,
    zkConfig: { enabled: true, initialRoot: ethers.constants.HashZero, initialCid: ethers.constants.HashZero },
  }) : buildDeployFullOrg(args);
  return { calldata: encodeIntent(intent).data, orgDeployerAddress, orgId,
    params: nameDeploymentTuple(deployParams), schema: orgDeployerSchema };
}

/**
 * Send a pre-built deploy calldata blob with an ethers signer.
 *
 * This is the EOA counterpart to the passkey UserOp path: both now broadcast the
 * EXACT bytes that were simulated and shown in the preview modal. Previously the
 * wallet path re-derived its own DeploymentParams inside `main()`, which meant the
 * transaction that got signed could differ from the one that was simulated — most
 * visibly, `main()` always called `deployFullOrg`, so wallet deployers silently got
 * no ZkEmailInvites module no matter what the "Email Invites" toggle said.
 *
 * @param {Object} args
 * @param {Object} args.wallet - ethers signer
 * @param {string} args.to - OrgDeployer proxy address
 * @param {string} args.calldata - ABI-encoded deployFullOrg / deployFullOrgWithZkEmail call
 * @param {ethers.BigNumber|null} [args.valueWei] - msg.value for paymaster funding
 * @param {string} args.orgDeployerSchema - Schema selected from VERSION(); required
 * @param {number} args.expectedChainId - Chain the user selected; required
 * @param {string} [args.expectedAccount] - Founder who confirmed the preview
 * @param {Function} [args.beforeSend] - Check that the preview scope is still current
 * @param {Function} [args.onSubmitted] - Capture the hash before waiting for a receipt
 * @returns {Promise<{ receipt: Object, deployment: Object|null }>}
 */
export async function deployWithCalldata({
  wallet,
  to,
  calldata,
  valueWei = null,
  orgDeployerSchema,
  expectedChainId,
  expectedAccount,
  beforeSend,
  onSubmitted,
}) {
  assertOrgDeploymentCalldataSchema({ schema: orgDeployerSchema, calldata });
  if (!Number.isInteger(Number(expectedChainId)) || Number(expectedChainId) <= 0) {
    throw new OrgDeployerBoundaryError(
      'A valid expected chain ID is required before sending deployment calldata.'
    );
  }
  const actualChainId = await wallet?.getChainId?.();
  if (Number(actualChainId) !== Number(expectedChainId)) {
    throw new OrgDeployerBoundaryError(
      `Wallet is connected to chain ${actualChainId ?? 'unknown'}, but this deployment targets chain ${expectedChainId}. Refusing to send.`
    );
  }
  await assertDeployedOrgDeployerSchema({
    provider: wallet?.provider,
    address: to,
    schema: orgDeployerSchema,
  });

  const value = valueWei || ethers.BigNumber.from(0);

  // The account balance or contract state can change while the preview is open.
  // A failed estimate is not permission to send with a guessed gas limit.
  const request = { to, data: calldata, value };
  let estimate;
  let blockLimit;
  try {
    const [cost, block] = await Promise.all([wallet.estimateGas(request), wallet.provider.getBlock('latest')]);
    estimate = ethers.BigNumber.from(cost);
    blockLimit = ethers.BigNumber.from(block.gasLimit);
    if (estimate.lte(0) || blockLimit.lte(0)) throw new Error('Invalid estimate.');
  } catch {
    throw new OrgDeployerBoundaryError('We couldn’t estimate the cost. Check your wallet balance and try again. Nothing was sent.');
  }
  if (estimate.gt(blockLimit)) {
    throw new OrgDeployerBoundaryError('This setup is too large for the selected network. Try adding fewer projects or tasks at launch.');
  }
  const buffered = estimate.mul(120).div(100);
  const gasLimit = buffered.gt(blockLimit) ? blockLimit : buffered;
  if ((expectedAccount && (await wallet.getAddress()).toLowerCase() !== expectedAccount.toLowerCase())
    || Number(await wallet.getChainId()) !== Number(expectedChainId)) {
    throw new OrgDeployerBoundaryError('Your account or network changed. Review your setup again. Nothing was sent.');
  }
  await beforeSend?.();

  const tx = await wallet.sendTransaction({ ...request, gasLimit });
  onSubmitted?.(tx.hash);
  let timer;
  let receipt;
  try {
    receipt = await Promise.race([
      tx.wait(),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Confirmation is taking longer than usual. Check the status before trying again.')), 120_000);
      }),
    ]);
  } catch (error) {
    // ethers rejects wait() on a mined revert and on a user-requested speed-up.
    // Only follow a replacement ethers classified as the identical call.
    if (error?.code === 'TRANSACTION_REPLACED' && error.reason === 'repriced'
        && !error.cancelled && error.receipt?.transactionHash) {
      receipt = error.receipt;
      onSubmitted?.(receipt.transactionHash);
    } else if (error?.receipt?.transactionHash === tx.hash && error.receipt.status === 0) {
      receipt = error.receipt;
    } else {
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }
  const deployment = parseOrgDeploymentReceipt(receipt, orgDeployerSchema);
  return { receipt, deployment };
}
