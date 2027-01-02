import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { daemonEnv, kubo, load, save } from './kubo.mjs'
import { sync } from './sync.mjs'
import { fixture } from './car-fixture.mjs'
import { verifyCar } from './frontend.mjs'

// Kubo 0.43.2 offline add of n copies of 0x14, unixfs-v0-2015 defaults.
const vectors = [
  [0, 'QmbFMke1KXqnYyBBWxB74N4c5SBnJMVAiMNRcGu6x1AwQH'],
  [1, 'QmVgNiZfMamvJBb8YjDCHemYjxWGx3Sa4G9k2Zrc2MFt9J'],
  [121, 'QmeE2Nuxk7oAK6H6bhGM2Y4FGCbP5mDnnbmWoBfzuPhZut'],
  [122, 'QmPDJbe2dAXdcoF1nvBoGcxhREdagWeg57eVJ36k3LXEDp'],
  [127, 'QmdL7ncfH93iRHqMJ5UZUC8HS96M3npJjw18Wk4ZRmps7L'],
  [128, 'QmTpEoAWzsPnU6oxVcRbjUwNbPvPysghnrc7VqJc4eiV1G'],
  [16375, 'QmcuuRsANWhJTkkTMx4x6bwfydqJ53t1z1xFLqTZNaL6Jm'],
  [16376, 'QmayKyDXuiLzKAbrroSjaWZASdctrtkgMAD5gEf7uJCtVi'],
  [16383, 'QmV6GVFYjRGBuXUdivJ8D8vGkkz13ZcK6KrK1PrGzYwRWu'],
  [16384, 'QmVEyCRZ6iJKW88fYGFt86bbwWzGYmWLM28FKVD9N77Pja'],
  [262144, 'QmPJJqWusKnYYh1cZH5xoAjXuaZq9dXBBwHCE562buhu3D'],
  // --cid-version=1 --raw-leaves --chunker=size-1048576
  [0, 'bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku'],
  [14422, 'bafkreibq6ouuo7mbget6wbrboqrgijqviwvssex6sckj3pnpgw2iuvbdeq'],
  [1048576, 'bafkreiec34q3eri3r6ceew72cnystlpgwopm5hwz6megcyntm3greofe6q'],
]

test('local single-chunk verification matches Kubo across protobuf size boundaries', async () => {
  const client = kubo(join(tmpdir(), 'missing-socket'))
  for (const [size, cid] of vectors) {
    const data = Buffer.alloc(size, 20)
    assert.equal(await client.verify(cid, data), true, 'size ' + size)
    assert.equal(await client.verify(cid, Buffer.alloc(size || 1, 21)), false)
  }
  await assert.rejects(client.verify('bad', Buffer.alloc(1)), /Invalid content identifier/)
})

test('cancelling a multi-block verification closes the Kubo hash-only request', async t => {
  const home = mkdtempSync(join(tmpdir(), 'p'))
  const client = kubo(home)
  const controller = new AbortController()
  const responseClosed = Promise.withResolvers()
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost')
    assert.equal(url.pathname, '/api/v0/add')
    assert.equal(url.searchParams.get('only-hash'), 'true')
    assert.equal(url.searchParams.get('pin'), 'false')
    res.on('close', responseClosed.resolve)
    req.on('end', () => controller.abort())
    req.resume()
  })
  t.after(() => { server.closeAllConnections(); server.close(); rmSync(home, { force: true, recursive: true }) })
  server.listen(join(home, 'ipfs-api.sock'))
  await once(server, 'listening')
  const pending = client.verify(vectors[0][1], Buffer.alloc(262145), { signal: controller.signal })
  await assert.rejects(pending, { name: 'AbortError' })
  await responseClosed.promise
})

test('read-back must match every chunk and finish successfully before pinning', async t => {
  const home = mkdtempSync(join(tmpdir(), 'p'))
  const client = kubo(home)
  const cid = 'QmTpEoAWzsPnU6oxVcRbjUwNbPvPysghnrc7VqJc4eiV1G'
  const data = Buffer.alloc(128, 20)
  let pins = 0
  let mode
  const server = createServer(async (req, res) => {
    req.resume()
    if (req.url.startsWith('/api/v0/add?')) return res.end(JSON.stringify({ Hash: cid }))
    if (req.url.startsWith('/api/v0/pin/add?')) {
      pins++
      return res.end(JSON.stringify({ Pins: [cid] }))
    }
    if (mode === 'status') res.statusCode = 500
    if (mode === 'trailer') res.setHeader('Trailer', 'X-Stream-Error')
    res.write(data.subarray(0, 64))
    await delay(1)
    if (mode === 'trailer') res.addTrailers({ 'X-Stream-Error': 'incomplete block' })
    if (mode === 'corrupt') return res.end(Buffer.alloc(64))
    if (mode === 'short') return res.end(data.subarray(65))
    if (mode === 'oversized') return res.end(data.subarray(63))
    res.end(data.subarray(64))
  })
  t.after(() => { server.close(); rmSync(home, { recursive: true, force: true }) })
  server.listen(join(home, 'ipfs-api.sock'))
  await once(server, 'listening')
  for (mode of ['corrupt', 'short', 'oversized', 'status', 'trailer']) {
    await assert.rejects(client.pin(cid, data), /Read-back failed|Oversized|Kubo failed/)
    assert.equal(pins, 0)
  }
  mode = 'ok'
  await client.pin(cid, data)
  assert.equal(pins, 1)
})

