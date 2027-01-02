import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asCid } from './cid.mjs'
import { sync } from './sync.mjs'
import { retrieve } from './retrieve.mjs'
import { MiB, profile } from './kubo.mjs'

const id = i => '0x' + i.toString(16).padStart(64, '0')
const cid = i => asCid(id(i))
const org = i => ({ id: id(i), name: 'Sample ' + i, chainId: 100 })
const file = i => ({ cid: cid(i), source: 'proposal' })

function scenario() {
  const pins = new Set()
  return {
    pins,
    config: { follows: [org(1), org(2)], pi: true },
    inventory: async o => o.id === id(1) ? [file(1), file(2)] : [file(2), file(3)],
    client: {
      pins: async () => new Set(pins),
      stats: async () => ({ RepoSize: 100, StorageMax: 2e9 }),
      verify: async (cid, data) => data.toString() === cid,
      pin: async cid => pins.add(cid),
    },
    free: () => 4e9,
    async fetchFile(cid, { verify }) {
      const data = Buffer.from(cid)
      if (!await verify(data)) throw Error('mismatch')
      return data
    },
  }
}

test('decode only exact protocol digests and supported file CIDs', () => {
  const digest = '0x68d58fead961e60640734644373a37ffedde9882830fd76e0c291f97a19bd3c9'
  assert.equal(asCid(digest), 'QmVPsz7jawEmiNR1Wma1T75AXMVJAw2GVSooqrHXVPUJfr')
  assert.equal(asCid('ipfs://' + cid(2)), cid(2))
  for (const bad of [null, 1, id(0), '0xzz', 'ipfs://' + cid(4) + '/file', 'https://x/' + cid(1), 'Qm' + 'z'.repeat(44)]) {
    assert.equal(asCid(bad), null)
  }
})
test('preserves sanitized failures from both gateways even after Kubo fails, including during backoff', async () => {
  const s = scenario()
  s.client.peerFile = async () => { throw Error('Kubo failed block/get') }
  s.fetchFile = async (_, {stage}) => {
    const error = Error('unavailable')
    error.providerFailures = stage === 'first' ? ['The Graph HTTP 404', 'private response'] : ['Pinata timed out']
    throw error
  }
  const report = await sync(s)
  assert.equal(report.failed.length, 3)
  for (const f of report.failed) {
    assert.deepEqual(f.providers, ['The Graph HTTP 404', 'Pinata timed out'])
    assert.equal(f.reason, 'Kubo failed block/get')
  }
  const next = await sync({ ...s, previous: report })
  assert.deepEqual(next.failed, report.failed)
  assert.equal(next.deferred, 3)
})

test('one pin for a shared file, no second download, base pins retained', async () => {
  const s = scenario()
  s.pins.add(cid(8))
  const r = await sync(s)
  assert.equal(r.total, 3)
  assert.deepEqual(r.orgs.map(o => o.pinned), [2, 2])
  assert.equal(s.pins.size, 4)
  s.fetchFile = () => assert.fail('unexpected download')
  assert.equal((await sync(s)).added, 0)
  s.config.follows = []
  assert.equal((await sync(s)).total, 0)
  assert.equal(s.pins.size, 4)
})

test('dry run, disk reserve and repository ceiling prevent writes', async () => {
  const s = scenario()
  s.fetchFile = () => assert.fail('unexpected download')
  assert.equal((await sync({ ...s, dryRun: true })).remaining, 3)
  assert.match((await sync({ ...s, free: () => 1024 * MiB })).stopped, /budget/)
  s.client.stats = async () => ({ RepoSize: 1799999999, StorageMax: 2e9 })
  assert.equal((await sync(s)).added, 0)
  assert.equal(s.pins.size, 0)
})

test('an unverified org never supplies stale roots and another org can succeed', async () => {
  const s = scenario()
  const previous = await sync({ ...s, dryRun: true })
  const r = await sync({ ...s, previous, inventory: async org => {
    if (org.id === id(1)) throw Error('stale authority')
    return [file(2)]
  } })
  assert.equal(r.complete, false)
  assert.deepEqual([...s.pins], [cid(2)])
})

