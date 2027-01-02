#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { applyStorageTarget, binary, daemonEnv, initRepo, kubo, load, save, validateRepo } from './kubo.mjs'
import { resolveOrg } from './organizations.mjs'
import { freeBytes, key, summary, sync } from './sync.mjs'
import { changeExclusions, defaults, profiles, setConfig, validateConfig } from './config.mjs'
import { syncFrontend } from './frontend.mjs'
import { applyConfiguration, atomicText, metrics, retain, collectTelemetry } from './maintenance.mjs'

const usage = `poa node init [--profile pi3|standard|server]
poa node follow <name or chainId:organizationId>
poa node start                  Serve and sync at configured interval in the foreground
poa node sync [--dry-run|--wait|--retry-now]       Refresh once against a running node
poa node config show | set <setting> <value>
poa node exclude <unavailable|non-ipfs> <CID> [CID ...]  Acknowledge a previously investigated miss
poa node include <CID> [CID ...]  Return excluded references to normal work
poa node status                 Show followed identities and last refresh
poa node unfollow <chainId:organizationId>   Stop updates, retain existing pins`

const home = resolve(process.env.POA_HOME || join(homedir(), '.poa'))
const configFile = join(home, 'community.json')
const reportFile = join(home, 'community-status.json')
const client = kubo(home)
const readConfig = () => validateConfig(load(configFile))

async function exclusive(name, fn) {
  if (process.platform === 'linux') {
    // Linux abstract Unix sockets disappear on exit, including after a Pi power loss.
    const lock = createServer(socket => socket.destroy())
    const digest = createHash('sha256').update(home).digest('hex')
    lock.listen('\0poa-' + name + '-' + digest)
    try {
      await once(lock, 'listening')
      return await fn()
    } finally { lock.close() }
  }
  const path = join(home, name + '.lock')
  if (existsSync(path)) {
    const pid = Number(readFileSync(path, 'utf8'))
    if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('Invalid lock ' + path)
    try {
      process.kill(pid, 0)
      throw Error(name + ' is already running')
    } catch (err) {
      if (err.code !== 'ESRCH') throw err
      unlinkSync(path)
    }
  }
  writeFileSync(path, String(process.pid), { flag: 'wx', mode: 0o600 })
  try { return await fn() } finally { unlinkSync(path) }
}

function publishReport(report, config) {
  save(reportFile, report)
  if (config.metrics) {
    try { atomicText(config.metrics, metrics(report, { organizations: config.metricsOrganizations })) }
    catch (error) { console.error('Metrics export:', error.message) }
  }
}

async function refresh({ dryRun = false, retryNow = false, shutdown, automatic = false } = {}) {
  return exclusive('community-refresh', async () => {
    const config = readConfig()
    const previous = existsSync(reportFile) ? load(reportFile) : undefined
    const deadline = AbortSignal.timeout(config.limits.deadline * 1000)
    const signal = shutdown ? AbortSignal.any([shutdown, deadline]) : deadline
    let report
    try {
      await client.ready()
      // Release sync runs first, giving large website updates a chance even
      // while many organization files are waiting. It has a separate budget.
      const frontend = dryRun ? undefined : await syncFrontend({ config, client, home, signal, free: () => freeBytes(home) })
      report = await sync({ config, client, previous, dryRun, retryNow, signal, free: () => freeBytes(home) })
      if (dryRun) {
        const preview = await retain({ config, client, previous, report, signal, dryRun: true })
        if (preview.removed.length) console.log('Would unpin after grace period:', preview.removed.join(', '))
      } else {
        report.frontend = frontend
        // Record progress before performing optional retention so a crash
        // cannot cause the next run to misidentify owned pins.
        report.owned = { ...previous?.owned }
        for (const cid of report.newlyPinned) report.owned[cid] = { kind: 'org', added: Date.now() }
        if (frontend?.newlyPinned) report.owned[frontend.cid] = { kind: 'frontend', added: Date.now() }
        report.complete = report.complete && (!frontend.enabled || frontend.ok)
        report.lastSuccess = report.complete ? report.at : previous?.lastSuccess
        // Once verified content is pinned, a future loss must count as pending.
        if (report.resolvedExclusions?.length) {
          const recovered = new Set(report.resolvedExclusions)
          config.exclusions = config.exclusions.filter(e => !recovered.has(e.cid))
          save(configFile, config)
        }
        applyConfiguration(report, config, { previous })
        save(reportFile, { ...report, inProgress: true, complete: false, lastSuccess: previous?.lastSuccess })
        Object.assign(report, await retain({ config, client, previous: report, report, frontend, signal }))
        report.diskFree = freeBytes(home)
        report.repoBytes = (await client.stats()).RepoSize
        if (config.metrics) await collectTelemetry({ report, client, signal })
      }
    } catch (error) {
      if (dryRun) throw error
      report = { ...(report ?? previous ?? { orgs: [], total: 0, remaining: 0, added: 0, bytes: 0, failed: [] }),
        at: new Date().toISOString(), complete: false, error: error.message,
        lastSuccess: previous?.lastSuccess }
      delete report.pinStorage
      delete report.network
    }
    if (!dryRun) {
      delete report.inProgress
      applyConfiguration(report, config, { automatic, previous })
      publishReport(report, config)
    }
    shutdown?.throwIfAborted()
    console.log(report.at, dryRun ? 'Preview' : 'Sync')
    console.log(summary(report))
    if (report.frontend?.enabled) console.log('Frontend:', report.frontend.ok ? report.frontend.cid : report.frontend.error)
    if (report.error) console.error(report.error)
    return report
  })
}