test('peer fallback accepts only one canonical root block and stops a pending read on abort', async t => {
  const home = mkdtempSync(join(tmpdir(), 'p'))
  const client = kubo(home)
  const cid = 'QmVgNiZfMamvJBb8YjDCHemYjxWGx3Sa4G9k2Zrc2MFt9J'
  const good = Buffer.from('0a0708021201141801', 'hex')
  let body = good
  let calls = 0
  const server = createServer((req, res) => {
    req.resume()
    calls++
    const url = new URL(req.url, 'http://localhost')
    assert.equal(url.pathname, '/api/v0/block/get')
    assert.equal(url.searchParams.get('arg'), cid)
    assert.equal(url.searchParams.get('timeout'), '15s')
    if (body) res.end(body)
    else res.write(good.subarray(0, 3))
  })
  t.after(() => { server.closeAllConnections(); server.close(); rmSync(home, { force: true, recursive: true }) })
  server.listen(join(home, 'ipfs-api.sock'))
  await once(server, 'listening')
  const bytes = await client.peerFile(cid)
  assert.equal(calls, 1)
  assert.deepEqual(bytes, Buffer.from([20]))
  assert(await client.verify(cid, bytes))
  // A different canonical block still has to pass the CID verifier.
  body = Buffer.from('0a0708021201151801', 'hex')
  assert.equal(await client.verify(cid, await client.peerFile(cid)), false)
  for (const hex of [
    '', '0a808080', '0a870008021201141801', // truncated and non-minimal outer lengths
    '0a0708011201141801', '0a0708021201141802', // directory and wrong filesize
    '0a080802128100141801', '0a06080212001800', // noncanonical payload lengths
    '0a07080212011418011200', '12000a0708021201141801', // additional PB links
    '0a09080212011418012000', '0a07080212011418', // extra fields and truncated payload
  ]) {
    body = Buffer.from(hex, 'hex')
    await assert.rejects(client.peerFile(cid), /single-block/)
  }
  body = Buffer.alloc(262144 + 15)
  await assert.rejects(client.peerFile(cid), /Oversized/)
  body = null
  const controller = new AbortController()
  const received = once(server, 'request')
  const request = client.peerFile(cid, { signal: controller.signal })
  await received
  controller.abort()
  await assert.rejects(request, { name: 'AbortError' })
  const count = calls
  await assert.rejects(client.peerFile(cid, { signal: controller.signal }), { name: 'AbortError' })
  assert.equal(calls, count)
})

test('pin measurement uses a single offline DAG statistics request and fails closed on partial results', async t => {
  const home = mkdtempSync(join(tmpdir(), 'p'))
  const client = kubo(home)
  const roots = [vectors[0][1], vectors[1][1]]
  let partial = false
  let requests = 0
  const server = createServer((req, res) => {
    req.resume()
    const url = new URL(req.url, 'http://localhost')
    assert.equal(url.searchParams.get('offline'), 'true')
    if (url.pathname.endsWith('/pin/ls')) return res.end(JSON.stringify({ Keys: url.searchParams.get('type') === 'direct' ? {} : Object.fromEntries(roots.map(r => [r, {Type:'recursive'}])) }))
    assert.equal(url.pathname, '/api/v0/dag/stat')
    assert.deepEqual(url.searchParams.getAll('arg'), roots)
    assert.equal(url.searchParams.get('progress'), 'false')
    requests++
    res.end(JSON.stringify({ TotalSize: 6, UniqueBlocks: 2, DagStats: roots.slice(0, partial ? 1 : 2).map((Cid,i) => i ? {Cid: {'/': Cid}, NumBlocks: 1} : {Cid, Size: 6, NumBlocks: 1}) }))
  })
  t.after(() => { server.close(); rmSync(home, { recursive: true, force: true }) })
  server.listen(join(home, 'ipfs-api.sock'))
  await once(server, 'listening')
  const result = await client.pinStats()
  assert.equal(result.bytes, 6)
  assert.equal(result.sharedBytes, 0)
  assert.equal(result.byRoot.get(roots[1]), 0)
  assert.equal(result.byRoot.size, 2)
  assert.equal(requests, 1)
  await assert.rejects(client.pinStats({maxRoots: 1}), /root limit/)
  assert.equal(requests, 1)
  partial = true
  await assert.rejects(client.pinStats(), /Incomplete/)
})

