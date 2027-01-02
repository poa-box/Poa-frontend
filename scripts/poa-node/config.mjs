import { MiB, profile } from './kubo.mjs'
import { asCid } from './cid.mjs'
import CHAIN_ENDPOINTS from './chains.mjs'

const GiB = 1024 * MiB
const presets = {
  pi3: { ...profile(true), maxFile: 8 * MiB, storageMax: 2e9, minFree: GiB, followLimit: 32, deadline: 720, frontendLimit: 128 * MiB },
  standard: { ...profile(false), maxFile: 8 * MiB, storageMax: 2e9, minFree: GiB, followLimit: 32, deadline: 720, frontendLimit: 256 * MiB },
  server: { ...profile(false), workers: 4, memory: '512MiB', cores: 4, maxFile: 32 * MiB, storageMax: 50e9, minFree: 10 * GiB, followLimit: 32, deadline: 720, frontendLimit: 512 * MiB },
}
export const profiles = Object.keys(presets)
export function defaults(name = 'standard') {
  if (!Object.hasOwn(presets, name)) throw Error('Unknown profile: ' + name)
  return { version: 2, profile: name, follows: [], limits: { ...presets[name] },
    frontend: { enabled: false, keep: 3 }, retention: { mode: 'retain', grace: 7 * 86400 }, metrics: '', metricsOrganizations: false, exclusions: [] }
}
const integer = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max
function exact(object, keys) {
  if (!object || typeof object !== 'object' || Array.isArray(object) ||
      Object.keys(object).some(k => !keys.includes(k)) || keys.some(k => !Object.hasOwn(object, k))) throw Error('Invalid configuration fields')
}
export function validateConfig(c) {
  if (c?.version === 1 && typeof c.pi === 'boolean' && Array.isArray(c.follows)) {
    exact(c, ['version', 'pi', 'follows'])
    c = { ...defaults(c.pi ? 'pi3' : 'standard'), follows: c.follows }
  }
  if (c?.version === 2 && !Object.hasOwn(c, 'metricsOrganizations')) c = { ...c, metricsOrganizations: false }
  if (c?.version === 2 && !Object.hasOwn(c, 'exclusions')) c = { ...c, exclusions: [] }
  exact(c, ['version', 'profile', 'follows', 'limits', 'frontend', 'retention', 'metrics', 'metricsOrganizations', 'exclusions'])
  if (!Array.isArray(c.exclusions) || c.exclusions.length > 10000) throw Error('Invalid exclusion list')
  const excluded = new Set()
  for (const e of c.exclusions) {
    exact(e, ['cid', 'reason'])
    if (typeof e.cid !== 'string' || asCid(e.cid) !== e.cid || !['unavailable', 'non-ipfs'].includes(e.reason) || excluded.has(e.cid))
      throw Error('Invalid or duplicate exclusion')
    excluded.add(e.cid)
  }
  if (c.version !== 2 || !profiles.includes(c.profile)) throw Error('Invalid configuration version or profile')
  const l = c.limits
  exact(l, Object.keys(presets.standard))
  if (!integer(l.workers, 1, 8) || !integer(l.cores, 1, 64) ||
      !/^[1-9]\d{1,5}MiB$/.test(l.memory) || !integer(Number(l.memory.slice(0, -3)), 64, 16384) ||
      !integer(l.interval, 60, 86400) || !integer(l.batch, 1, 10000) ||
      !integer(l.budget, MiB, 2 * GiB) || !integer(l.maxFile, MiB, 64 * MiB) ||
      l.budget < l.maxFile || !integer(l.storageMax, 100 * MiB, 1000 * GiB) ||
      !integer(l.minFree, GiB, 1000 * GiB) || !integer(l.followLimit, 1, 128) ||
      !integer(l.deadline, 60, 1800) || !integer(l.frontendLimit, MiB, 2 * GiB))
    throw Error('Resource limits out of range (budget must cover maxFile)')
  if (c.profile === 'pi3' && (l.workers !== 1 || l.maxFile > 8 * MiB)) throw Error('Pi 3 requires one worker and at most 8 MiB per file; select a larger profile on other hardware')
  if (!Array.isArray(c.follows) || c.follows.length > l.followLimit) throw Error('Invalid follow count')
  const seen = new Set()
  for (const f of c.follows) {
    exact(f, ['id', 'chainId', 'name'])
    if (!Number.isSafeInteger(f.chainId) || !Object.hasOwn(CHAIN_ENDPOINTS, f.chainId) ||
        !/^0x[0-9a-f]{64}$/.test(f.id) || !asCid(f.id) ||
        typeof f.name !== 'string' || !f.name.trim() || /[\p{Cc}\p{Bidi_Control}]/u.test(f.name) ||
        seen.has(f.chainId + ':' + f.id)) throw Error('Invalid followed identity')
    seen.add(f.chainId + ':' + f.id)
  }
  exact(c.frontend, ['enabled', 'keep'])
  exact(c.retention, ['mode', 'grace'])
  if (typeof c.frontend.enabled !== 'boolean' || !integer(c.frontend.keep, 1, 20) ||
      !['retain', 'current'].includes(c.retention.mode) || !integer(c.retention.grace, 86400, 365 * 86400) ||
      typeof c.metricsOrganizations !== 'boolean' || typeof c.metrics !== 'string' || (c.metrics && (!/^\/[A-Za-z0-9_./-]+\.prom$/.test(c.metrics) || c.metrics.split('/').includes('..'))))
    throw Error('Invalid frontend, retention or metrics settings')
  return c
}
function quantity(value, units) {
  const m = /^(\d+)([A-Za-z]+)$/.exec(value)
  if (!m || !Object.hasOwn(units, m[2])) throw Error('Invalid quantity: ' + value)
  const n = Number(m[1]) * units[m[2]]
  if (!Number.isSafeInteger(n)) throw Error('Quantity too large')
  return n
}
const duration = s => quantity(s, { s: 1, m: 60, h: 3600, d: 86400 })
const size = s => quantity(s, { MB: 1e6, GB: 1e9, MiB, GiB })
const number = s => /^\d+$/.test(s) ? Number(s) : NaN
const bool = s => { if (!['true', 'false'].includes(s)) throw Error('Use true or false'); return s === 'true' }
const settings = {
  'sync.interval': ['limits', 'interval', duration], 'sync.workers': ['limits', 'workers', number],
  'sync.batch': ['limits', 'batch', number], 'sync.budget': ['limits', 'budget', size],
  'sync.maxFile': ['limits', 'maxFile', size], 'sync.deadline': ['limits', 'deadline', duration],
  'storage.max': ['limits', 'storageMax', size], 'storage.minFree': ['limits', 'minFree', size],
  'resources.memory': ['limits', 'memory', s => s], 'resources.cores': ['limits', 'cores', number],
  'organizations.max': ['limits', 'followLimit', number], 'frontend.enabled': ['frontend', 'enabled', bool],
  'frontend.keep': ['frontend', 'keep', number], 'frontend.maxBytes': ['limits', 'frontendLimit', size],
  'retention.mode': ['retention', 'mode', s => s], 'retention.grace': ['retention', 'grace', duration],
  'metrics.path': [null, 'metrics', s => s], 'metrics.organizations': [null, 'metricsOrganizations', bool],
}
export function setConfig(config, name, value) {
  if (!Object.hasOwn(settings, name)) throw Error('Unknown setting. Options: ' + Object.keys(settings).join(', '))
  const [group, field, parse] = settings[name]
  const next = structuredClone(validateConfig(config))
  ;(group ? next[group] : next)[field] = parse(value)
  return validateConfig(next)
}
export const limitsFor = c => c.limits ?? { ...defaults(c.pi ? 'pi3' : 'standard').limits }

