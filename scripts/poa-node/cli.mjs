#!/usr/bin/env node
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { binary, daemonEnv, initRepo, kubo, load, profile, save, validateRepo } from './kubo.mjs'
import { resolveOrg } from './organizations.mjs'
import { freeBytes, key, summary, sync } from './sync.mjs'

const usage = `poa node init [--profile pi3]
poa node follow <name or chainId:organizationId>
poa node start                  Serve and sync hourly in the foreground
poa node sync [--dry-run|--wait|--retry-now]       Refresh once against a running node
poa node status                 Show followed identities and last refresh
poa node unfollow <chainId:organizationId>   Stop updates, retain existing pins`

const home = resolve(process.env.POA_HOME || join(homedir(), '.poa'))
const configFile = join(home, 'community.json')
const reportFile = join(home, 'community-status.json')
const client = kubo(home)
const readConfig = () => {
  const config = load(configFile)
  if (config.version !== 1 || typeof config.pi !== 'boolean' || !Array.isArray(config.follows)) throw Error('Invalid community node configuration')
  return config
}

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

async function refresh({ dryRun = false, retryNow = false, shutdown } = {}) {
  return exclusive('community-refresh', async () => {
    const config = readConfig()
    await client.ready()
    const previous = existsSync(reportFile) ? load(reportFile) : undefined
    const signal = shutdown && AbortSignal.any([shutdown, AbortSignal.timeout(12 * 60 * 1000)])
    const report = await sync({ config, client, previous, dryRun, retryNow, signal, free: () => freeBytes(home) })
    shutdown?.throwIfAborted()
    if (!dryRun) save(reportFile, report)
    console.log(report.at, dryRun ? 'Preview' : 'Sync')
    console.log(summary(report))
    return report
  })
}

async function run() {
  const { pi } = readConfig()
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
      // Put Kubo in its own process group so terminal Ctrl+C reaches it only once.
      daemon = spawn(binary(home), ['daemon', '--enable-gc', '--migrate=false'],
        { env: daemonEnv(home, pi), detached: true, stdio: ['ignore', 'inherit', 'inherit'] })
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
      try { await refresh({ shutdown: abort.signal }) } catch (err) { if (!abort.signal.aborted) console.error(err.message) }
      await delay(profile(pi).interval * 1000, null, { signal: abort.signal })
        .catch(err => { if (err.name !== 'AbortError') throw err })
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
    if (args.length && (args.length !== 2 || args[0] !== '--profile' || args[1] !== 'pi3')) throw Error(usage)
    return exclusive('community-refresh', async () => {
      const pi = args[1] === 'pi3'
      if (existsSync(configFile)) {
        validateRepo(home)
        if (args.length && readConfig().pi !== pi) throw Error('Profile is chosen at initialization')
      } else {
        initRepo(home, pi)
        save(configFile, { version: 1, pi, follows: [] })
      }
      console.log('Community node ready in ' + home)
    })
  }
  if (!existsSync(configFile)) throw Error('Run poa node init first')
  validateRepo(home)
  if ((action === 'follow' || action === 'unfollow') && args.length) {
    return exclusive('community-refresh', async () => {
      const config = readConfig()
      if (action === 'follow') {
        const { id, chainId, name } = await resolveOrg(args.join(' '))
        const org = { id, chainId, name }
        if (!config.follows.some(f => key(f) === key(org))) {
          if (config.follows.length >= 32) throw Error('Follow limit reached')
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
    if (report.orgs.some(org => org.error) || (!dry && !report.complete)) process.exitCode = 2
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
    console.log('Profile', config.pi ? 'pi3' : 'standard')
    for (const org of config.follows) console.log(org.name, key(org))
    try {
      await client.ready()
      console.log('Kubo online,', (await client.pins()).size, 'recursive pins in total')
    } catch { console.log('Kubo offline or unreachable') }
    if (existsSync(reportFile)) {
      const report = load(reportFile)
      console.log('Last sync', report.at)
      console.log(summary(report))
    }
    return
  }
  throw Error(usage)
}

main(process.argv.slice(2)).catch(err => {
  console.error(err.message)
  process.exitCode = 1
})
