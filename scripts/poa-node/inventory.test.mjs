import assert from 'node:assert/strict';
import test from 'node:test';
import { asCid } from './cid.mjs';
import { discover, discoverFollows } from './inventory.mjs';
import { CHAIN_ENDPOINTS } from './organizations.mjs';
import { sync } from './sync.mjs';

const digest = n => '0x' + n.toString(16).padStart(64, '0');
const cid = n => asCid(digest(n));
const contract = n => ({ id: '0x' + n.toString(16).padStart(40, '0') });
const org = { id: digest(1000), chainId: 100, endpoint: CHAIN_ENDPOINTS[100], name: 'Community' };
const _meta = { hasIndexingErrors: false, block: { number: 34, hash: digest(123) } };
const image = 'bafkreiflezpk3kjz6zsv23pbvowtatnd5hmqfkdro33x5mh2azlhne3ah4';

function snapshot() {
  return {
    _meta, organization: {
      id: org.id, membershipAuthority: { ...contract(1), isRouterBound: true, cutoverAt: '200' },
      taskManager: contract(2), hybridVoting: contract(3), directDemocracyVoting: contract(4), educationHub: contract(5),
      metadataHash: digest(1), metadata: { id: org.id + '-' + cid(1), logo: 'ipfs://' + cid(2) },
      foldersRoot: digest(3),
    },
  };
}

function task(n) {
  return {
    id: String(n).padStart(4, '0'), taskManager: contract(2).id, project: { deleted: false, taskManager: contract(2) },
    metadataHash: digest(n), submissionHash: digest(55), metadata: { id: cid(56) },
  };
}

function files() {
  return {
    _meta,
    projects: [{ id: 'p', taskManager: contract(2), deleted: false, metadataHash: digest(4) }],
    tasks: [task(5)],
    proposals: [{ id: 'q', hybridVoting: contract(3), descriptionHash: digest(6) }],
    ddvproposals: [{ id: 'd', directDemocracyVoting: contract(4), descriptionHash: digest(7) }],
    educationModules: [{ id: 'm', educationHub: contract(5), status: 'Active', contentHash: digest(8) }],
    roles: [{ id: 'r', organization: org, metadataCID: digest(9), image: 'ipfs://' + image, hat: { metadataCID: digest(10) } }],
    subjects: [{ id: 's', organization: org, metadataCID: digest(11), imageURI: 'ipfs://' + image, authority: contract(1) }],
  };
}

function mock(...pages) {
  const calls = [];
  async function fetchImpl(url, opts) {
    assert.equal(url, org.endpoint);
    const call = JSON.parse(opts.body);
    calls.push(call);
    assert.doesNotMatch(call.query, /submission|rejection|application|learner|message|profile|proof|account|users|assignee/i);
    assert.ok(pages.length, 'Unexpected page');
    return Response.json({ data: pages.shift() });
  }
  return { fetchImpl, calls };
}

test('discovers only explicit public fields and deduplicates role images and repeated metadata', async () => {
  const data = files();
  data.tasks.push(task(6), task(12));
  data.tasks[1].metadataHash = digest(5);
  data.tasks[2].metadataHash = digest(0);
  const source = mock(snapshot(), data);
  const results = await discover(org, source);
  const fields = ['organization', 'logo', 'folders', 'project', 'task', 'proposal', 'poll', 'module', 'role', 'hat', 'subject'];
  for (const [i, field] of fields.entries()) {
    assert.deepEqual(results.find(x => x.cid === cid(i + 1)), { cid: cid(i + 1), source: field });
  }
  assert.deepEqual(results.find(x => x.cid === image), { cid: image, source: 'role-image' });
  assert.equal(results.length, 12);
  assert.deepEqual(source.calls[0].variables, { id: org.id });
  const { query, variables } = source.calls[1];
  assert.equal(variables.tasksOwner, contract(2).id);
  assert.equal(variables.rolesOwner, org.id);
  assert.match(query, /project_: \{ deleted: false \}/);
  assert.match(query, /status: Active/);
  assert.deepEqual(variables.block, { hash: _meta.block.hash });
});