test('gateway mismatch, bypassed verification and changed buffers cannot be pinned', async () => {
  const s = scenario()
  s.fetchFile = async (c, { verify }) => {
    if (c === cid(1)) await verify(Buffer.from('wrong'))
    if (c === cid(2)) await verify(Buffer.from(c))
    return Buffer.from(c)
  }
  const r = await sync(s)
  assert.equal(r.failed.length, 3)
  assert.equal(s.pins.size, 0)
})

test('Pi serializes work and retries after new files even with a small batch', async () => {
  const s = scenario()
  let active = 0
  const fetchFile = async (...args) => {
    assert.equal(++active, 1)
    try {
      if (args[0] === cid(1)) throw Error('temporarily unavailable')
      return await s.fetchFile(...args)
    } finally { active-- }
  }
  const limits = { ...profile(true), batch: 2 }
  const previous = await sync({ ...s, fetchFile, limits })
  assert.equal(previous.remaining, 2)
  const retry = await sync({ ...s, limits: { ...limits, batch: 1 }, previous })
  assert.equal(retry.remaining, 1)
  assert(s.pins.has(cid(3)))
  assert.equal((await sync(s)).complete, true)
})

test('only verified peer bytes survive failed gateways', async () => {
  const s = scenario()
  s.fetchFile = async () => { throw Error('unavailable') }
  s.client.peerFile = async key => Buffer.from(key === cid(2) ? 'wrong' : key)
  const report = await sync(s)
  assert.equal(report.remaining, 1)
  assert.deepEqual([...s.pins], [cid(1), cid(3)])
  assert.equal(report.failed[0].cid, cid(2))
})

test('a rejected peer block can use storage without a pin and capacity must be refreshed', async () => {
  for (const unavailable of [false, true]) {
    const s = scenario()
    let reads = 0
    s.client.stats = async () => {
      if (reads && unavailable) throw Error('offline')
      return { RepoSize: (81 + reads) * MiB, StorageMax: 100 * MiB }
    }
    s.client.peerFile = async () => { reads++; throw Error('not a single-block file') }
    s.fetchFile = async () => { throw Error('unavailable') }
    const report = await sync(s)
    assert.equal(reads, 1)
    assert.equal(report.added, 0)
    assert.equal(report.remaining, 3)
    assert.match(report.stopped, unavailable ? /capacity/ : /budget/)
  }
})

test('an interrupted final peer response cannot pin bytes or start provider backoff', async () => {
  const s = scenario()
  const controller = new AbortController()
  s.inventory = async () => [file(1)]
  s.fetchFile = async () => { throw Error('gateway offline') }
  let receivedSignal
  let checks = 0
  s.client.peerFile = async (key, { signal }) => {
    receivedSignal = signal
    controller.abort()
    return Buffer.from(key)
  }
  s.client.verify = async () => { checks++; return true }
  const report = await sync({ ...s, signal: controller.signal })
  assert.equal(receivedSignal, controller.signal)
  assert.equal(checks, 0)
  assert.equal(report.added, 0)
  assert.equal(report.stopped, 'Sync deadline reached')
  assert.equal(report.failed[0].retryAt, undefined)
  assert.equal((await sync({ ...scenario(), previous: report })).complete, true)
})

test('a verification timeout cancels only that attempt and the next provider can still succeed', async () => {
  const s = scenario()
  const primary = new AbortController()
  const parent = new AbortController()
  const seen = []
  s.inventory = async () => [file(1)]
  s.client.verify = async (key, bytes, { signal }) => {
    seen.push(signal)
    if (signal === primary.signal) primary.abort()
    signal.throwIfAborted()
    return key === bytes.toString()
  }
  s.fetchFile = async (key, { stage, verify }) => {
    const data = Buffer.from(key)
    await verify(data, stage === 'first' ? { signal: primary.signal } : undefined)
    return data
  }
  const report = await sync({ ...s, signal: parent.signal })
  assert.deepEqual(seen, [primary.signal, parent.signal])
  assert.equal(report.added, 1)
  assert.equal(report.failed.length, 0)
})