test('isolated Kubo profile works from empty repo through restart, including CAR import and named pin ownership', {
  skip: !process.env.POA_TEST_KUBO && 'Set POA_TEST_KUBO to an absolute Kubo binary path',
  timeout: 90000,
}, async t => {
  const home = mkdtempSync(join(tmpdir(), 'p'))
  const cli = join(import.meta.dirname, 'cli.mjs')
  const env = { ...process.env, POA_HOME: home, POA_EXTERNAL_KUBO: '0' }
  let child
  let log = ''
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit')
      child.kill('SIGTERM')
      await done
    }
  }
  t.after(async () => { await stop(); rmSync(home, { recursive: true, force: true }) })
  mkdirSync(join(home, 'bin'))
  symlinkSync(process.env.POA_TEST_KUBO, join(home, 'bin/ipfs'))
  const run = (...args) => execFileSync(process.execPath, [cli, 'node', ...args], { env, encoding: 'utf8' })
  const profile = process.env.POA_TEST_PROFILE || 'pi3'
  run('init', '--profile', profile)
  run('init', '--profile', profile)
  const path = join(home, 'ipfs/config')
  const cfg = load(path)
  if (profile === 'pi3') {
    assert.equal(cfg.Provide.DHT.MaxWorkers, 2)
    assert.equal(cfg.Swarm.ConnMgr.HighWater, 24)
  }
  assert.equal(JSON.parse(run('config', 'show')).profile, profile)
  run('config', 'set', 'sync.interval', '15m')
  run('config', 'set', 'metrics.path', join(home, 'metrics.prom'))
  assert.equal(JSON.parse(run('config', 'show')).limits.interval, 900)
  assert.equal(cfg.Gateway.NoFetch, true)
  assert.equal(cfg.Addresses.API, '/unix' + home + '/ipfs-api.sock')
  assert.equal(daemonEnv(home, true).GOMEMLIMIT, '160MiB')
  // Local fixture only. No public routing, external peers, announcements or fixed ports.
  cfg.Addresses.Gateway = '/ip4/127.0.0.1/tcp/0'
  cfg.Addresses.Swarm = ['/ip4/127.0.0.1/tcp/0']
  cfg.Bootstrap = []
  cfg.Provide.Enabled = false
  cfg.Routing = { Type: 'none' }
  save(path, cfg)
  const bytes = Buffer.alloc(300000, 20)
  const cid = execFileSync(process.env.POA_TEST_KUBO, ['--offline', 'add', '-Q', '--only-hash'],
    { env: daemonEnv(home, true), input: bytes, encoding: 'utf8' }).trim()
  const client = kubo(home)
  const start = async () => {
    const prior = existsSync(join(home, 'community-status.json')) ? load(join(home, 'community-status.json')).at : null
    child = spawn(process.execPath, [cli, 'node', 'start'], { env })
    child.stdout.on('data', chunk => { log += chunk })
    child.stderr.on('data', chunk => { log += chunk })
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) assert.fail(log)
      if (existsSync(join(home, 'community-status.json')) && !load(join(home, 'community-status.json')).inProgress && load(join(home, 'community-status.json')).at !== prior) {
        try { await client.ready(); return } catch {}
      }
      await delay(150)
    }
    assert.fail(log)
  }
  await start()
  assert.equal((await client.pins()).size, 0)
  // Reproduce a live server with a large number of small independent roots.
  // This exercises the longer RPC request and the zero-shared-size encoding.
  const sampleDir = join(home, 'independent-pins')
  mkdirSync(sampleDir)
  const samplePaths = Array.from({ length: 175 }, (_, i) => {
    const path = join(sampleDir, String(i))
    writeFileSync(path, `independent pin fixture ${i}`)
    return path
  })
  const ipfs = (...args) => execFileSync(process.env.POA_TEST_KUBO, args, { env: daemonEnv(home, true), encoding: 'utf8' })
  const sampleRoots = ipfs('--offline', 'add', '-q', '--progress=false', ...samplePaths).trim().split(/\s+/)
  assert.equal(sampleRoots.length, 175)
  const measuredSample = await client.pinStats().catch(error => {
    const data = JSON.parse(ipfs('--offline', '--enc=json', 'dag', 'stat', '--progress=false', ...sampleRoots))
    console.error('Independent pin DAG summary:', JSON.stringify({ ...data, DagStats: data.DagStats?.length }))
    console.error('First DAG row:', JSON.stringify(data.DagStats?.[0]))
    throw error
  })
  assert.equal(measuredSample.roots, 175)
  assert.equal(measuredSample.blocks, 175)
  assert.equal(measuredSample.sharedBytes, 0)
  assert.equal(measuredSample.bytes, [...measuredSample.byRoot.values()].reduce((a,b) => a+b, 0))
  ipfs('--offline', 'pin', 'rm', ...sampleRoots)
  assert.equal((await client.pins()).size, 0)
  assert.match(run('sync', '--retry-now'), /0\/0 unique files pinned/)
  assert.match(run('sync', '--dry-run'), /Preview/)
  assert.equal(await client.verify(cid, Buffer.from('wrong')), false)
  assert.equal((await client.pins()).size, 0)
  const config = { pi: true, follows: [{ chainId: 100, name: 'Test fixture' }] }
  const report = await sync({ config, client, free: () => 2e9,
    inventory: async () => [{ cid, source: 'test' }],
    fetchFile: async (_, { verify }) => { assert(await verify(bytes)); return bytes },
  })
  assert.deepEqual(report.failed, [])
  assert.equal(report.added, 1)
  await assert.rejects(client.peerFile(cid), /single-block/)
  const small = Buffer.from('community node')
  const smallCid = execFileSync(process.env.POA_TEST_KUBO, ['--offline', 'add', '-Q', '--only-hash'],
    { env: daemonEnv(home, true), input: small, encoding: 'utf8' }).trim()
  assert(await client.verify(smallCid, small))
  await client.pin(smallCid, small)
  assert.deepEqual(await client.peerFile(smallCid), small)
  const expectedPins = new Set([cid, smallCid])
  for (const [size, root] of vectors) {
    expectedPins.add(root)
    const data = Buffer.alloc(size, 20)
    await client.pin(root, data)
    assert.deepEqual(await client.peerFile(root), data)
  }
  const release = fixture()
  const car = join(home, 'fixture.car')
  writeFileSync(car, release.car)
  await verifyCar(car, release.cid)
  await client.importRelease(release.cid, car, release.car.length)
  assert.equal((await client.namedPins())[release.cid]?.Name, 'poa-frontend')
  assert.equal((await client.namedPins())[smallCid]?.Name, 'poa-community')
  assert.equal(await client.removeOwned(release.cid, 'wrong'), false)
  expectedPins.add(release.cid)
  const storage = await client.pinStats().catch(error => {
    // All content is synthetic fixture data; print Kubo's result for CI diagnostics.
    console.error(execFileSync(process.env.POA_TEST_KUBO, ['--offline', '--enc=json', 'dag', 'stat', '--progress=false', ...expectedPins], { env: daemonEnv(home, true), encoding: 'utf8' }))
    throw error
  })
  assert.equal(storage.roots, expectedPins.size)
  assert.equal(storage.directPins, 0)
  assert(storage.bytes > 0 && storage.blocks >= storage.roots)
  const cliStats = execFileSync(process.env.POA_TEST_KUBO, ['--offline', 'dag', 'stat', '--progress=false', ...expectedPins], { env: daemonEnv(home, true), encoding: 'utf8' })
  assert.equal(storage.bytes, Number(/Total Size: (\d+)/.exec(cliStats)[1]))
  assert.equal(storage.blocks, Number(/Unique Blocks: (\d+)/.exec(cliStats)[1]))
  const network = await client.networkStats()
  assert.equal(network.peers, 0)
  assert(Number.isSafeInteger(network.received) && Number.isSafeInteger(network.sent))
  assert.deepEqual(await client.pins(), expectedPins)
  await stop()
  assert(!existsSync(join(home, 'ipfs/api')))
  await start()
  assert.deepEqual(await client.pins(), expectedPins)
  assert.equal(load(join(home, 'community-status.json')).pinStorage.bytes, storage.bytes)
  assert(run('status').includes('Kubo online, ' + expectedPins.size + ' recursive pins'))
  assert.equal(await client.removeOwned(release.cid, 'poa-frontend'), true)
  expectedPins.delete(release.cid)
  assert.deepEqual(await client.pins(), expectedPins)
  await stop()
  cfg.Gateway.NoFetch = false
  save(path, cfg)
  assert.throws(() => run('status'), /dedicated Poa Kubo/)
})