async function run() {
  const config = readConfig()
  const abort = new AbortController()
  let daemon
  let failure
  const stop = () => {
    if (abort.signal.aborted) return
    abort.abort()
    if (daemon && !daemon.killed) daemon.kill('SIGTERM')
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    if (process.env.POA_EXTERNAL_KUBO !== '1') {
      applyStorageTarget(home, config.limits.storageMax)
      // Put Kubo in its own process group so terminal Ctrl+C reaches it only once.
      daemon = spawn(binary(home), ['daemon', '--enable-gc', '--migrate=false'],
        { env: daemonEnv(home, config.limits), detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
      daemon.once('error', err => { failure = err; abort.abort() })
      daemon.once('exit', () => {
        if (!abort.signal.aborted) failure = Error('Kubo exited unexpectedly')
        abort.abort()
      })
    }
    for (let i = 0; i < 60 && !abort.signal.aborted; i++) {
      try { await client.ready(); break } catch {
        if (i === 59) throw Error('Kubo did not become ready')
        await delay(1000)
      }
    }
    while (!abort.signal.aborted) {
      let report
      try { report = await refresh({ shutdown: abort.signal, automatic: true }) }
      catch (err) {
        if (abort.signal.aborted) break
        console.error(err.message)
        // A concurrent manual refresh may own the lock. Do not reset the
        // published automatic schedule or silently skip a whole interval.
        await delay(10000, null, { signal: abort.signal }).catch(err => { if (err.name !== 'AbortError') throw err })
        continue
      }
      const finished = report.automaticFinishedAtMs
      while (!abort.signal.aborted) {
        const remaining = finished + readConfig().limits.interval * 1000 - Date.now()
        if (remaining <= 0) break
        await delay(Math.min(remaining, 10000), null, { signal: abort.signal })
          .catch(err => { if (err.name !== 'AbortError') throw err })
      }
    }
    if (failure) throw failure
  } finally { stop() }
}

async function main([topic, action, ...args]) {
  if ([topic, action].includes('--help') || !topic || (topic === 'node' && !action)) return console.log(usage)
  if (topic !== 'node') throw Error(usage)
  process.umask(0o077)
  if (action === 'init') mkdirSync(home, { recursive: true, mode: 0o700 })
  if (!existsSync(home) || realpathSync(home) !== home || statSync(home).uid !== process.getuid() ||
      (statSync(home).mode & 0o077) !== 0 || Buffer.byteLength(home + '/ipfs-api.sock') >= 104) {
    throw Error('Use a private, short POA_HOME directory owned by you. Run poa node init first.')
  }
  if (action === 'init') {
    if (args.length && (args.length !== 2 || args[0] !== '--profile' || !profiles.includes(args[1]))) throw Error(usage)
    return exclusive('community-refresh', async () => {
      const name = args[1] ?? 'standard'
      if (existsSync(configFile)) {
        validateRepo(home)
        if (args.length && readConfig().profile !== name) throw Error('Profile is chosen at initialization')
      } else {
        initRepo(home, name === 'pi3')
        const config = defaults(name)
        applyStorageTarget(home, config.limits.storageMax)
        save(configFile, config)
      }
      console.log('Community node ready in ' + home)
    })
  }
  if (!existsSync(configFile)) throw Error('Run poa node init first')
  validateRepo(home)
  if (action === 'config') {
    if (args.length === 1 && args[0] === 'show') return console.log(JSON.stringify(readConfig(), null, 2))
    if (args.length === 3 && args[0] === 'set') return exclusive('community-refresh', async () => {
      const current = readConfig()
      const next = setConfig(current, args[1], args[2])
      save(configFile, next)
      // Refresh visible configuration and recalculate the existing timer
      // immediately when settings are changed, without faking a sync.
      // If the metrics path has moved, the next real refresh handles it.
      if (existsSync(reportFile)) {
        try {
          const report = load(reportFile)
          if (!report.inProgress) {
            applyConfiguration(report, next)
            if (current.metrics === next.metrics) publishReport(report, next)
            else save(reportFile, report)
          }
        } catch (error) { console.error('Configuration metrics:', error.message) }
      }
      console.log('Saved', args[1], '— restart service for Kubo memory, CPU or storage target changes.')
    })
    throw Error(usage)
  }
  if (action === 'exclude' || action === 'include') {
    return exclusive('community-refresh', async () => {
      const remove = action === 'include'
      const cids = remove ? args : args.slice(1)
      const report = existsSync(reportFile) ? load(reportFile) : undefined
      const next = changeExclusions(readConfig(), { cids, reason: args[0], report, remove })
      save(configFile, next)
      console.log(remove ? 'Returned references to normal sync work.' : 'Recorded exclusions; raw coverage remains unchanged.')
      console.log('Run poa node sync to refresh the report and metrics.')
    })
  }
  if ((action === 'follow' || action === 'unfollow') && args.length) {
    return exclusive('community-refresh', async () => {
      const config = readConfig()
      if (action === 'follow') {
        const { id, chainId, name } = await resolveOrg(args.join(' '))
        const org = { id, chainId, name }
        if (!config.follows.some(f => key(f) === key(org))) {
          if (config.follows.length >= config.limits.followLimit) throw Error('Follow limit reached')
          config.follows.push(org)
          save(configFile, config)
        }
        console.log('Following', name, key(org))
      } else {
        const org = config.follows.find(f => key(f) === args.join(' '))
        if (!org) throw Error('Use an exact chainId:organizationId from poa node status')
        config.follows = config.follows.filter(f => f !== org)
        save(configFile, config)
        console.log('Stopped following', org.name, 'and kept existing pins')
      }
    })
  }
  if (action === 'sync' && (!args.length || args.length === 1 && ['--dry-run', '--wait', '--retry-now'].includes(args[0]))) {
    if (args[0] === '--wait') {
      // At login launchd can start the timer before the daemon has bound its API.
      for (let i = 0; i < 60; i++) {
        try { await client.ready(); break } catch { await delay(1000) }
      }
    }
    const dry = args[0] === '--dry-run'
    const report = await refresh({ dryRun: dry, retryNow: args[0] === '--retry-now' })
    if (report.error || report.orgs.some(org => org.error) || (!dry && !report.complete)) process.exitCode = 2
    return
  }
  if (args.length) throw Error(usage)
  if (action === 'start') {
    if (process.env.POA_EXTERNAL_KUBO !== '1') {
      const online = await client.ready().then(() => true, () => false)
      if (online) return console.log('Kubo is already running. Use poa node sync to refresh now.')
    }
    return exclusive('community-service', run)
  }
  if (action === 'status') {
    const config = readConfig()
    console.log('Profile', config.profile)
    for (const org of config.follows) console.log(org.name, key(org))
    try {
      await client.ready()
      console.log('Kubo online,', (await client.pins()).size, 'recursive pins in total')
    } catch { console.log('Kubo offline or unreachable') }
    if (existsSync(reportFile)) {
      const report = load(reportFile)
      console.log('Last sync', report.at)
      console.log('Refetch interval:', config.limits.interval, 'seconds')
      if (Number.isSafeInteger(report.automaticFinishedAtMs) && report.automaticFinishedAtMs > 0)
        console.log('Next planned automatic refetch:', new Date(report.automaticFinishedAtMs + config.limits.interval * 1000).toISOString())
      console.log(summary(report))
      if (report.pinStorage) console.log('Recursive pin storage:', report.pinStorage.bytes, 'bytes in', report.pinStorage.blocks, 'unique blocks')
      if (report.pinStorageError) console.log('Pin measurement:', report.pinStorageError)
      const excluded = new Map((report.exclusions ?? []).map(e => [e.cid, e.reason]))
      for (const [cid, reason] of excluded) console.log('Excluded ' + cid + ' (' + reason + ')')
      for (const failure of report.failed ?? []) {
        console.log((excluded.has(failure.cid) ? 'Excluded historical failure: ' : '') + failure.cid + ': ' + [...(failure.providers ?? []), failure.reason].join('; '))
      }
      if (report.error) console.log('Last attempt failed:', report.error)
      if (report.frontend?.enabled) console.log('Frontend:', report.frontend.ok ? report.frontend.cid : report.frontend.error)
    }
    return
  }
  throw Error(usage)
}

main(process.argv.slice(2)).catch(err => {
  console.error(err.message)
  process.exitCode = 1
})