test('omits unavailable modules, zero digests, arbitrary links, nested paths, and free text', async () => {
  const root = snapshot();
  root.organization.educationHub = null;
  root.organization.taskManager = null;
  root.organization.metadata.logo = 'https://host.invalid/ipfs/' + cid(13);
  root.organization.foldersRoot = null;
  const data = files();
  delete data.projects;
  delete data.tasks;
  delete data.educationModules;
  data.proposals[0].descriptionHash = digest(0);
  data.ddvproposals[0].descriptionHash = '0x';
  data.roles[0] = { id: 'r', organization: org, metadataCID: null, image: 'ipfs://' + cid(2) + '/path', hat: null };
  data.subjects[0].metadataCID = digest(0);
  data.subjects[0].imageURI = 'Image at ' + cid(9);
  const source = mock(root, data);
  assert.deepEqual(await discover(org, source), [{ cid: cid(1), source: 'organization' }]);
  assert.doesNotMatch(source.calls[1].query, /educationModules|projects|tasks/);
});

test('advances independent ID cursors at one block and only requests unfinished collections', async () => {
  const first = files();
  first.tasks = Array.from({ length: 250 }, (_, i) => task(1000 + i));
  const source = mock(snapshot(), first, { _meta, tasks: [task(1250)] });
  const results = await discover(org, source);
  assert.equal(results.filter(x => x.source === 'task').length, 251);
  assert.equal(source.calls.length, 3);
  assert.equal(source.calls[2].variables.tasksAfter, '1249');
  assert.doesNotMatch(source.calls[2].query, /proposals|subjects|roles|educationModules|projects/);
  assert.deepEqual(source.calls[2].variables.block, { hash: _meta.block.hash });
});

test('rejects a mismatched identity or unsupported authority before requesting any files', async () => {
  for (const patch of [
    { id: digest(30) }, { membershipAuthority: null }, { metadata: { id: cid(1), logo: cid(2) } },
    { taskManager: contract(0) }, { educationHub: undefined }, { foldersRoot: image },
  ]) {
    const root = snapshot();
    Object.assign(root.organization, patch);
    const source = mock(root);
    await assert.rejects(discover(org, source), /organization|address|digest/);
    assert.equal(source.calls.length, 1);
  }
  await assert.rejects(discover({ ...org, chainId: 42161 }, mock()), /scope/);
});

test('rejects incomplete or cross-organization results instead of returning partial roots', async () => {
  for (const corrupt of [
    data => { data._meta = { ..._meta, block: { ..._meta.block, hash: digest(100) } }; },
    data => { data.tasks[0].project.taskManager = contract(3); },
    data => { data.projects[0].deleted = true; },
    data => { data.educationModules[0].status = 'Removed'; },
    data => { data.subjects[0].authority = contract(3); },
    data => { data.roles[0].organization = { id: digest(2000) }; },
    data => { data.proposals[0].descriptionHash = 'bad'; },
    data => { data.tasks.push(task(5)); },
    data => { delete data.ddvproposals; },
  ]) {
    const data = files();
    corrupt(data);
    await assert.rejects(discover(org, mock(snapshot(), data)), /snapshot|scope|digest|cursor|page/);
  }
});