// Exclusions are local operator decisions, never inferred from transient
// provider failure. Only an observed, currently failed reference can be added.
export function changeExclusions(config, { cids, reason, report, remove = false }) {
  const next = structuredClone(validateConfig(config))
  if (!Array.isArray(cids) || !cids.length || cids.some(cid => typeof cid !== 'string' || asCid(cid) !== cid))
    throw Error('Use exact CIDs from poa node status')
  const requested = new Set(cids)
  if (remove) {
    next.exclusions = next.exclusions.filter(e => !requested.has(e.cid))
  } else {
    if (!['unavailable', 'non-ipfs'].includes(reason)) throw Error('Use unavailable or non-ipfs as the exclusion reason')
    if (!report || report.inProgress || report.error || !Array.isArray(report.orgs) || report.orgs.some(o => o.error))
      throw Error('Run a successful inventory discovery before excluding references')
    const refs = new Set(report.orgs.flatMap(o => (o.files ?? []).map(f => f.cid)))
    const failed = new Set((report.failed ?? []).filter(f => Number.isSafeInteger(f.attempts) && f.attempts > 0).map(f => f.cid))
    if ([...requested].some(cid => !refs.has(cid) || !failed.has(cid)))
      throw Error('Only current references with exhausted provider attempts may be excluded')
    next.exclusions = next.exclusions.filter(e => !requested.has(e.cid))
    for (const cid of requested) next.exclusions.push({ cid, reason })
  }
  return validateConfig(next)
}
