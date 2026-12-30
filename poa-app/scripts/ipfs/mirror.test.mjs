import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { cid, inventory, kubo, main, obtain, pinata, replicate, transport } from './mirror.mjs'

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

function circuits() {
  return ['PopRoleClaim', 'PopRoleClaimV2'].map((name, i) => ({
    schema: 'pop.zkey-chunks/2', name, numParts: 78, totalSize: 77 * 8388608 + 21,
    sha256: '0'.repeat(64), wasmCid: i ? other : other.slice(0, -1) + 'a',
    parts: Array.from({ length: 78 }, (_, j) => root.slice(0, -3) + (100 + i * 100 + j).toString().replaceAll('0', 'A')),
  }))
}

test('ordered, bounded and unique inventory', () => {
  const docs = circuits()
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

function fixture(t) {
  const parent = fileURLToPath(new URL('../../../.context/tmp/mirror-tests/', import.meta.url))
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, 'test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const repo = join(dir, 'repo')
  mkdirSync(repo)
  const out = join(dir, 'release')
  const pins = new Map([[root, bytes], [other, Buffer.from('second')]])
  const store = {
    pinned: key => pins.has(key),
    read: key => pins.get(key),
    verify(key, data) {
      if (!pins.get(key).equals(data)) throw Error('CID mismatch')
    },
  }
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected network') })
  t.after(() => assert.equal(fetch.mock.callCount(), 0))
  const run = (...args) => main(args, repo, () => store)
  return { dir, repo, out, pins, store, run }
}

test('export publishes only approved names and verifies each unique root offline', async t => {
  const { dir, out, pins, store, run } = fixture(t)
  const verify = t.mock.method(store, 'verify')
  await run('--export', out, root, root)
  assert.equal(verify.mock.callCount(), 1)
  assert.deepEqual(readdirSync(out), ['ipfs'])
  assert.deepEqual(readdirSync(join(out, 'ipfs')), [root])
  assert.deepEqual(readFileSync(join(out, 'ipfs', root)), bytes)
  await assert.rejects(run('--export', out, other), /EEXIST/)
  assert.deepEqual(readdirSync(join(out, 'ipfs')), [root])
  const both = join(dir, 'both')
  await run('--export', both, root, other)
  for (const [key, data] of pins) assert.deepEqual(readFileSync(join(both, 'ipfs', key)), data)
})

test('failed second pin never publishes a partial set or fetches a replacement', async t => {
  const { dir, out, pins, store, run } = fixture(t)
  const attempt = () => run('--export', out, root, other)
  store.read = key => key === root ? bytes : Buffer.from('damage')
  await assert.rejects(attempt(), /CID mismatch/)
  store.read = key => key === root ? bytes : { length: 64 * 1024 ** 2 + 1 }
  await assert.rejects(attempt(), /Unexpected size/)
  pins.delete(other)
  await assert.rejects(attempt(), /Missing recursive pin/)
  assert.deepEqual(readdirSync(dir), ['repo'])
})

test('email export requires verified pinned manifests and exact part sizes', async t => {
  const { dir, out, pins, store, run } = fixture(t)
  const docs = circuits()
  const plan = inventory(docs)
  const first = plan[0].cid
  const attempt = () => run('--export', out, '--email')
  await assert.rejects(attempt(), /PopRoleClaim manifest .*Missing recursive pin/)
  pins.set(first, Buffer.alloc(65537))
  await assert.rejects(attempt(), /Unexpected size/)
  pins.set(first, json(docs[0]))
  pins.set(root, json(docs[1]))
  const read = store.read
  store.read = key => key === root ? Buffer.from('broken') : read(key)
  await assert.rejects(attempt(), /PopRoleClaimV2 manifest .*CID mismatch/)
  store.read = read
  pins.set(plan[1].cid, bytes)
  pins.set(plan[2].cid, bytes)
  await assert.rejects(attempt(), /part\/0 .*Unexpected size/)
  assert.deepEqual(readdirSync(dir), ['repo'])
})

test('rejects ambiguous modes, malformed filenames and excessive lists before export', async t => {
  const { dir, out, run } = fixture(t)
  for (const args of [
    [], ['--all', root], ['--export'], ['--export', out], ['--export', '--email', root],
    ['--export', out, '--email', root], ['--export', out, root + '/../../bad'],
    ['--export', out, root + '\n'], ['--export', out, ...Array(161).fill(root)],
  ]) await assert.rejects(run(...args), /Use --dry-run|canonical CIDv0/)
  assert.deepEqual(readdirSync(dir), ['repo'])
})

test('refuses existing paths, linked ancestors, dangling links and repository destinations', async t => {
  const { dir, out, repo, run } = fixture(t)
  const file = join(dir, 'keep')
  writeFileSync(file, bytes)
  const link = join(dir, 'link')
  symlinkSync(dir, link)
  symlinkSync(join(dir, 'missing'), out)
  for (const path of [file, dir, link, out, join(link, 'child'), link + '/../child', join(repo, 'child')]) {
    await assert.rejects(run('--export', path, root), /EEXIST|symlinks|inside Kubo/)
  }
  assert.deepEqual(readFileSync(file), bytes)
  assert.deepEqual(readdirSync(dir), ['keep', 'link', 'release', 'repo'])
  assert.deepEqual(readdirSync(repo), [])
  assert.throws(() => kubo(repo), /stopped/)
  writeFileSync(join(repo, 'config'), '{}')
  writeFileSync(join(repo, 'api'), 'active')
  assert.throws(() => kubo(repo), /stopped/)
})

test('dry run lists without pin reads and local replication still reuses pins', async t => {
  const { store, run } = fixture(t)
  const log = t.mock.method(console, 'log', noop)
  const read = t.mock.method(store, 'read')
  await run('--dry-run', root, root)
  assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]), [{ cid: root, label: 'approved', limit: 67108864 }])
  assert.equal(read.mock.callCount(), 0)
  await run('--local', root)
  assert.equal(read.mock.callCount(), 1)
  assert.equal(log.mock.calls[1].arguments.at(-1), 'local')
})

test('CLI runs only targeted offline recursive pin, bounded cat and hash-only commands', t => {
  const { dir, repo, out } = fixture(t)
  writeFileSync(join(repo, 'config'), '{}')
  writeFileSync(join(dir, 'ipfs'), `#!/bin/sh
set -eu
case "$*" in
  "--offline pin ls -q --type=recursive ${root}") echo "${root}" ;;
  "--offline cat --length=67108865 ${root}") printf public ;;
  "--offline add -Q --cid-version=0 --hash=sha2-256 --raw-leaves=false --chunker=size-262144 --trickle=false --max-file-links=174 --only-hash")
    [ "$(cat)" = public ]
    echo "${root}" ;;
  *) exit 1 ;;
esac
`, { mode: 0o700 })
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('./mirror.mjs', import.meta.url)), '--export', out, root], {
    env: { PATH: dir + ':/bin:/usr/bin', IPFS_PATH: repo }, encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(readFileSync(join(out, 'ipfs', root)), bytes)
})