test('authority failure never promotes stale files supplied in saved config', async () => {
  const s = scenario()
  s.config.follows = [{ ...org(1), files: [file(8)], endpoint: 'https://invalid.example' }]
  const r = await sync({ ...s, inventory: async org => {
    assert.notEqual(org.endpoint, 'https://invalid.example')
    throw Error('no longer supported')
  } })
  assert.equal(r.complete, false)
  assert.equal(r.total, 0)
  assert.equal(s.pins.size, 0)
})

test('two unavailable files cannot starve the third with one attempt per sync', async () => {
  const s = scenario()
  const limits = { ...profile(true), batch: 1 }
  let previous
  const fetchFile = async (c, opts) => {
    if (c !== cid(3)) throw Error('absent')
    return s.fetchFile(c, opts)
  }
  for (let i = 0; i < 3; i++) previous = await sync({ ...s, previous, limits, fetchFile })
  assert.deepEqual([...s.pins], [cid(3)])
})

test('slow files go behind other organizations before the fallback pass', async () => {
  const s = scenario()
  const order = []
  const fetchFile = async (c, options) => {
    order.push([c, options.stage])
    if (options.stage === 'first' && c === cid(1)) throw Error('timeout')
    return s.fetchFile(c, options)
  }
  const result = await sync({ ...s, fetchFile })
  assert.equal(result.complete, true)
  assert.deepEqual(order, [[cid(1), 'first'], [cid(2), 'first'], [cid(3), 'first'], [cid(1), 'fallback']])
})

const hour = 3600000
const start = Date.UTC(2026, 0, 1)
const at = hours => new Date(start + hours * hour).toISOString()

test('unreachable files retry after one, two, then four hours with a cap across restarts', async () => {
  const s = scenario()
  s.pins.add(cid(2)).add(cid(3))
  let attempts = 0
  let queries = 0
  let previous
  const run = async hours => {
    const report = await sync({ ...s, previous, clock: () => start + hours * hour,
      inventory: async org => { queries++; return s.inventory(org) },
      fetchFile: async () => { attempts++; throw Error('not found') },
    })
    previous = JSON.parse(JSON.stringify(report))
    assert.equal(report.failed.length, 1)
    assert.equal(report.remaining, 1)
    assert.equal(report.complete, false)
    return report
  }
  assert.equal((await run(0)).failed[0].retryAt, at(1))
  assert.equal((await run(1)).failed[0].retryAt, at(3))
  const waiting = await run(2)
  assert.equal(waiting.deferred, 1)
  assert.equal(waiting.failed[0].attempts, 2)
  assert.equal(waiting.failed[0].retryAt, at(3))
  assert.equal((await run(3)).failed[0].retryAt, at(7))
  assert.equal((await run(6.99)).deferred, 1)
  assert.equal((await run(7)).failed[0].retryAt, at(11))
  assert.equal(attempts, 8) // Four full attempts using two distinct gateways.
  assert.equal(queries, 12) // Both authorities checked at every refresh.
})

test('manual retry bypasses the delay but never skips a fresh inventory, verification, or capacity checks', async () => {
  const s = scenario()
  const previous = await sync({ ...s, fetchFile: async () => { throw Error('offline') } })
  assert.equal(previous.failed.length, 3)
  const blocked = await sync({ ...s, previous, retryNow: true, free: () => 0 })
  assert.equal(blocked.added, 0)
  assert.deepEqual(blocked.failed, previous.failed)
  const preview = await sync({ ...s, previous, retryNow: true, dryRun: true })
  assert.equal(preview.remaining, 3)
  assert.deepEqual(preview.failed, previous.failed)
  const fresh = await sync({ ...s, previous, retryNow: true, inventory: async () => [file(3)] })
  assert.deepEqual(fresh.failed, [])
  assert.equal(fresh.complete, true)
  assert.deepEqual([...s.pins], [cid(3)])
})

