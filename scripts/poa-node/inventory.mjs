import { asCid } from './cid.mjs';
import { CHAIN_ENDPOINTS, graph, isSupportedOrganization } from './organizations.mjs';

// PublicOrg captures a single indexed block. PublicFiles uses its hash for up to
// 100 rounds of 250 rows per collection. Abort on overflow or more than 10,000
// unique roots per organization. graph() limits each response to 4 MiB and 15s.
const PAGE_SIZE = 250;
const MAX_PAGES = 100;
const MAX_ROOTS = 10_000;
const HASH = /^0x[0-9a-f]{64}$/i;
// Bound same-chain batches. Only local, constant aliases enter query text.
const prefixes = ['a', 'b', 'c', 'd'];
function snapshotQuery(scopes) {
  const args = scopes.map(({ prefix }) => `$${prefix}id: ID!`);
  const fields = scopes.map(({ prefix }) => `
    ${prefix ? prefix + ': ' : ''}organization(id: $${prefix}id) {
      id membershipAuthority { id isRouterBound cutoverAt }
      metadataHash metadata { id logo } foldersRoot
      taskManager { id } educationHub { id } hybridVoting { id } directDemocracyVoting { id }
    }`);
  return `query PublicOrg(${args.join(', ')}) {
    _meta { hasIndexingErrors block { number hash } }
    ${fields.join('\n')}
  }`;
}

// Only the explicit public metadata roots. In particular, Task.metadata can point
// at a later submission. Task.metadataHash is the original board description.
const collections = [
  { name: 'projects', scope: 'taskManager', filter: 'deleted: false', fields: 'deleted metadataHash', source: 'project' },
  { name: 'tasks', scope: 'taskManager', filter: 'project_: { deleted: false }',
    fields: 'project { deleted taskManager { id } } metadataHash', source: 'task' },
  { name: 'proposals', scope: 'hybridVoting', fields: 'descriptionHash', source: 'proposal' },
  { name: 'ddvproposals', scope: 'directDemocracyVoting', fields: 'descriptionHash', source: 'poll' },
  { name: 'educationModules', scope: 'educationHub', filter: 'status: Active', fields: 'status contentHash', source: 'module' },
  { name: 'roles', scope: 'organization', fields: 'metadataCID image hat { metadataCID }', source: 'role' },
  { name: 'subjects', scope: 'organization', fields: 'metadataCID imageURI authority { id }', source: 'subject' },
];

// Batch the active lists. Only constants above enter query text, all values are
// variables. The Graph exposes tasks.taskManager as Bytes, other owners as edges.
function pageQuery(lists) {
  const args = ['$block: Block_height!', '$first: Int!'];
  const fields = ['_meta(block: $block) { hasIndexingErrors block { number hash } }'];
  for (const { name, alias, scope, filter = '', fields: projection } of lists) {
    const scalar = name === 'tasks';
    args.push(`$${alias}Owner: ${scalar ? 'Bytes' : 'String'}!`, `$${alias}After: String!`);
    fields.push(`${alias === name ? '' : alias + ': '}${name}(block: $block, first: $first, orderBy: id, orderDirection: asc,
      where: { ${scope}: $${alias}Owner id_gt: $${alias}After ${filter} }) {
        id ${scope}${scalar ? '' : ' { id }'} ${projection}
      }`);
  }
  return `query PublicFiles(${args.join(', ')}) { ${fields.join('\n')} }`;
}

function blockOf(data) {
  const block = data?._meta?.block;
  if (data?._meta?.hasIndexingErrors !== false || !Number.isSafeInteger(block?.number)
    || block.number <= 0 || typeof block.hash !== 'string' || !HASH.test(block.hash)) {
    throw new Error('Incomplete subgraph snapshot');
  }
  return block;
}

function digest(value) {
  if (value === null || value === '0x') return null;
  if (typeof value !== 'string' || !HASH.test(value)) throw new Error('Invalid public metadata digest');
  return asCid(value);
}

function image(value) {
  // These are URI fields, never interpret arbitrary hex strings as a reference.
  return typeof value === 'string' && !value.trim().startsWith('0x') ? asCid(value) : null;
}

