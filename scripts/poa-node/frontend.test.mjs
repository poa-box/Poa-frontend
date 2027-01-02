import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { defaults } from './config.mjs'
import { isReleaseCid, releaseURL, syncFrontend, verifyCar } from './frontend.mjs'
import { fixture, frame, block } from './car-fixture.mjs'
test('accept complete content-addressed CAR; reject missing, unrelated and corrupted blocks', async t => {
  const home = await mkdtemp(join(tmpdir(), 'poa-car-')); t.after(() => rm(home, { recursive: true, force: true }))
  const path = join(home, 'release.car')
  const f = fixture()
  assert.equal(isReleaseCid(f.cid), true)
  await writeFile(path, f.car)
  assert.deepEqual(await verifyCar(path, f.cid), { blocks: 2, bytes: f.car.length })
  const extra = block(0x55, Buffer.from('unrelated'))
  const corrupt = Buffer.from(f.car); corrupt[corrupt.length - 1] ^= 1
  for (const [bytes, pattern] of [
    [Buffer.concat([f.header, f.rootFrame]), /Incomplete/],
    [Buffer.concat([f.car, frame(Buffer.concat([extra.cid, extra.data]))]), /unrelated/],
    [corrupt, /hash mismatch/],
    [f.car.subarray(0, -1), /frame size/],
  ]) {
    await writeFile(path, bytes)
    await assert.rejects(verifyCar(path, f.cid), pattern)
  }
  await writeFile(path, f.car)
  await assert.rejects(verifyCar(path, 'bafybeib2z25nayam354xv3cjagudop5t62354ka2tu6lr7brbuo6lp6h54'), /differs/)
  await assert.rejects(verifyCar(path, f.cid, { maxBlocks: 1 }), /Too many/)
})
test('frontend trusts only fixed manifest, bounds download and never imports an invalid CAR', async t => {
  const home = await mkdtemp(join(tmpdir(), 'poa-car-')); t.after(() => rm(home, { recursive: true, force: true }))
  const config = defaults('server'); config.frontend.enabled = true
  const f = fixture()
  const calls = []
  let imported = 0
  const client = { pins: async () => new Set(), stats: async () => ({ RepoSize: 0, StorageMax: 50e9 }),
    importRelease: async (cid, path, count) => { assert.equal(cid, f.cid); assert.equal(count, f.car.length); await verifyCar(path, cid); imported++ } }
  let response = f.car
  const fetchImpl = async (url, opts) => {
    calls.push(url); assert.equal(opts.redirect, 'error')
    return url === releaseURL ? Response.json({ version: 1, cid: f.cid, url: 'http://localhost' }) : new Response(response)
  }
  const args = { config, client, home, free: () => 100e9, fetchImpl }
  assert.equal((await syncFrontend(args)).ok, true)
  assert.equal(imported, 1)
  assert.equal(calls[0], releaseURL)
  assert.match(calls[1], /^https:\/\/trustless-gateway\.link\/ipfs\//)
  response = f.car.subarray(0, -1)
  assert.equal((await syncFrontend(args)).ok, false)
  assert.equal(imported, 1)
  assert.equal((await syncFrontend({ ...args, free: () => 0 })).ok, false)
  assert.equal((await syncFrontend({ ...args, client: { ...client, pins: async () => new Set([f.cid]) } })).bytes, 0)
  assert.equal(imported, 1)
})