test('a changed inventory sheds stale failures and never authorizes files through the old report', async () => {
  const s = scenario()
  const previous = await sync({ ...s, fetchFile: async () => { throw Error('gone') } })
  s.pins.add(cid(3))
  const report = await sync({ ...s, previous, inventory: async o => {
    if (o.id === id(1)) throw Error('invalid authority')
    return [file(2), file(3), file(4)]
  } })
  assert.equal(report.deferred, 1)
  assert.equal(report.remaining, 1)
  assert.equal(report.total, 3)
  assert.deepEqual(report.failed.map(f => f.cid), [cid(2)])
  assert.deepEqual([...s.pins], [cid(3), cid(4)])
})

test('a new file can complete its fallback before a long queue of overdue retries', async () => {
  const s = scenario()
  const failed = [1, 2].map(n => ({ cid: cid(n), attempts: 2, retryAt: at(0), reason: 'unavailable' }))
  const order = []
  const report = await sync({ ...s, previous: { failed }, clock: () => start,
    fetchFile: async (c, opts) => {
      order.push([c, opts.stage])
      if (opts.stage === 'first') throw Error('unavailable')
      return s.fetchFile(c, opts)
    },
  })
  assert.deepEqual(order.slice(0, 2), [[cid(3), 'first'], [cid(3), 'fallback']])
  assert.equal(report.complete, true)
  assert.deepEqual(report.failed, [])
})

test('a continuous stream of new files cannot starve a due retry with a one-file batch', async () => {
  const s = scenario()
  const limits = { ...profile(true), batch: 1 }
  const old = { failed: [{ cid: cid(1), reason: 'old' }] }
  const first = await sync({ ...s, previous: old, limits })
  assert.equal(first.retryFirst, true)
  assert.deepEqual([...s.pins], [cid(2)])
  const second = await sync({ ...s, previous: first, limits, inventory: async () => [file(1), file(3), file(4)] })
  assert.equal(second.added, 1)
  assert.deepEqual([...s.pins], [cid(2), cid(1)])
  assert.equal(second.resume, cid(3))
})

test('malformed, far-future and old retry records never indefinitely suppress a listed file', async () => {
  const s = scenario()
  const previous = { failed: [
    { cid: cid(1), attempts: 2, retryAt: at(10) },
    { cid: cid(2), attempts: 2, retryAt: 'invalid' },
    { cid: cid(3), reason: 'legacy' },
  ] }
  const report = await sync({ ...s, previous, clock: () => start })
  assert.equal(report.added, 3)
  assert.equal(report.deferred, 0)
})

test('pinning errors do not penalize reachable CIDs', async () => {
  const s = scenario()
  const client = { ...s.client, pin: async () => { throw Error('busy node') } }
  const previous = await sync({ ...s, client })
  assert.equal(previous.failed.length, 3)
  assert(previous.failed.every(f => !f.retryAt))
  assert.equal((await sync({ ...s, previous })).complete, true)
})

test('failed pin read-backs still cost bytes and per-file overhead, without reporting success', async () => {
  const maxFile = 8 * MiB
  const overhead = 128 * 1024
  for (const [budget, ceiling] of [
    [maxFile + cid(1).length - 1, 100 * MiB],
    [100 * MiB, maxFile + cid(1).length + 2 * overhead - 1],
  ]) {
    const s = scenario()
    let writes = 0
    s.client.stats = async () => ({ RepoSize: 1.8e9 - ceiling, StorageMax: 2e9 })
    s.client.pin = async () => { writes++; throw Error('read-back failed') }
    const result = await sync({ ...s, limits: { ...profile(true), budget } })
    assert.equal(writes, 1)
    assert.equal(result.failed.length, 1)
    assert.equal(result.bytes, 0)
    assert.equal(result.added, 0)
    assert.match(result.stopped, /budget/)
  }
})

