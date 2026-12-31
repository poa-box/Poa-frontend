import { parse } from 'graphql';
import { deriveOrgId } from '@poa-box/core/tx/org';
import { USER_OPERATION_EVENTS } from '@poa-box/core/execute/outcome';
import { decodeReceiptBoundUserOperationOutcome } from '@poa-box/core/execute/recovery';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { getNetworkByChainId } from '@/config/networks';
import { isSupportedOrganization, ORGANIZATION_SUPPORT_FIELDS } from '@/lib/supportedOrganizations';
import { getClient } from '@/util/apolloClient';
import { createChainClients } from '@/services/web3/utils/chainClients';
import {
  ORG_DEPLOYER_SCHEMA, ORG_DEPLOYER_SELECTORS, decodeOrgDeployedLog,
} from '@/features/deployer/utils/orgDeployerBoundary';

const STATUS_QUERY = parse(`
  query CheckOrgLaunch($id: Bytes!) {
    organization(id: $id) { id name transactionHash ${ORGANIZATION_SUPPORT_FIELDS} }
    _meta { hasIndexingErrors }
  }
`);
const OP_EVENT = USER_OPERATION_EVENTS.getEventTopic('UserOperationEvent');
const DEPLOY_EVENT = ORG_DEPLOYER_SELECTORS[ORG_DEPLOYER_SCHEMA.ACCESS_V2].orgDeployed;
const hash = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
const address = value => typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0+$/i.test(value);
const same = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const storageKey = account => `poa:org-launch:v1:${account.toLowerCase()}`;

// A restored record is a hint for read-only verification. Never store a signed
// operation, a draft or an inferred success flag, even if the caller supplies it.
function identifiers(record) {
  const { chainId, hash: submitted, orgId, orgName, kind, deployerAddress, proxyAddress } = record || {};
  if (!getNetworkByChainId(chainId)?.subgraphUrl || !hash(submitted) || !hash(orgId)
      || !address(deployerAddress) || !address(proxyAddress) || !['wallet', 'passkey'].includes(kind)
      || typeof orgName !== 'string' || !orgName.trim() || new TextEncoder().encode(orgName).length > 256
      || !same(deriveOrgId(orgName).orgId, orgId)) return null;
  return { chainId, hash: submitted, orgId: orgId.toLowerCase(), orgName, kind, deployerAddress, proxyAddress };
}

export function saveLaunch(record) {
  try {
    const saved = identifiers(record);
    if (!saved) return false;
    window.sessionStorage.setItem(storageKey(saved.deployerAddress), JSON.stringify(saved));
    return true;
  } catch { return false; }
}

export function loadLaunch(accountAddress) {
  if (!address(accountAddress)) return null;
  try {
    const saved = identifiers(JSON.parse(window.sessionStorage.getItem(storageKey(accountAddress))));
    return same(saved?.deployerAddress, accountAddress) ? saved : null;
  } catch { return null; }
}

export function clearLaunch(record) {
  // An older status request can finish after another launch has been recorded.
  const saved = loadLaunch(record?.deployerAddress);
  if (!saved || saved.chainId !== record.chainId || !same(saved.hash, record.hash)) return;
  try { window.sessionStorage.removeItem(storageKey(saved.deployerAddress)); } catch {}
}

