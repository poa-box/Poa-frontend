import { FETCH_ORG_TASK_COUNT_PAGE } from '@poa-box/core/graph/documents/org';
import { readIndexedPageFacts } from '@poa-box/core/reads/protocol';
import { assertSourceRef, requireCompleteSnapshot } from '@poa-box/core/data/facts';
import { requireRawUint } from '@poa-box/core/amounts';
import { getAllSubgraphUrls } from '@/config/networks';
import { createApolloProtocolQuery, PublicDataUnavailable } from '@/lib/graphql/coreQuery';

// Existing Explore totals deliberately count these four visible work states.
const VISIBLE_STATUSES = new Set(['Open', 'Assigned', 'Submitted', 'Completed']);
const TASK_STATUSES = new Set([...VISIBLE_STATUSES, 'Cancelled']);
const taskCountQuery = createApolloProtocolQuery({ fetchPolicy: 'network-only' });

const FETCH_ORG_TASK_COUNT_SCOPE = `query OrgTaskCountScope($orgId: Bytes!) {
  _meta { deployment hasIndexingErrors block { number hash timestamp } }
  organization(id: $orgId) {
    id
    taskManager { id organization { id } }
  }
}`;

const same = (left, right) => typeof left === 'string' && typeof right === 'string'
  && left.toLowerCase() === right.toLowerCase();

function displayCount(value) {
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : value.toString();
}

/** Complete active/completed totals for one explicit organization and TaskManager.
 * The scope read pins a healthy indexed block before the paginated task stream,
 * so an empty complete stream is evidence for zero rather than missing data. */
export async function readOrganizationTaskCounts({ source, taskManager, query = taskCountQuery, pageSize = 1000, maxPages = 100 }) {
  assertSourceRef(source);
  if (!source.indexed || source.snapshot !== 'latest' || source.account !== undefined
      || source.contract !== undefined || !/^0x[\da-f]{64}$/i.test(source.orgId)
      || !/^0x[\da-f]{40}$/i.test(taskManager) || /^0x0{40}$/i.test(taskManager)) {
    throw new Error('Organization task count binding unavailable.');
  }

  const scopeData = await query(FETCH_ORG_TASK_COUNT_SCOPE, { orgId: source.orgId.toLowerCase() }, source);
  const org = scopeData?.organization;
  if (!same(org?.id, source.orgId) || !same(org?.taskManager?.id, taskManager)
      || !same(org?.taskManager?.organization?.id, source.orgId)) {
    throw new Error('Organization task count binding unavailable.');
  }
  const meta = scopeData?._meta;
  if (meta?.hasIndexingErrors !== false || typeof meta.deployment !== 'string' || !meta.deployment
      || !/^0x[\da-f]{64}$/i.test(meta.block?.hash)) {
    throw new Error('Indexed task count snapshot unavailable.');
  }
  const pinned = {
    ...source,
    contract: taskManager.toLowerCase(),
    snapshot: 'pinned',
    block: {
      number: requireRawUint(meta.block.number),
      hash: meta.block.hash,
      ...(meta.block.timestamp != null ? { timestamp: requireRawUint(meta.block.timestamp) } : {}),
    },
    observedAt: Math.floor(Date.now() / 1000),
  };
  assertSourceRef(pinned);

  const snapshot = await readIndexedPageFacts({
    source: pinned,
    document: FETCH_ORG_TASK_COUNT_PAGE,
    collection: 'tasks',
    variables: { taskManagers: [taskManager.toLowerCase()] },
    initialCursor: '',
    pageSize,
    maxPages,
    query,
    validateRow: (task) => {
      if (!same(task.taskManager, taskManager) || !TASK_STATUSES.has(task.status)
          || task.project?.deleted !== false || !same(task.project?.taskManager?.id, taskManager)
          || !same(task.project?.taskManager?.organization?.id, source.orgId)) {
        throw new Error('Task count scope unavailable.');
      }
    },
  });
  const tasks = requireCompleteSnapshot(snapshot, {
    scope: { chainId: source.chainId, endpoint: source.endpoint, orgId: source.orgId, contract: taskManager },
    indexed: true,
    snapshot: 'pinned',
    block: pinned.block,
  });
  let active = 0n;
  let completed = 0n;
  for (const task of tasks) {
    if (task.status === 'Completed') completed++;
    else if (task.status !== 'Cancelled') active++;
  }
  return { source: snapshot.source, coverage: snapshot.coverage, counts: { active: displayCount(active), completed: displayCount(completed) } };
}

export async function fetchOrgTaskCounts(endpoint, managerIds, fetchImpl = fetch, { chainId, maxPages = 100, directory } = {}) {
  const counts = Object.fromEntries(managerIds.map((id) => [id, { open: 0, total: 0 }]));
  if (!managerIds.length) return counts;
  const source = {
    chainId: chainId ?? getAllSubgraphUrls().find((entry) => entry.url === endpoint)?.chainId,
    endpoint, indexed: true, snapshot: 'latest', method: 'graph',
  };
  const signal = AbortSignal.timeout(8000);
  const query = async (query, variables) => {
    const response = await fetchImpl(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }), signal,
    });
    if (!response.ok) throw new PublicDataUnavailable();
    const result = await response.json();
    if (result?.errors?.length) throw new PublicDataUnavailable();
    return result?.data;
  };
  if (directory) {
    const { readOrganizationTaskCounts } = await import('@poa-box/core/reads/org');
    const snapshot = await readOrganizationTaskCounts({ source, query, directory, maxPages });
    try {
      const data = requireCompleteSnapshot(snapshot);
      for (const entry of data.counts) {
        if (entry.byStatus.state !== 'known') throw new PublicDataUnavailable(snapshot.coverage);
        const manager = directory.data.find((org) => org.id.toLowerCase() === entry.orgId)?.taskManager?.id;
        if (!counts[manager]) continue;
        counts[manager] = { open: Number(entry.byStatus.value.Open || '0'), total: Number([...VISIBLE_STATUSES]
          .reduce((total, status) => total + BigInt(entry.byStatus.value[status] || '0'), 0n)) };
      }
      return counts;
    } catch { throw new PublicDataUnavailable(snapshot.coverage); }
  }
  // Compatibility caller has manager IDs only. The host must pass the directory
  // snapshot to enable canonical organization/module provenance validation.
  const snapshot = await readIndexedPageFacts({
    source, document: FETCH_ORG_TASK_COUNT_PAGE, collection: 'tasks',
    variables: { taskManagers: managerIds }, initialCursor: '', pageSize: 1000, maxPages,
    validateRow: (task) => {
      if (!Object.prototype.hasOwnProperty.call(counts, task.taskManager)
          || typeof task.status !== 'string') throw new Error('Task scope unavailable');
    },
    query,
  });
  try {
    for (const task of requireCompleteSnapshot(snapshot)) {
      if (!VISIBLE_STATUSES.has(task.status)) continue;
      counts[task.taskManager].total += 1;
      if (task.status === 'Open') counts[task.taskManager].open += 1;
    }
    return counts;
  } catch { throw new PublicDataUnavailable(snapshot.coverage); }
}