test('an in-flight pin consumes only its reservation when another worker starts a download', async () => {
  const s = scenario()
  const budget = 16 * MiB + cid(2).length
  const ceiling = budget + 3 * 128 * 1024
  s.client.stats = async () => ({ RepoSize: 1.8e9 - ceiling, StorageMax: 2e9 })
  const { promise, resolve } = Promise.withResolvers()
  const calls = []
  s.client.pin = async c => {
    calls.push(c)
    if (c === cid(1)) {
      setImmediate(resolve)
      await promise
      calls.push('settled')
    }
  }
  const result = await sync({ ...s, limits: { ...profile(true), workers: 2, budget } })
  assert.deepEqual(calls, [cid(1), cid(2), cid(3), 'settled'])
  assert.equal(result.added, 3)
})

test('local verifier exceptions survive gateway wrapping and never penalize a provider', async () => {
  for (const source of ['first', 'fallback', 'peer']) {
    const s = scenario()
    s.pins.add(cid(2)).add(cid(3))
    s.client.verify = async () => { throw Error('Kubo verifier unavailable') }
    s.client.peerFile = async c => Buffer.from(c)
    const stages = []
    const fetchFile = (c, opts) => {
      stages.push(opts.stage)
      return retrieve(c, { ...opts, fetchImpl: async () =>
        opts.stage === source ? new Response(c) : new Response(null, { status: 404 }) })
    }
    const result = await sync({ ...s, fetchFile })
    assert.deepEqual(result.failed, [{ cid: cid(1), reason: 'Kubo verifier unavailable' }])
    assert.deepEqual(stages, source === 'first' ? ['first'] : ['first', 'fallback'])
    assert.equal(result.added, 0)
    assert.equal((await sync({ ...scenario(), previous: result })).complete, true)
  }
})

test('overdue files reach the fallback even when every second primary hits the deadline', async () => {
  const s = scenario()
  const files = [1, 2, 3, 4].map(file)
  let previous = { failed: files.map(({ cid }) => ({ cid, reason: 'offline', attempts: 1, retryAt: at(0) })) }
  for (let i = 0; i < files.length; i++) {
    const controller = new AbortController()
    let primaries = 0
    previous = await sync({ ...s, inventory: async () => files, previous, signal: controller.signal,
      clock: () => start + i * hour,
      fetchFile: async (c, opts) => {
        if (opts.stage === 'first') {
          if (++primaries === 2) controller.abort()
          throw Error('primary offline')
        }
        return s.fetchFile(c, opts)
      },
    })
    assert.equal(previous.added, 1)
  }
  assert.equal(previous.complete, true)
  assert.equal(s.pins.size, 4)
})

test('overdue roots rotate across one-slot passes even with continuous fresh work', async () => {
  const s = scenario()
  const limits = { ...profile(true), batch: 1 }
  const attempted = []
  let previous = { failed: [1, 2, 3].map(n => ({ cid: cid(n), reason: 'old' })) }
  for (let i = 0; i < 6; i++) {
    const inventory = async () => [file(1), file(2), file(3), file(4 + i)]
    const fetchFile = async (c, opts) => {
      if (opts.stage === 'first') attempted.push(c)
      throw Error('unavailable')
    }
    previous = await sync({ ...s, inventory, previous, fetchFile, limits, clock: () => start + i * hour })
  }
  assert.deepEqual(attempted, [4, 1, 6, 2, 8, 3].map(cid))
})

test('an outage on the first gateway cannot spend the whole deadline on a large inventory', async () => {
  const s = scenario()
  const signal = new AbortController()
  const list = Array.from({ length: 180 }, (_, i) => file(i + 1))
  let calls = 0
  const result = await sync({ ...s, signal: signal.signal, inventory: async () => list,
    fetchFile: async (c, opts) => {
      if (++calls >= 100) signal.abort()
      if (opts.stage === 'first') throw Error('offline')
      return s.fetchFile(c, opts)
    },
  })
  assert(result.added > 0)
  assert(result.remaining > 0)
  assert.equal(result.stopped, 'Sync deadline reached')
})

