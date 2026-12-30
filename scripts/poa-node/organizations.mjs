import CHAIN_ENDPOINTS from './chains.mjs'
export { CHAIN_ENDPOINTS }

const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const ORG_ID = /^0x[0-9a-f]{64}$/i;
const FIELDS = 'id name membershipAuthority { id isRouterBound cutoverAt }';
const PAGE_SIZE = 250;
const DIRECTORY = `query CommunityDirectory($after: Bytes!) {
  _meta { hasIndexingErrors }
  organizations(first: ${PAGE_SIZE}, orderBy: id, orderDirection: asc, where: { id_gt: $after }) {
    ${FIELDS}
  }
}`;
const ORG = `query FollowedOrganization($id: ID!) {
  _meta { hasIndexingErrors }
  organization(id: $id) { ${FIELDS} }
}`;

export async function graph(endpoint, query, variables = {}, fetchImpl = globalThis.fetch) {
  if (!Object.values(CHAIN_ENDPOINTS).includes(endpoint)) throw new Error('Unknown Poa subgraph');
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    // As with an oversized response, a batched query that is too large
    // for the server can be split. Never fan out rate limits or outages.
    if (response.status === 413) throw new RangeError('Poa subgraph request too large (HTTP 413)');
    throw new Error(`Poa subgraph unavailable (HTTP ${response.status})`);
  }
  // A byte limit alone does not bound the memory of a list of tiny views.
  let bytes = Buffer.alloc(0);
  let size = 0;
  for await (const chunk of response.body) {
    const end = size + chunk.byteLength;
    if (end > MAX_RESPONSE_BYTES) throw new RangeError('Poa subgraph response too large');
    if (end > bytes.length) {
      const next = Buffer.alloc(Math.min(MAX_RESPONSE_BYTES, Math.max(4096, end, bytes.length * 2)));
      bytes.copy(next, 0, 0, size);
      bytes = next;
    }
    bytes.set(chunk, size);
    size = end;
  }
  const { data, errors } = JSON.parse(bytes.toString('utf8', 0, size));
  const failed = errors !== undefined && (!Array.isArray(errors) || errors.length > 0);
  if (failed || !data || data._meta?.hasIndexingErrors) {
    throw new Error('Poa subgraph returned errors or incomplete data');
  }
  return data;
}

// Mirrors isSupportedOrganization in poa-app/src/lib/supportedOrganizations.js.
// Aliases are only name lookups. Every organization must have indexed authority.
export function isSupportedOrganization(row) {
  const authority = row?.membershipAuthority;
  return typeof authority?.id === 'string'
    && /^0x[0-9a-f]{40}$/i.test(authority.id)
    && !/^0x0{40}$/i.test(authority.id)
    && authority.isRouterBound === true
    && ['string', 'number', 'bigint'].includes(typeof authority.cutoverAt)
    && /^\d+$/.test(String(authority.cutoverAt))
    && BigInt(authority.cutoverAt) > 0n;
}

const aliases = new Map([
  ['kubi', 'kansas blockchain'],
  ['dcp', 'decentral park'],
  ['argus 2', 'argus ii'],
  ['argus2', 'argus ii'],
  ['argusii', 'argus ii'],
]);

function normalize(name) {
  if (typeof name !== 'string' || /[\p{Cc}\p{Bidi_Control}]/u.test(name)) return '';
  return name.trim().normalize('NFC').toLowerCase().replace(/[\s-]+/gu, ' ');
}

function identity(row, chainId) {
  if (!normalize(row.name).trim()) throw new Error('Missing organization name');
  return { id: row.id.toLowerCase(), name: row.name, chainId, endpoint: CHAIN_ENDPOINTS[chainId] };
}

function validId(value) {
  return typeof value === 'string' && ORG_ID.test(value) && !/^0x0+$/i.test(value);
}

// Recheck the saved identity, even after a rename. Never re-resolve an old name.
export async function checkOrg(org, { fetchImpl = globalThis.fetch } = {}) {
  const { id, chainId } = org ?? {};
  if (!Number.isSafeInteger(chainId) || !Object.hasOwn(CHAIN_ENDPOINTS, chainId) || !validId(id)) {
    throw new Error('Invalid organization identifier or unsupported chain');
  }
  const data = await graph(CHAIN_ENDPOINTS[chainId], ORG, { id: id.toLowerCase() }, fetchImpl);
  const row = data.organization;
  if (!validId(row?.id) || row.id.toLowerCase() !== id.toLowerCase() || !isSupportedOrganization(row)) {
    throw new Error(`Cannot verify organization ${chainId}:${id}`);
  }
  return identity(row, chainId);
}

async function findByName(chainId, name, fetchImpl) {
  const matches = [];
  let after = '0x';
  for (;;) {
    const { organizations } = await graph(CHAIN_ENDPOINTS[chainId], DIRECTORY, { after }, fetchImpl);
    if (!Array.isArray(organizations)) throw new Error('Missing organization directory');
    for (const row of organizations) {
      if (!validId(row?.id) || row.id.toLowerCase() <= after) throw new Error('Invalid organization cursor');
      after = row.id.toLowerCase();
      if (isSupportedOrganization(row) && normalize(row.name) === name) matches.push(identity(row, chainId));
    }
    if (organizations.length < PAGE_SIZE) return matches;
  }
}

export async function resolveOrg(name, { fetchImpl = globalThis.fetch } = {}) {
  const input = normalize(name);
  if (!input.trim()) throw new Error('Supply an organization name or chainId:organizationId');
  const explicit = /^(\d+):(0x[0-9a-f]{64})$/.exec(input);
  if (explicit) return checkOrg({ chainId: Number(explicit[1]), id: explicit[2] }, { fetchImpl });

  // A failed chain could conceal another match. Only resolve after both succeed.
  const target = aliases.get(input) ?? input;
  const matches = (await Promise.all(Object.keys(CHAIN_ENDPOINTS).map(
    chainId => findByName(Number(chainId), target, fetchImpl),
  ))).flat();
  if (matches.length === 0) throw new Error('No supported Poa organization matched that name');
  if (matches.length > 1) {
    const choices = matches.map(org => `${org.chainId}:${org.id}`);
    throw new Error(`Ambiguous organization. Follow by chain and ID instead: ${choices.join(', ')}`);
  }
  return matches[0];
}
