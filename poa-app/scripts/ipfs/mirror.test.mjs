import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { cid, inventory, obtain, pinata, replicate, transport } from './mirror.mjs'

const root = 'QmU4MJG8rAsfXrGb2sdFCBwcBCosDoVTPKUE5bXowe7Gx4'
const other = 'QmPcrRPKkVg8rN7AfvGSDDjEgrXDvnGoUD7Eq5z14d4eUc'
const bytes = Buffer.from('public')
const entry = { cid: root, limit: 6, exact: true }
const noop = () => {}
const json = value => Buffer.from(JSON.stringify(value))
const listed = json({ rows: [{ ipfs_pin_hash: root, date_unpinned: null }] })
const absent = json({ rows: [] })

test('first workflow step rejects case variants and tags before checkout', () => {
  const workflow = readFileSync(new URL('../../../.github/workflows/ipfs-mirror.yml', import.meta.url), 'utf8')
  const first = workflow.split('    steps:\n')[1].split('\n      - ')[1]
  const guard = first.split('        run: |\n')[1]
  assert.ok(guard)
  for (const [ref, allowed] of [
    ['refs/heads/main', true], ['refs/heads/Main', false],
    ['refs/heads/MAIN', false], ['refs/tags/main', false], ['refs/heads/feature', false],
  ]) {
    const result = spawnSync('bash', ['-c', guard], { env: { GITHUB_REF: ref, DEFAULT_BRANCH: 'main' } })
    assert.equal(result.status, allowed ? 0 : 1, ref)
  }
})

test('ordered, bounded and unique inventory', () => {
  const docs = ['PopRoleClaim', 'PopRoleClaimV2'].map((name, i) => ({
    schema: 'pop.zkey-chunks/2', name, numParts: 78, totalSize: 77 * 8388608 + 21,
    sha256: '0'.repeat(64), wasmCid: i ? other : other.slice(0, -1) + 'a',
    parts: Array.from({ length: 78 }, (_, j) => root.slice(0, -3) + (100 + i * 100 + j).toString().replaceAll('0', 'A')),
  }))
  const plan = inventory(docs)
  assert.equal(plan.length, 160)
  assert.deepEqual(plan.slice(2, 80).map(e => e.cid), docs[0].parts)
  assert.equal(plan.at(-1).limit, 21)
  docs[0].parts[0] = other
  assert.throws(() => inventory(docs), /Duplicate/)
  docs[0].parts.push(other)
  assert.throws(() => inventory(docs), /Unexpected/)
  for (const bad of [root + '/file', 'Qm' + 'z'.repeat(44), '--email', [root]]) assert.throws(() => cid(bad))
})

test('429 retries respect delay, cap attempts and bound streamed bytes', async () => {
  const delays = []
  let calls = 0
  const limited = () => new Response('', { status: 429, headers: { 'retry-after': '3' } })
  const request = transport(() => ++calls === 1 ? limited() : new Response(bytes), n => delays.push(n))
  assert.deepEqual(await request('url', 6), bytes)
  assert.deepEqual(delays, [3000])
  await assert.rejects(request('url', 5), /too large/)
  calls = 0
  await assert.rejects(transport(() => { calls++; return limited() }, noop)('url', 6), /429/)
  assert.equal(calls, 3)
})

test('bad content cannot be pinned, subsequent roots proceed and rerun reuses verified pins', async () => {
  const pins = new Map()
  const store = {
    pinned: key => pins.has(key), read: key => pins.get(key),
    verify(key, data) { if (!bytes.equals(data)) throw Error('CID mismatch') },
    add: (key, data) => pins.set(key, data),
  }
  const entries = [entry, { ...entry, cid: other }]
  const source = url => url.includes(root) ? Buffer.from('broken') : bytes
  assert.equal(await replicate(store, entries, null, source, noop), 1)
  assert.deepEqual([...pins.keys()], [other])
  let downloads = 0
  assert.equal(await replicate(store, entries, null, () => { downloads++; return bytes }, noop), 0)
  assert.equal(downloads, 1)
  pins.set(root, Buffer.from('broken'))
  await assert.rejects(obtain(store, entry, noop), /CID mismatch/)
  store.pinned = () => false
  assert.equal(await replicate(store, [entry], null, () => bytes, noop), 1)
})

test('Pinata uploads v0 once, polls and checks anonymous gateway bytes even on resume', async () => {
  let checks = 0, uploads = 0, reads = 0
  const remote = pinata('test', 'example.org', (url, limit, opts) => {
    if (url.startsWith('https://example.org/')) {
      assert.equal(opts, undefined)
      reads++
      return bytes
    }
    assert.equal(opts.headers.Authorization, 'Bearer test')
    if (opts.method === 'POST') {
      uploads++
      assert.equal(JSON.parse(opts.body.get('pinataOptions')).cidVersion, 0)
      return json({ IpfsHash: root })
    }
    assert.ok(url.endsWith('status=pinned&cid=' + root))
    return ++checks > 2 ? listed : absent
  }, noop)
  await remote(root, bytes)
  await remote(root, bytes)
  assert.deepEqual([uploads, reads], [1, 2])
})

test('wrong upload, missing pin, unexpected row and corrupt read-back fail closed', async () => {
  for (const [responses, error] of [
    [[absent, json({ IpfsHash: other })], /Wrong remote/],
    [[absent, json({ IpfsHash: root }), absent, absent, absent, absent], /unconfirmed/],
    [[json({ rows: [{ ipfs_pin_hash: other }] })], /Unexpected/],
    [[listed, Buffer.from('broken')], /mismatch/],
  ]) {
    await assert.rejects(pinata('test', 'example.org', () => responses.shift(), noop)(root, bytes), error)
  }
})

test('ambiguous upload failure does not repeat POST or expose transport details', async () => {
  let calls = 0
  const request = transport((url, opts) => {
    calls++
    assert.equal(opts.redirect, 'error')
    throw Error('sensitive endpoint')
  }, noop)
  await assert.rejects(request('url', 10, { method: 'POST' }), /^Error: Transfer failed$/)
  assert.equal(calls, 1)
})

test('corrupt primary falls back to verified bytes, including for manifests', async () => {
  const store = {
    pinned: () => false,
    verify(key, data) { if (key !== root || !bytes.equals(data)) throw Error('wrong root') },
  }
  const result = await obtain(store, entry, url => url.includes('thegraph') ? Buffer.from('broken') : bytes)
  assert.deepEqual(result, bytes)
  await assert.rejects(obtain(store, { ...entry, manifestBytes: Buffer.from('broken') }, noop), /wrong root/)
})