test('excluded root is not a pin, counts once globally and is transparently counted for each organization', async () => {
  const s = scenario()
  s.config.exclusions = [{cid:cid(2),reason:'unavailable'}, {cid:cid(9),reason:'unavailable'}]
  const fetched = []
  const report = await sync({...s, fetchFile: async (c,o) => { fetched.push(c); return s.fetchFile(c,o) }})
  assert.deepEqual(fetched,[cid(1),cid(3)])
  assert.equal(report.total,3)
  assert.equal(report.remaining,1)
  assert.equal(report.eligible,2)
  assert.equal(report.outstanding,0)
  assert.equal(report.complete,true)
  assert.deepEqual(report.exclusions,[{cid:cid(2),reason:'unavailable'}])
  assert.deepEqual(report.orgs.map(o=>[o.pinned,o.eligible,o.excluded,o.outstanding]),[[1,1,1,0],[1,1,1,0]])
  const { summary } = await import('./sync.mjs')
  assert.match(summary(report), /2\/2 eligible unique files pinned/)
  assert.match(summary(report), /raw coverage 2\/3/)
  assert.match(summary(report), /Sync complete/)
})
test('exclusions stop all retrieval including manual retry-now, retain diagnostics, and clear if independently pinned', async () => {
  const s = scenario()
  s.pins.add(cid(1));s.pins.add(cid(3))
  const miss = async () => { throw Error('unavailable') }
  s.client.peerFile = miss
  const initial = await sync({...s,fetchFile:miss,clock:()=>start})
  assert.equal(initial.complete,false)
  assert.equal(initial.failed[0].attempts,1)
  s.config.exclusions = [{cid:cid(2),reason:'unavailable'}]
  for (const retryNow of [false,true]) {
    const report = await sync({...s,previous:initial,retryNow,clock:()=>start+48*hour,
      fetchFile:()=>assert.fail('excluded root must never be fetched')})
    assert.equal(report.complete,true)
    assert.equal(report.failed.length,1)
    assert.equal(report.failed[0].attempts,1)
    assert.equal(report.failed[0].retryAt,undefined)
    assert.equal(report.exclusions.length,1)
    assert.equal(report.outstanding,0)
    assert.equal(report.deferred,0)
  }
  s.pins.add(cid(2))
  const recovered = await sync({...s,previous:initial,fetchFile:()=>assert.fail('already pinned')})
  assert.equal(recovered.remaining,0)
  assert.equal(recovered.eligible,3)
  assert.deepEqual(recovered.exclusions,[])
  assert.deepEqual(recovered.resolvedExclusions,[cid(2)])
  assert.equal(recovered.complete,true)
  s.pins.delete(cid(3))
  const newMiss = await sync({...s,fetchFile:miss})
  assert.equal(newMiss.complete,false)
  assert.equal(newMiss.outstanding,1)
})
test('manual include makes a suspended reference immediately eligible for verified retrieval', async () => {
  const s = scenario()
  s.pins.add(cid(1));s.pins.add(cid(3))
  const miss = async () => { throw Error('absent') }
  s.client.peerFile = miss
  const initial = await sync({...s,fetchFile:miss,clock:()=>start})
  s.config.exclusions = [{cid:cid(2),reason:'unavailable'}]
  const excluded = await sync({...s,previous:initial,clock:()=>start+1000,fetchFile:()=>assert.fail('excluded')})
  s.config.exclusions = []
  const included = await sync({...s,previous:excluded,clock:()=>start+2000})
  assert.equal(included.added,1)
  assert.equal(included.complete,true)
  assert.equal(included.exclusions.length,0)
})
test('exclusions never hide discovery errors, and removing one restores pending work', async () => {
  const s = scenario()
  s.pins.add(cid(1));s.pins.add(cid(3))
  s.config.exclusions = [{cid:cid(2),reason:'unavailable'}]
  const miss = async () => { throw Error('unavailable') }
  const failedDiscovery = await sync({...s,inventory:async o=>{
    if(o.id===id(1)) throw Error('failed authority')
    return [file(2),file(3)]
  },fetchFile:miss})
  assert.equal(failedDiscovery.outstanding,0)
  assert.equal(failedDiscovery.complete,false)
  s.config.exclusions=[]
  const report=await sync({...s,fetchFile:miss})
  assert.equal(report.remaining,1)
  assert.equal(report.outstanding,1)
  assert.equal(report.complete,false)
})