function collect(row, list, org, add) {
  const { source, scope, owner } = list;
  const actual = source === 'task' ? row[scope] : row[scope]?.id;
  if (actual !== owner
    || (source === 'task' && (row.project?.deleted !== false || row.project?.taskManager?.id !== owner))
    || (source === 'project' && row.deleted !== false)
    || (source === 'module' && row.status !== 'Active')
    || (source === 'subject' && row.authority?.id !== org.membershipAuthority.id)) {
    throw new Error(`Out-of-scope ${source} in Poa subgraph`);
  }
  switch (source) {
    case 'project':
    case 'task': add(digest(row.metadataHash), source); break;
    case 'proposal':
    case 'poll': add(digest(row.descriptionHash), source); break;
    case 'module': add(digest(row.contentHash), source); break;
    case 'role':
      add(digest(row.metadataCID), source);
      if (row.hat) add(digest(row.hat.metadataCID), 'hat');
      add(image(row.image), 'role-image');
      break;
    case 'subject':
      add(digest(row.metadataCID), source);
      add(image(row.imageURI), 'subject-image');
      break;
  }
}

function begin(org, { id, prefix }) {
  if (org?.id !== id || !isSupportedOrganization(org)) throw new Error('Unverified organization');

  const roots = new Map();
  const add = (cid, source) => {
    if (!cid || roots.has(cid)) return;
    if (roots.size >= MAX_ROOTS) throw new Error('Poa inventory exceeds the root budget');
    // Keep just the validated ASCII identifier. A substring can retain a
    // whole page of padded image data, and generated CIDs can be ropes.
    cid = Buffer.from(cid, 'ascii').toString('ascii');
    roots.set(cid, { cid, source });
  };
  const metadata = digest(org.metadataHash);
  add(metadata, 'organization');
  if (org.metadata !== null) {
    if (!metadata || org.metadata?.id !== `${id}-${metadata}`) throw new Error('Mismatched organization metadata');
    add(image(org.metadata.logo), 'logo');
  }
  // FolderTreeEditor publishes one JSON document with the public project tree.
  // No links from the retrieved document are followed.
  add(digest(org.foldersRoot), 'folders');

  // An organization can legitimately omit a module, e.g. Argus II has no
  // education hub. Never fall back to an unscoped entity query.
  const lists = [];
  for (const [index, collection] of collections.entries()) {
    const contract = collection.scope === 'organization' ? org : org[collection.scope];
    if (contract === null) continue;
    if (contract !== org && (typeof contract?.id !== 'string' || !/^0x[0-9a-f]{40}$/i.test(contract.id) || !BigInt(contract.id))) {
      throw new Error(`Invalid ${collection.scope} address`);
    }
    const alias = prefix ? prefix + index : collection.name;
    lists.push({ ...collection, alias, owner: contract.id, after: '' });
  }
  return { roots, lists, org, add };
}

function consume(state, data) {
  const { org, add } = state;
  for (const list of state.lists) {
    const rows = data[list.alias];
    if (!Array.isArray(rows) || rows.length > PAGE_SIZE) throw new Error(`Incomplete ${list.name} page`);
    for (const row of rows) {
      if (typeof row?.id !== 'string' || row.id.length > 256 || row.id <= list.after) {
        throw new Error(`Invalid ${list.name} cursor`);
      }
      collect(row, list, org, add);
      list.after = row.id;
    }
  }
  state.lists = state.lists.filter(({ alias }) => data[alias].length === PAGE_SIZE);
}

