import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults } from './config.mjs'
import { asCid } from './cid.mjs'
import { retain, metrics } from './maintenance.mjs'
const cid = i => asCid('0x' + i.toString(16).padStart(64, '0'))
const now = 2000000000000
test('retention preserves shared, unknown, renamed and recently absent content; fails closed on incomplete authority', async () => {
  const config = defaults('server')
  config.retention.mode = 'current'
  const owned = Object.fromEntries([1,2,3,4].map(i => [cid(i), {kind:'org', added: now - 20*864e5, absent: now - 10*864e5}]))
  owned[cid(4)].absent = now - 1000
  const removed = []
  const client = { namedPins: async () => Object.fromEntries([1,2,3,4,5].map(i => [cid(i), {Type:'recursive', Name: i === 3 ? 'manual' : 'poa-community'}])),
    removeOwned: async c => { removed.push(c); return true } }
  const report = { orgs: [{ files: [{cid: cid(2)}] }], newlyPinned: [] }
  const args = { config, client, previous: { owned }, report, now }
  await retain({ ...args, report: { orgs: [{ error: 'authority failure' }] } })
  assert.deepEqual(removed, [])
  const result = await retain(args)
  assert.deepEqual(result.removed, [cid(1)])
  assert.equal(result.owned[cid(2)].absent, undefined)
  assert.ok(result.owned[cid(3)])
  assert.ok(result.owned[cid(4)])
  assert.ok(!result.owned[cid(5)])
})
test('default retain and frontend rotation never unpin unowned pins or current root', async () => {
  const config = defaults(); config.frontend.enabled = true; config.frontend.keep = 2
  const owned = Object.fromEntries([1,2,3].map(i => [cid(i), {kind:'frontend', added: now - (4-i)*1000}]))
  const removed = []
  const client = { namedPins: async () => Object.fromEntries([1,2,3,4].map(i => [cid(i), {Type:'recursive', Name:'poa-frontend'}])),
    removeOwned: async c => { removed.push(c); return true } }
  const args = { config, client, previous: {owned}, report: {orgs:[]}, now }
  await retain({ ...args, frontend: {ok:false} })
  assert.deepEqual(removed, [])
  await retain({ ...args, frontend: {ok:true, cid:cid(3)} })
  assert.deepEqual(removed, [cid(1)])
})
test('metrics are numeric and do not export organization names or raw errors', () => {
  const result = metrics({at:new Date(now).toISOString(), complete:false, orgs:[{name:'SECRET',error:'SECRET'}],error:'SECRET'})
  assert.match(result, /poa_community_organization_errors 1/)
  assert.doesNotMatch(result, /SECRET|NaN/)
})
