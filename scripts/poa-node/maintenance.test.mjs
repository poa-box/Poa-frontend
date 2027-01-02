import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults } from './config.mjs'
import { asCid } from './cid.mjs'
import { retain, metrics, collectTelemetry } from './maintenance.mjs'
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
test('storage snapshot deduplicates across roots and opt-in organization metrics escape labels', async () => {
  const report = { complete: true, orgs: [{ name: 'Org "A"\\B', chainId: 100, id: '0x' + '12'.repeat(32), files: [{cid: cid(1)}, {cid: cid(2)}], pinned: 2 }],
    failed: [{ cid: cid(3), reason: 'SECRET', providers: ['The Graph HTTP 404', 'Pinata timed out'], retryAt: new Date(now).toISOString() }] }
  const client = { pinStats: async () => ({bytes: 120, blocks: 3, roots: 2, directPins: 0, sharedBytes: 30, byRoot: new Map([[cid(1), 80], [cid(2), 70]])}),
    networkStats: async () => ({peers: 3, received: 123, sent: 456}) }
  await collectTelemetry({ report, client })
  assert.equal(report.orgs[0].pinnedRootDagBytes, 150)
  const anonymous = metrics(report)
  assert.match(anonymous, /poa_community_pinned_block_bytes 120/)
  assert.match(anonymous, /poa_community_pinned_unique_blocks 3/)
  assert.match(anonymous, /poa_community_provider_failed_files\{provider="graph",reason="not_found"\} 1/)
  assert.match(anonymous, /poa_community_provider_failed_files\{provider="pinata",reason="timeout"\} 1/)
  assert.doesNotMatch(anonymous, /Org |SECRET|org_id=/)
  const named = metrics(report, {organizations:true})
  assert.ok(named.includes('org="Org \\"A\\"\\\\B"} 150'))
  assert.match(named, /poa_community_connected_peers 3/)
  await collectTelemetry({ report, client: { pinStats: async () => { throw Error('SECRET') }, networkStats: async () => { throw Error('SECRET') } } })
  assert.equal(report.complete, true)
  assert.match(metrics(report), /poa_community_pin_measurement_ok 0/)
  assert.doesNotMatch(metrics(report), /pinned_block_bytes|pinned_root_dag_bytes|SECRET/)
})

test('operational and raw coverage metrics stay distinct and exclusion diagnostics are segregated', () => {
  const report = {at:new Date(now).toISOString(),total:3,remaining:2,eligible:2,outstanding:1,
    exclusions:[{cid:cid(1),reason:'unavailable'}],deferred:1,outstandingDeferred:1,
    orgs:[{name:'Public Org',chainId:100,id:'0x'+'12'.repeat(32),files:[{cid:cid(1)},{cid:cid(2)},{cid:cid(3)}],pinned:1,eligible:2,excluded:1,outstanding:1}],
    failed:[{cid:cid(1),providers:['The Graph HTTP 404'],retryAt:new Date(now+1000).toISOString()},{cid:cid(2),providers:['Pinata timed out'],retryAt:new Date(now+2000).toISOString()}]}
  const out=metrics(report,{organizations:true})
  for(const [name,count] of Object.entries({referenced_files:3,remaining_files:2,eligible_files:2,outstanding_files:1,excluded_files:1,outstanding_deferred_files:1,failed_files:2,outstanding_failed_files:1})) {
    assert.ok(out.includes('poa_community_'+name+' '+count+'\n'),name)
  }
  assert.match(out,/poa_community_outstanding_provider_failed_files\{provider="pinata",reason="timeout"\} 1/)
  assert.match(out,/poa_community_excluded_provider_failed_files\{provider="graph",reason="not_found"\} 1/)
  assert.doesNotMatch(out,/poa_community_outstanding_provider_failed_files\{provider="graph"/)
  assert.match(out,/poa_community_org_eligible_files\{[^\n]+\} 2/)
  assert.match(out,/poa_community_org_excluded_files\{[^\n]+\} 1/)
  assert.match(out,/poa_community_next_retry_timestamp_seconds 2000000002/)
  assert.match(out,/poa_community_next_outstanding_retry_timestamp_seconds 2000000002/)
  assert.doesNotMatch(out,/next_excluded_retry|excluded_deferred_files/)
  assert.doesNotMatch(out,new RegExp(cid(1)))
})

test('schedule reflects the real automatic finish, manual refresh does not reset it, and config change recalculates it', async () => {
  const { applyConfiguration } = await import('./maintenance.mjs')
  const { setConfig } = await import('./config.mjs')
  let config = setConfig(defaults('server'), 'sync.interval', '15m')
  const auto = applyConfiguration({at:new Date(now-20000).toISOString(),complete:true},config,{automatic:true,now})
  assert.equal(auto.automaticFinishedAtMs,now)
  assert.equal(auto.nextAutomaticRefetchAtMs,now+900000)
  const manual=applyConfiguration({at:new Date(now+100000).toISOString(),complete:true},config,{previous:auto,now:now+100000})
  assert.equal(manual.nextAutomaticRefetchAtMs,auto.nextAutomaticRefetchAtMs)
  config=setConfig(config,'sync.interval','30m')
  applyConfiguration(manual,config,{now:now+100001})
  assert.equal(manual.nextAutomaticRefetchAtMs,now+1800000)
  assert.equal(manual.at,new Date(now+100000).toISOString())
  assert.equal(manual.complete,true)
  let out=metrics(manual)
  assert.match(out,/poa_community_sync_interval_seconds 1800/)
  assert.match(out,/poa_community_next_automatic_refetch_timestamp_seconds 2000001800/)
  assert.match(out,/poa_community_last_automatic_finish_timestamp_seconds 2000000000/)
  assert.match(out,/poa_community_config_profile 3/)
  assert.match(out,/poa_community_config_sync_workers 4/)
  assert.match(out,/poa_community_config_memory_target_bytes 536870912/)
  assert.match(out,/poa_community_config_min_free_bytes 10737418240/)
  assert.doesNotMatch(metrics(applyConfiguration({},config)), /next_automatic_refetch_timestamp_seconds/)
  assert.equal(applyConfiguration({},config,{automatic:true,now:now+2000000}).nextAutomaticRefetchAtMs,now+3800000)
})
test('configuration metrics expose only a numeric allowlist, not paths or identifiers', async () => {
  const { applyConfiguration } = await import('./maintenance.mjs')
  const config = defaults('server')
  config.metrics='/SECRET/node.prom'
  config.follows=[{id:'0x'+'11'.repeat(32),name:'PRIVATE_NAME',chainId:100}]
  config.exclusions=[{cid:cid(1),reason:'unavailable'}]
  const report=applyConfiguration({},config)
  const out=metrics(report)
  assert.match(out,/poa_community_config_sync_workers 4/)
  assert.doesNotMatch(out,/SECRET|PRIVATE_NAME|Qm|NaN/)
  assert.doesNotMatch(JSON.stringify(report.configuration),/SECRET|PRIVATE_NAME|Qm/)
})