function inspectReceipt(record, receipt) {
  const { transactionHash, logs } = receipt;
  if (!hash(transactionHash)) return null;
  const status = receipt.status === 'success' ? 1 : receipt.status === 'reverted' ? 0 : receipt.status;
  if (record.kind === 'wallet') {
    if (!same(transactionHash, record.hash) || !same(receipt.from, record.deployerAddress)
      || !same(receipt.to, record.proxyAddress)) return null;
    if ([0, 0n, '0x0', '0'].includes(status)) return { failed: true };
    if (![1, 1n, '0x1', '1'].includes(status)) return null;
    return { logs };
  }

  // The outer transaction may include successful launches by other accounts.
  // Bind the inner outcome to this sender and inspect only its execution logs.
  const outcome = decodeReceiptBoundUserOperationOutcome({ ...receipt, status }, {
    entryPoint: ENTRY_POINT_ADDRESS, userOpHash: record.hash, sender: record.deployerAddress,
  });
  if (outcome.status === 'failed') return { failed: true };
  if (outcome.status !== 'succeeded') return null;
  let start = 0;
  for (const [index, log] of logs.entries()) {
    if (!same(log.address, ENTRY_POINT_ADDRESS) || !same(log.topics?.[0], OP_EVENT)) continue;
    if (same(log.topics[1], record.hash)) return { logs: logs.slice(start, index) };
    start = index + 1;
  }
  return null;
}

async function readIndex(record) {
  const { subgraphUrl } = getNetworkByChainId(record.chainId);
  const { data, errors } = await getClient(subgraphUrl).query({
    query: STATUS_QUERY, variables: { id: record.orgId }, fetchPolicy: 'network-only',
  });
  if (errors?.length || data?._meta?.hasIndexingErrors) return null;
  return data?.organization || null;
}

async function recoverReceipt(record, readOrganization) {
  const { publicClient, bundlerClient } = createChainClients(record.chainId);
  if (await publicClient.getChainId() !== record.chainId) return null;
  let txHash = record.hash;
  if (record.kind === 'passkey') {
    txHash = record.txHash;
    if (!hash(txHash)) {
      try {
        const operation = await bundlerClient.getUserOperationReceipt({ hash: record.hash });
        txHash = operation?.receipt?.transactionHash;
      } catch { /* Older operations may no longer be available from the bundler. */ }
    }
    // This is only a candidate. inspectReceipt still requires the exact operation.
    if (!hash(txHash)) txHash = (await readOrganization())?.transactionHash;
  }
  if (!hash(txHash)) return null;
  const receipt = await publicClient.getTransactionReceipt({ hash: txHash });
  return same(receipt?.transactionHash, txHash) ? receipt : null;
}

/** Rechecking never submits, signs or changes the active wallet network. */
export async function checkLaunch(record, receipt = null) {
  const pending = { ...record, status: 'pending', message: 'We’re checking whether your organization was created. Don’t submit again.' };
  try {
    const identity = identifiers(record);
    if (!identity) return pending;
    let indexRequest;
    const readOrganization = () => (indexRequest ||= readIndex(identity));
    const outer = receipt?.receipt ?? receipt ?? await recoverReceipt(record, readOrganization);
    if (!outer) return pending;
    const proof = inspectReceipt(identity, outer);
    if (!proof) return pending;
    const txHash = outer.transactionHash;
    if (proof.failed) {
      return { ...identity, status: 'failed', txHash, message: 'Your organization wasn’t created. Review your setup and try again.' };
    }
    const log = proof.logs?.find(entry => !entry.removed && same(entry.address, identity.proxyAddress)
      && same(entry.topics?.[0], DEPLOY_EVENT) && same(entry.topics?.[1], identity.orgId));
    if (!log) return pending;
    const deployment = decodeOrgDeployedLog({ schema: ORG_DEPLOYER_SCHEMA.ACCESS_V2, log });
    if (!same(deployment.orgId, identity.orgId) || !address(deployment.membershipAuthority)) return pending;
    pending.txHash = txHash;
    pending.message = 'Your organization was created. We’re waiting for your dashboard to be ready.';
    const org = await readOrganization();
    if (!same(org?.id, identity.orgId) || org.name !== identity.orgName
      || !same(org.transactionHash, txHash) || !isSupportedOrganization(org)
      || !same(org.membershipAuthority.id, deployment.membershipAuthority)) return pending;
    return { ...identity, status: 'success', txHash };
  } catch {
    // A dropped response, incomplete evidence or a delayed index isn't a revert.
    return pending;
  }
}