test('respects caller cancellation before fetching the next page', async () => {
  const controller = new AbortController();
  let calls = 0;
  const fetchImpl = async (url, options) => {
    calls++;
    controller.abort();
    assert.equal(options.signal.aborted, true);
    return Response.json({ data: snapshot() });
  };
  await assert.rejects(discover(org, { fetchImpl, signal: controller.signal }), { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('rejects an oversized inventory before returning any partial results', async () => {
  let count = 0;
  const fetchImpl = async (url, options) => {
    const { query, variables } = JSON.parse(options.body);
    if (query.includes('PublicOrg')) return Response.json({ data: snapshot() });
    const tasks = Array.from({ length: variables.first }, () => {
      const row = task(++count);
      return { ...row, id: String(count).padStart(6, '0') };
    });
    return Response.json({ data: { ...files(), tasks } });
  };
  await assert.rejects(discover(org, { fetchImpl }), /root budget/);
  assert.equal(count, 10_000); // 10,000 task digests plus the distinct role image.
});

const other = { ...org, id: digest(1001), name: 'Other' };

function pairedSnapshot() {
  const a = snapshot().organization;
  const b = {
    ...snapshot().organization, id: other.id, taskManager: contract(22), educationHub: null,
    metadataHash: digest(42), metadata: null,
  };
  return { _meta, a, b };
}

function pairedPage() {
  return {
    _meta,
    a0: [], a1: [], a2: [], a3: [], a4: [], a5: [], a6: [],
    b0: [], b1: [], b2: [], b3: [], b5: [], b6: [],
  };
}

async function grouped(source, follows = [org, other]) {
  return Array.fromAsync(discoverFollows(follows, source));
}

test('batches adjacent follows on one chain, preserving order, ownership checks and independent cursors', async () => {
  const page = pairedPage();
  page.a1 = Array.from({ length: 250 }, (_, i) => task(1000 + i));
  page.b0.push({ id: 'p', taskManager: contract(22), deleted: false, metadataHash: digest(60) });
  const source = mock(pairedSnapshot(), page, { _meta, a1: [task(1250)] });
  const [first, second] = await grouped(source);
  assert.equal(first.files.filter(x => x.source === 'task').length, 251);
  assert.deepEqual(second.files.map(f => f.cid), [cid(42), cid(3), cid(60)]);
  assert.deepEqual(source.calls[0].variables, { aid: org.id, bid: other.id });
  assert.equal(source.calls[1].variables.a1Owner, contract(2).id);
  assert.equal(source.calls[1].variables.b1Owner, contract(22).id);
  assert.equal(source.calls[1].variables.b5Owner, other.id);
  assert.doesNotMatch(source.calls[1].query, /b4:/);
  assert.deepEqual(source.calls[2].variables, {
    block: { hash: _meta.block.hash }, first: 250, a1Owner: contract(2).id, a1After: '1249',
  });
});

test('an unverified follow or a mismatched row fails only that organization, without partial files', async () => {
  const snapshot = pairedSnapshot();
  snapshot.b.membershipAuthority.isRouterBound = false;
  const source = mock(snapshot, pairedPage());
  const [first, second] = await grouped(source);
  assert.equal(first.files.length, 3);
  assert.match(second.error.message, /Unverified/);
  assert.equal(second.files, undefined);
  assert.doesNotMatch(source.calls[1].query, /b[0-6]:/);
  const page = pairedPage();
  page.b0.push({ id: 'p', taskManager: contract(2), deleted: false, metadataHash: digest(60) });
  const results = await grouped(mock(pairedSnapshot(), page));
  assert.equal(results[0].files.length, 3);
  assert.match(results[1].error.message, /scope/);
  assert.equal(results[1].files, undefined);
});

test('a changed shared block fails every participant without requerying or using stale files', async () => {
  const page = pairedPage();
  page._meta = { ..._meta, block: { ..._meta.block, hash: digest(456) } };
  const source = mock(pairedSnapshot(), page);
  for (const result of await grouped(source)) {
    assert.match(result.error.message, /snapshot/);
    assert.equal(result.files, undefined);
  }
  assert.equal(source.calls.length, 2);
});

test('an oversized batch splits at the same block and an oversized singleton still fails closed', async () => {
  const oversized = { tooLarge: 'x'.repeat(4 * 1024 * 1024) };
  const source = mock(pairedSnapshot(), oversized, oversized, pairedPage());
  const [first, second] = await grouped(source);
  assert.equal(first.files, undefined);
  assert.match(first.error.message, /too large/);
  assert.deepEqual(second.files.map(f => f.cid), [cid(42), cid(3)]);
  assert.equal(source.calls.length, 4);
  for (const { variables } of source.calls.slice(1)) assert.equal(variables.block.hash, _meta.block.hash);
  assert.doesNotMatch(source.calls[2].query, /b[0-6]:/);
  assert.doesNotMatch(source.calls[3].query, /a[0-6]:/);
});

test('discovery never combines chains or includes invalid follows, config URLs, or stale files', async () => {
  const source = mock(snapshot(), files(), snapshot(), files());
  const endpoints = [];
  const fetchImpl = (url, options) => {
    endpoints.push(url);
    return source.fetchImpl(org.endpoint, options);
  };
  const untrusted = { ...org, endpoint: 'https://example.invalid', files: [{ cid: cid(99) }] };
  const results = await grouped({ fetchImpl }, [untrusted, { ...org, id: 'invalid' }, { ...untrusted, chainId: 42161 }]);
  assert.deepEqual(endpoints, [org.endpoint, org.endpoint, CHAIN_ENDPOINTS[42161], CHAIN_ENDPOINTS[42161]]);
  assert.equal(results.length, 3);
  assert.match(results[1].error.message, /scope/);
  assert.deepEqual(results[0].files, results[2].files);
  assert.ok(results[0].files.every(f => f.cid !== cid(99)));
  assert.deepEqual(results[0].org, { name: org.name, chainId: org.chainId, id: org.id });
});

test('an oversized initial response forces fresh independent snapshots and honors cancellation', async () => {
  const oversized = { tooLarge: 'x'.repeat(4 * 1024 * 1024) };
  const source = mock(oversized, snapshot(), files(), oversized);
  const [first, second] = await grouped(source);
  assert.equal(first.files.length, 12);
  assert.match(second.error.message, /too large/);
  assert.equal(second.files, undefined);
  assert.deepEqual(source.calls[1].variables, { id: org.id });
  assert.deepEqual(source.calls[3].variables, { id: other.id });

  const controller = new AbortController();
  let requests = 0;
  await assert.rejects(grouped({
    signal: controller.signal,
    fetchImpl: async () => {
      requests++;
      controller.abort();
      return Response.json({ data: oversized });
    },
  }), { name: 'AbortError' });
  assert.equal(requests, 1);
});

test('a failed shared request affects at most four follows and does not prevent later snapshots', async () => {
  const source = mock({ _meta: { hasIndexingErrors: true } }, snapshot(), files());
  const results = await grouped(source, [org, other, { ...org, id: digest(2000) }, { ...org, id: digest(3000) }, org]);
  assert.equal(source.calls.length, 3);
  assert.equal(Object.keys(source.calls[0].variables).length, 4);
  assert.equal(results.length, 5);
  for (const result of results.slice(0, 4)) {
    assert.match(result.error.message, /incomplete/);
    assert.equal(result.files, undefined);
  }
  assert.equal(results[4].files.length, 12);
});

const arb = { ...org, chainId: 42161, endpoint: CHAIN_ENDPOINTS[42161], name: 'Arbitrum' };

test('standard sync overlaps two chains with independent blocks, Pi sync stays serial, both preserve order', async t => {
  const arbMeta = { hasIndexingErrors: false, block: { number: 1000, hash: digest(100) } };
  const starts = [];
  const active = new Set();
  let peak = 0;
  t.mock.method(globalThis, 'fetch', async (url, { body }) => {
    const { query, variables } = JSON.parse(body);
    assert(!active.has(url));
    starts.push(url);
    active.add(url);
    peak = Math.max(peak, active.size);
    // Let the second chain complete first if the two are active together.
    if (url === org.endpoint) await new Promise(resolve => setImmediate(resolve));
    active.delete(url);
    const isArb = url === arb.endpoint;
    const first = query.includes('PublicOrg');
    const data = isArb ? (first ? snapshot() : files()) : (first ? pairedSnapshot() : pairedPage());
    if (isArb) data._meta = arbMeta;
    if (!first) assert.equal(variables.block.hash, data._meta.block.hash);
    return Response.json({ data });
  });
  const client = { pins: async () => new Set(), stats: async () => ({ RepoSize: 0, StorageMax: 1e9 }) };
  for (const pi of [true, false]) {
    starts.length = 0;
    peak = 0;
    const report = await sync({ config: { pi, follows: [org, other, arb] }, client, dryRun: true });
    assert.deepEqual(report.orgs.map(o => o.name), [org.name, other.name, arb.name]);
    assert.deepEqual(report.orgs.map(o => o.files.length), [3, 2, 12]);
    assert.deepEqual(starts, pi
      ? [org.endpoint, org.endpoint, arb.endpoint, arb.endpoint]
      : [org.endpoint, arb.endpoint, arb.endpoint, org.endpoint]);
    assert.equal(peak, pi ? 1 : 2);
  }
});

test('parallel discovery isolates a failed chain without retrying an outage or rate limit', async () => {
  for (const status of [429, 503]) {
    let failures = 0;
    const source = mock(snapshot(), files());
    const fetchImpl = async (url, options) => {
      if (url === arb.endpoint) return source.fetchImpl(org.endpoint, options);
      failures++;
      return new Response(null, { status });
    };
    const results = await grouped({ fetchImpl, parallelChains: true }, [org, other, arb]);
    assert.equal(failures, 1);
    assert(results.slice(0, 2).every(r => r.files === undefined && r.error.message.includes(String(status))));
    assert.equal(results[2].files.length, 12);
  }
});

test('a rejected oversized query splits only the active groups at their original block', async () => {
  const source = mock(pairedSnapshot(), pairedPage(), pairedPage());
  let calls = 0;
  const fetchImpl = async (url, options) => {
    if (++calls === 2) return new Response(null, { status: 413 });
    return source.fetchImpl(url, options);
  };
  const results = await grouped({ fetchImpl, parallelChains: true });
  assert.equal(calls, 4);
  assert.deepEqual(results.map(r => r.files.length), [3, 2]);
  for (const { variables } of source.calls.slice(1)) assert.equal(variables.block.hash, _meta.block.hash);
});

test('only one batch per chain runs at once and injected lookups remain serial', async () => {
  const follows = [org, other, { ...org, id: digest(2000) }, { ...org, id: digest(3000) }, org, arb, org];
  const active = new Set();
  let calls = 0;
  const fetchImpl = async url => {
    if (active.has(url)) throw Error('parallel on one chain');
    calls++;
    active.add(url);
    await new Promise(resolve => setImmediate(resolve));
    active.delete(url);
    return new Response(null, { status: 429 });
  };
  const results = await grouped({ fetchImpl, parallelChains: true }, follows);
  assert(results.every(r => r.error.message.includes('429')));
  assert.equal(calls, 4);

  let count = 0;
  const inventory = async () => {
    assert.equal(++count, 1);
    await new Promise(resolve => setImmediate(resolve));
    count--;
    return [];
  };
  const custom = await grouped({ inventory, parallelChains: true }, follows);
  assert.deepEqual(custom.map(r => r.files), follows.map(() => []));
});

test('an aborted parallel scan stops both chains and never starts another group', async () => {
  const controller = new AbortController();
  const signals = [];
  const fetchImpl = async (url, { signal }) => {
    signals.push(signal);
    await new Promise(resolve => setImmediate(resolve));
    controller.abort();
    signal.throwIfAborted();
  };
  await assert.rejects(grouped({
    fetchImpl, parallelChains: true, signal: controller.signal,
  }, [org, arb, other]), { name: 'AbortError' });
  assert.equal(signals.length, 2);
  assert(signals.every(s => s.aborted));
});
