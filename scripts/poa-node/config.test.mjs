import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, setConfig, validateConfig } from './config.mjs'
import { daemonEnv, MiB } from './kubo.mjs'
import { sync } from './sync.mjs'

test('legacy profiles migrate without changing schedules, limits or identities', () => {
  const follows = [{ name: 'New collective', chainId: 100, id: '0x' + '12'.repeat(32) }]
  for (const pi of [true, false]) {
    const c = validateConfig({ version: 1, pi, follows })
    assert.deepEqual(c.follows, follows)
    assert.equal(c.limits.interval, 3600)
    assert.equal(c.limits.workers, pi ? 1 : 3)
    assert.equal(c.frontend.enabled, false)
    assert.equal(c.retention.mode, 'retain')
  }
})
test('existing v2 settings migrate with organization metrics disabled unless opted in', () => {
  const c = defaults('server')
  delete c.metricsOrganizations
  assert.equal(validateConfig(c).metricsOrganizations, false)
  assert.equal(setConfig(c, 'metrics.organizations', 'true').metricsOrganizations, true)
  assert.throws(() => setConfig(c, 'metrics.organizations', 'yes'))
})
test('server settings, 15-minute interval, storage and daemon resource environment', () => {
  let c = defaults('server')
  for (const [k, v] of [
    ['sync.interval', '15m'], ['storage.max', '50GB'], ['storage.minFree', '50GiB'],
    ['resources.memory', '512MiB'], ['resources.cores', '4'], ['frontend.enabled', 'true'],
    ['metrics.path', '/var/lib/prometheus/node-exporter/poa.prom'],
  ]) c = setConfig(c, k, v)
  assert.equal(c.limits.interval, 900)
  assert.equal(c.limits.storageMax, 50e9)
  assert.equal(c.limits.minFree, 50 * 1024 * MiB)
  assert.equal(c.frontend.enabled, true)
  assert.equal(daemonEnv('/tmp/p', c.limits).GOMEMLIMIT, '512MiB')
  assert.equal(daemonEnv('/tmp/p', c.limits).GOMAXPROCS, '4')
  assert.equal(validateConfig(JSON.parse(JSON.stringify(c))).profile, 'server')
})
test('invalid settings, unknown keys, hostile paths and excessive Pi settings fail closed', () => {
  for (const [k, v] of [
    ['sync.interval', '0s'], ['sync.interval', 'garbage'], ['storage.max', '1MB'],
    ['sync.workers', '99'], ['sync.maxFile', '65MiB'], ['sync.budget', '1MiB'],
    ['resources.memory', '2GB'], ['frontend.enabled', 'yes'], ['frontend.keep', '0'],
    ['metrics.path', '../../file.prom'], ['metrics.path', '/tmp/../a.prom'], ['__proto__', 'x'],
  ]) assert.throws(() => setConfig(defaults('server'), k, v), undefined, k)
  assert.throws(() => setConfig(defaults('pi3'), 'sync.workers', '2'))
  assert.throws(() => setConfig(defaults('pi3'), 'sync.maxFile', '16MiB'))
  assert.throws(() => validateConfig({ ...defaults(), unexpected: true }))
  assert.throws(() => validateConfig({ ...defaults(), follows: [{ id: 'bogus', chainId: 100, name: 'test' }] }))
})
test('configured free disk reserve stops imports before any fetch', async () => {
  const c = setConfig(defaults('server'), 'storage.minFree', '50GiB')
  c.follows = [{ id: '0x' + '12'.repeat(32), name: 'Org', chainId: 100 }]
  const { asCid } = await import('./cid.mjs')
  let fetched = 0
  const report = await sync({ config: c, client: { pins: async () => new Set(), stats: async () => ({ RepoSize: 0, StorageMax: 50e9 }) },
    inventory: async () => [{ cid: asCid('0x' + '23'.repeat(32)) }], free: () => 10e9, fetchFile: async () => { fetched++ } })
  assert.equal(fetched, 0)
  assert.match(report.stopped, /budget/)
})

test('operator exclusions migrate empty and require a real current exhausted reference', async () => {
  const { changeExclusions } = await import('./config.mjs')
  const { asCid } = await import('./cid.mjs')
  const a = asCid('0x' + '23'.repeat(32)), b = asCid('0x' + '24'.repeat(32))
  const c = defaults()
  delete c.exclusions
  assert.deepEqual(validateConfig(c).exclusions, [])
  const report = { orgs: [{ files: [{cid: a}, {cid: b}] }], failed: [{cid: a, attempts: 2}, {cid: b}] }
  const next = changeExclusions(c, {cids: [a, a], reason: 'unavailable', report})
  assert.deepEqual(next.exclusions, [{cid: a, reason: 'unavailable'}])
  assert.deepEqual(changeExclusions(next, {cids: [a], remove: true}).exclusions, [])
  assert.throws(() => changeExclusions(c, {cids: [b], reason:'unavailable', report}))
  assert.throws(() => changeExclusions(c, {cids: [a], reason:'unavailable', report:{...report, inProgress:true}}))
  assert.throws(() => changeExclusions(c, {cids: [a], reason:'unavailable', report:{...report, orgs:[...report.orgs,{error:'discovery'}]}}))
  assert.throws(() => changeExclusions(c, {cids: [a], reason:'unknown', report}))
  assert.throws(() => validateConfig({...defaults(), exclusions:[{cid:a,reason:'unavailable'},{cid:a,reason:'unavailable'}]}))
  assert.throws(() => validateConfig({...defaults(), exclusions:[{cid:'not-a-cid',reason:'unavailable'}]}))
})