// Keep errors local to one organization. A failed shared request or a wrong
// snapshot block invalidates every participant in that request.
async function batch(scopes, { fetchImpl = globalThis.fetch, signal }) {
  const { endpoint } = scopes[0];
  const request = signal ? (url, options) => {
    signal.throwIfAborted();
    return fetchImpl(url, { ...options, signal: AbortSignal.any([signal, options.signal]) });
  } : fetchImpl;
  const ids = Object.fromEntries(scopes.map(({ prefix, id }) => [prefix + 'id', id]));
  const snapshot = await graph(endpoint, snapshotQuery(scopes), ids, request);
  const block = blockOf(snapshot);
  const states = scopes.map(scope => {
    try { return begin(snapshot[scope.prefix || 'organization'], scope); }
    catch (error) { return { error }; }
  });
  async function readPage(active) {
    const lists = active.flatMap(state => state.lists);
    const variables = { block: { hash: block.hash }, first: PAGE_SIZE };
    for (const { alias, owner, after } of lists) {
      variables[alias + 'Owner'] = owner;
      variables[alias + 'After'] = after;
    }
    const data = await graph(endpoint, pageQuery(lists), variables, request);
    const observed = blockOf(data);
    if (observed.number !== block.number || observed.hash !== block.hash) throw new Error('Poa snapshot changed during discovery');
    for (const state of active) {
      try { consume(state, data); }
      catch (error) {
        state.error = error;
        state.lists = [];
      }
    }
  }

  let split = false;
  for (let page = 0; ; page++) {
    const active = states.filter(state => state.lists?.length);
    if (!active.length) break;
    if (page >= MAX_PAGES) {
      for (const state of active) state.error = new Error('Poa inventory exceeds the page budget');
      break;
    }
    // An oversized shared page can still fit per organization. Keep the same
    // block, cursors, sequential I/O and hard response limit when splitting.
    if (!split) {
      try {
        await readPage(active);
        continue;
      } catch (error) {
        signal?.throwIfAborted();
        if (!(error instanceof RangeError) || active.length === 1) {
          for (const state of active) state.error = error;
          break;
        }
        split = true;
      }
    }
    for (const state of active) {
      try { await readPage([state]); }
      catch (error) {
        signal?.throwIfAborted();
        state.error = error;
        state.lists = [];
      }
    }
  }
  return states.map(({ error, roots }) => error ? { error } : { files: [...roots.values()] });
}

function validScope({ id, chainId, endpoint }) {
  return Number.isSafeInteger(chainId) && endpoint && endpoint === CHAIN_ENDPOINTS[chainId]
    && typeof id === 'string' && HASH.test(id) && BigInt(id) !== 0n;
}

export async function discover(scope, options = {}) {
  if (!validScope(scope)) throw new Error('Invalid organization scope');
  const [result] = await batch([{ ...scope, prefix: '' }], options);
  if (result.error) throw result.error;
  return result.files;
}

async function discoverGroup(group, inventory, options) {
  const { signal } = options;
  let results;
  if (group.length > 1) {
    try {
      results = await batch(group.map((scope, j) => ({ ...scope, prefix: prefixes[j] })), options);
    } catch (error) {
      signal?.throwIfAborted();
      // Split an oversized initial snapshot, but never fan out on an outage.
      if (!(error instanceof RangeError)) results = group.map(() => ({ error }));
    }
  }
  if (!results) {
    results = [];
    for (const scope of group) {
      signal?.throwIfAborted();
      try { results.push({ files: await inventory(scope, options) }); }
      catch (error) { results.push({ error }); }
    }
  }
  return group.map(({ name, chainId, id }, j) => ({ org: { name, chainId, id }, ...results[j] }));
}

// Preserve follow order and never trust endpoints or inventory from config.
// Only standard nodes overlap adjacent groups on two independent chains.
// Holding at most one group per chain bounds outstanding pages and memory.
export async function* discoverFollows(follows, { inventory = discover, signal, fetchImpl, parallelChains = false } = {}) {
  const groups = [];
  for (const { name, chainId, id } of follows) {
    const scope = { name, chainId, id, endpoint: CHAIN_ENDPOINTS[chainId] };
    const prior = groups.at(-1);
    if (inventory === discover && prior && prior.length < prefixes.length && prior[0].chainId === chainId
      && validScope(prior[0]) && validScope(scope)) {
      prior.push(scope);
    } else {
      groups.push([scope]);
    }
  }

  for (let i = 0; i < groups.length;) {
    signal?.throwIfAborted();
    const [first] = groups[i];
    const pair = [groups[i++]];
    const next = groups[i]?.[0];
    if (parallelChains && inventory === discover && next && first.chainId !== next.chainId
      && validScope(first) && validScope(next)) {
      pair.push(groups[i++]);
    }
    const results = await Promise.all(pair.map(group => discoverGroup(group, inventory, { signal, fetchImpl })));
    for (const group of results) {
      for (const result of group) {
        signal?.throwIfAborted();
        yield result;
      }
    }
  }
}
