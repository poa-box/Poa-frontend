import test from 'node:test';
import assert from 'node:assert/strict';

import { CHAIN_ENDPOINTS, checkOrg, graph, isSupportedOrganization, resolveOrg } from './organizations.mjs';

const authority = { id: '0x' + '1'.repeat(40), isRouterBound: true, cutoverAt: '123' };
const id = n => '0x' + n.toString(16).padStart(64, '0');
const org = (number, name, membershipAuthority = authority) => ({ id: id(number), name, membershipAuthority });
const dataResponse = data => Response.json({ data: { _meta: { hasIndexingErrors: false }, ...data } });

test('graph reads tiny chunks, split UTF-8 characters and reused network buffers', async () => {
  const name = 'é'.repeat(5000);
  const body = Buffer.from(JSON.stringify({ data: { name } }));
  async function* chunks() {
    const byte = Buffer.alloc(1);
    for (const value of body) {
      byte[0] = value;
      yield byte;
    }
  }
  const response = await graph(CHAIN_ENDPOINTS[100], 'query', {}, async () => ({ ok: true, body: chunks() }));
  assert.equal(response.name, name);
});

function directory(gnosis, arbitrum = []) {
  return async (url, options) => {
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    const { query, variables } = JSON.parse(options.body);
    assert.match(query, /membershipAuthority \{ id isRouterBound cutoverAt \}/);
    assert.match(query, /id_gt: \$after/);
    const rows = url === CHAIN_ENDPOINTS[100] ? gnosis : arbitrum;
    return dataResponse({ organizations: rows.filter(x => x.id > variables.after).slice(0, 250) });
  };
}

test('short names map to the current organizations and never to the unmigrated Argus', async () => {
  const gnosis = [org(1, 'Argus', null), org(2, 'Decentral Park'), org(3, 'Kansas Blockchain'), org(4, 'Argus II')];
  const fetchImpl = directory(gnosis, [org(5, 'Poa')]);
  for (const [input, name, number] of [
    ['Poa', 'Poa', 5], [' poa ', 'Poa', 5], ['DCP', 'Decentral Park', 2], ['decentral-park', 'Decentral Park', 2],
    ['KUBI', 'Kansas Blockchain', 3], ['argus-ii', 'Argus II', 4], ['Argus 2', 'Argus II', 4], ['argus2', 'Argus II', 4],
  ]) {
    const chainId = number === 5 ? 42161 : 100;
    assert.deepEqual(await resolveOrg(input, { fetchImpl }), { id: id(number), name, chainId, endpoint: CHAIN_ENDPOINTS[chainId] });
  }
  await assert.rejects(resolveOrg('argus', { fetchImpl }), /No supported/);
  await assert.rejects(resolveOrg('argus-ii', { fetchImpl: directory([org(1, 'Argus')]) }), /No supported/);
});

test('authority requires a real address, strict binding and positive integer cutover', () => {
  assert.equal(isSupportedOrganization(org(1, 'A future organization')), true);
  assert.equal(isSupportedOrganization(org(1, 'A paused one', { ...authority, paused: true })), true);
  for (const value of [
    null, {}, { ...authority, id: '0x' + '0'.repeat(40) }, { ...authority, id: 'broken' },
    { ...authority, isRouterBound: false }, { ...authority, isRouterBound: 'true' },
    ...[null, 0, '0', '1.5', '-1', 'N/A', [1]].map(cutoverAt => ({ ...authority, cutoverAt })),
  ]) {
    assert.equal(isSupportedOrganization(org(1, 'Poa', value)), false);
  }
});

test('duplicate names on either chain require a chain and ID, even on later pages', async () => {
  const page = Array.from({ length: 250 }, (_, i) => org(i + 1, 'Other'));
  page[0].name = 'Team';
  const late = org(251, 'TEAM');
  for (const fetchImpl of [directory([...page, late]), directory([late], page)]) {
    await assert.rejects(resolveOrg('team', { fetchImpl }), /Ambiguous organization/);
  }
  await assert.rejects(resolveOrg('team', {
    fetchImpl: async () => dataResponse({ organizations: page }),
  }), /cursor/);
});

test('one unavailable chain or incomplete response precludes a name match', async () => {
  for (const failure of [
    () => new Response(null, { status: 429 }),
    () => Response.json({ errors: [{ message: 'partial' }], data: { organizations: [] } }),
    () => dataResponse({ organizations: [], _meta: { hasIndexingErrors: true } }),
    () => dataResponse({}),
  ]) {
    const fetchImpl = async url => url === CHAIN_ENDPOINTS[100]
      ? dataResponse({ organizations: [org(1, 'Poa')] }) : failure();
    await assert.rejects(resolveOrg('Poa', { fetchImpl }));
  }
});

test('checkOrg refreshes by saved chain and ID through a trusted endpoint after a rename', async () => {
  const saved = { id: id(7), chainId: 100, name: 'Old', endpoint: 'http://localhost' };
  const fetchImpl = async (url, { body }) => {
    assert.equal(url, CHAIN_ENDPOINTS[100]);
    assert.deepEqual(JSON.parse(body).variables, { id: id(7) });
    return dataResponse({ organization: org(7, 'Renamed') });
  };
  const expected = { ...saved, name: 'Renamed', endpoint: CHAIN_ENDPOINTS[100] };
  assert.deepEqual(await checkOrg(saved, { fetchImpl }), expected);
  assert.deepEqual(await resolveOrg('100:' + id(7), { fetchImpl }), expected);
  for (const organization of [null, org(8, 'Old'), org(7, 'Old', null), org(7, 'Untrusted\nName')]) {
    await assert.rejects(checkOrg(saved, { fetchImpl: async () => dataResponse({ organization }) }));
  }
});

test('fails before network access for invalid identities and unrecognized endpoints', async () => {
  let calls = 0;
  const fetchImpl = () => { calls++; };
  for (const [chainId, value] of [[1, id(1)], ['100', id(1)], [100, id(0)], [100, authority.id]]) {
    await assert.rejects(checkOrg({ chainId, id: value }, { fetchImpl }));
  }
  await assert.rejects(graph('http://127.0.0.1', 'query', {}, fetchImpl));
  await assert.rejects(resolveOrg(' ', { fetchImpl }));
  assert.equal(calls, 0);
});

test('the query helper bounds actual response bytes', async () => {
  await assert.rejects(graph(CHAIN_ENDPOINTS[100], 'query', {}, async () => (
    new Response(new Uint8Array(4 * 1024 * 1024 + 1), { headers: { 'content-length': '1' } })
  )), /too large/);
});

test('malformed GraphQL errors cannot make partial data look successful', async () => {
  const data = { _meta: { hasIndexingErrors: false }, organizations: [org(1, 'Poa')] };
  const request = errors => graph(CHAIN_ENDPOINTS[100], 'query', {}, async () => Response.json({ errors, data }));
  for (const errors of [{ message: 'partial' }, { length: 0 }, false, '', null, [{ message: 'partial' }]]) {
    await assert.rejects(request(errors), /errors or incomplete/);
  }
  assert.deepEqual(await request([]), data);
  assert.deepEqual(await request(undefined), data);
});
