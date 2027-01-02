import { statfsSync } from 'node:fs'
import { asCid } from './cid.mjs'
import { discoverFollows } from './inventory.mjs'
import { retrieve } from './retrieve.mjs'
import { MiB } from './kubo.mjs'
import { limitsFor } from './config.mjs'

export const key = org => org.chainId + ':' + org.id

export function freeBytes(home) {
  const { bavail, bsize } = statfsSync(home)
  return bavail * bsize
}

const overhead = 128 * 1024
const hour = 60 * 60 * 1000
const retryDelays = [hour, 2 * hour, 4 * hour]
// Only fixed provider names and bounded, locally generated reasons enter the
// report. Never record gateway response bodies or arbitrary remote messages.
function diagnostics(value) {
  return Array.isArray(value) ? value.filter(v => typeof v === 'string' && /^(The Graph|Pinata) (HTTP [1-5][0-9]{2}|timed out|failed|CID mismatch|unexpected HTTP response|invalid or excessive content length|file exceeds byte limit|content length mismatch)$/.test(v)).slice(0, 2) : []
}

function headroom({ RepoSize, StorageMax }, target) {
  if (![RepoSize, StorageMax].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Invalid Kubo capacity')
  return Math.floor(Math.min(target ?? StorageMax, StorageMax) * 0.9) - RepoSize
}

// Only the current, authorized, unpinned inventory can supply work. Previous
// reports supply timing hints, never CIDs, and old reports have no retryAt.
function schedule(missing, previous, started, retryNow) {
  const unpinned = new Set(missing)
  const failures = new Map()
  const due = []
  let deferred = 0
  for (const prior of Array.isArray(previous?.failed) ? previous.failed : []) {
    if (!unpinned.has(prior?.cid) || failures.has(prior.cid)) continue
    const { cid, reason, attempts, retryAt } = prior
    const retry = typeof retryAt === 'string' ? Date.parse(retryAt) : NaN
    // Ignore invalid timestamps and clock jumps beyond the maximum delay.
    const valid = Number.isSafeInteger(attempts) && attempts > 0 && Number.isFinite(retry) &&
      retry <= started + retryDelays.at(-1)
    const providers = diagnostics(prior.providers)
    const record = { cid, reason, ...(providers.length ? { providers } : {}) }
    failures.set(cid, valid ? { ...record, attempts, retryAt } : record)
    if (!retryNow && valid && retry > started) deferred++
    else due.push(cid)
  }
  const fresh = missing.filter(cid => !failures.has(cid))
  const cursor = fresh.indexOf(previous?.resume)
  if (cursor > 0) fresh.push(...fresh.splice(0, cursor))
  // If the previous batch was filled by new files, give one overdue root a
  // turn even under a continuous stream of new files and a one-file budget.
  const reserved = due.length > 0 && fresh.length > 0 && previous?.retryFirst === true
  if (reserved) fresh.unshift(due.shift())
  return { failures, deferred, order: fresh.concat(due), boundary: fresh.length, reserved }
}

export async function sync({ config, client, free, previous, dryRun = false, inventory, fetchFile = retrieve,
  retryNow = false, clock = Date.now, limits = config.limits ?? { ...limitsFor(config), storageMax: undefined }, signal = AbortSignal.timeout(12 * 60 * 1000) }) {
  const started = clock()
  const maxFile = limits.maxFile ?? 8 * MiB
  const reserve = limits.minFree ?? 1024 * MiB
  const pins = await client.pins()
  const direct = client.directPins ? await client.directPins() : new Set()
  let ceiling = headroom(await client.stats(), limits.storageMax)
  const orgs = []
  let entries = 0
  for await (const { org, files, error } of discoverFollows(config.follows, { inventory, signal, parallelChains: config.profile ? config.profile !== 'pi3' : !config.pi })) {
    try {
      if (error) throw error
      if (entries + files.length > 10000 || files.some(f => !f.cid || asCid(f.cid) !== f.cid)) throw Error('Invalid inventory')
      entries += files.length
      orgs.push({ ...org, files })
    } catch (error) {
      // Never fetch from a previous inventory on an unverified or failed lookup.
      orgs.push({ ...org, error: error.message })
    }
  }
  const roots = new Set(orgs.flatMap(org => org.error ? [] : org.files.map(f => f.cid)))
  const missing = [...roots].filter(cid => !pins.has(cid))
  const exclusionPolicy = new Map((config.exclusions ?? []).map(e => [e.cid, e.reason]))
  const excludedMissing = new Set(missing.filter(cid => exclusionPolicy.has(cid)))
  const normal = schedule(missing.filter(cid => !excludedMissing.has(cid)), previous, started, retryNow)
  const { failures, deferred, order, boundary, reserved: retryFirst } = normal
  // An explicit exclusion is not a retry policy. Retain the historical
  // diagnostic only, with no due time, including on --retry-now.
  for (const prior of Array.isArray(previous?.failed) ? previous.failed : []) {
    if (!excludedMissing.has(prior?.cid) || failures.has(prior.cid)) continue
    const providers = diagnostics(prior.providers)
    failures.set(prior.cid, { cid: prior.cid, reason: prior.reason,
      ...(providers.length ? { providers } : {}),
      ...(Number.isSafeInteger(prior.attempts) && prior.attempts > 0 ? { attempts: prior.attempts } : {}) })
  }
  const queue = dryRun ? [] : order.slice(0, limits.batch)
  const fallback = []
  const firstFailures = new Map()
  let second = 0
  let added = 0
  const newlyPinned = []
  let bytes = 0
  let chargedBytes = 0
  let chargedFiles = 0
  let active = 0
  let next = 0
  let stopped
  async function worker() {
    while ((next < queue.length || second < fallback.length) && !stopped) {
      if (signal.aborted) { stopped = 'Sync deadline reached'; break }
      // Reserve enough for the largest next file before starting its request.
      const demand = chargedBytes + (active + 1) * maxFile
      if (demand > limits.budget || demand + (chargedFiles + active + 1) * overhead > ceiling ||
          free() < reserve + (active + 1) * (maxFile + overhead)) {
        if (!active) stopped = 'Storage or per-sync budget reached'
        break
      }
      // Try the fallback for new content before spending time on old misses.
      // If the primary provider is down, a large first pass can consume the
      // entire deadline. Bound its outstanding misses and drain overdue
      // retries immediately so short runs cannot keep skipping their fallback.
      const pending = fallback.length - second
      const retry = pending > 0 && (next === boundary || next === queue.length || pending >= 64 ||
        failures.has(fallback[second]))
      const stage = retry ? 'fallback' : 'first'
      const cid = retry ? fallback[second++] : queue[next++]
      let unavailable = false
      let triedPeer = false
      let verifierError
      let providers = firstFailures.get(cid) ?? []
      firstFailures.delete(cid)
      active++
      try {
        let verified
        const limit = cid.startsWith('b') ? MiB : maxFile
        const verify = async (b, { signal: attempt = signal } = {}) => {
          attempt.throwIfAborted()
          if (!Buffer.isBuffer(b) || b.length > limit) return false
          try {
            if (!await client.verify(cid, b, { signal: attempt })) return false
          } catch (error) {
            // An expired gateway attempt may still use the fallback.
            attempt.throwIfAborted()
            // retrieve() wraps provider failures. Preserve local exceptions.
            verifierError = error instanceof Error ? error : Error('Local verification failed')
            throw verifierError
          }
          attempt.throwIfAborted()
          verified = b
          return true
        }
        let data
        try {
          data = await fetchFile(cid, { signal, limit, verify, stage })
        } catch (gatewayError) {
          if (verifierError) throw verifierError
          if (signal.aborted) throw gatewayError
          providers = diagnostics([...providers, ...diagnostics(gatewayError.providerFailures)])
          if (stage === 'first') {
            firstFailures.set(cid, providers)
            fallback.push(cid)
            continue
          }
          unavailable = true
          if (!client.peerFile) throw gatewayError
          triedPeer = true
          data = await client.peerFile(cid, { signal })
          signal.throwIfAborted()
          if (!await verify(data)) throw Error('Peer returned a different file')
          unavailable = false
        }
        if (!Buffer.isBuffer(data) || data !== verified) throw Error('Unverified file')
        signal.throwIfAborted()
        if (free() < reserve + active * (maxFile + overhead)) throw Error('Disk reserve reached')
        // Keep the full reservation until pin settles. A failed read-back or
        // pin confirmation may still leave the imported blocks in Kubo.
        try {
          await client.pin(cid, data, { signal })
        } finally {
          chargedBytes += data.length
          chargedFiles++
        }
        bytes += data.length
        added++
        pins.add(cid)
        if (!direct.has(cid)) newlyPinned.push(cid)
        failures.delete(cid)
      } catch (error) {
        const failure = { cid, reason: error.message, ...(providers.length && !verifierError ? { providers } : {}) }
        // Back off only after exhausting providers, never for local storage
        // errors, interrupted transfers, or verification and pin failures.
        if (unavailable && !verifierError && !signal.aborted) {
          const attempts = (failures.get(cid)?.attempts ?? 0) + 1
          const delay = retryDelays[Math.min(attempts, retryDelays.length) - 1]
          Object.assign(failure, { attempts, retryAt: new Date(started + delay).toISOString() })
        }
        // Put attempted failures behind all unattempted ones for the next pass.
        failures.delete(cid)
        failures.set(cid, failure)
        // Kubo may cache a peer block even when its file is rejected. Recheck
        // capacity before this worker starts more requests. Never loosen the
        // ceiling or forget reservations made while the sample was in flight.
        if (triedPeer && !signal.aborted && (next < queue.length || second < fallback.length)) {
          const charged = chargedBytes + chargedFiles * overhead
          try {
            ceiling = Math.min(ceiling, charged + headroom(await client.stats(), limits.storageMax))
          } catch {
            stopped = 'Could not refresh Kubo capacity'
          }
        }
      } finally {
        active--
      }
    }
  }
  await Promise.all(Array.from({ length: limits.workers }, worker))
  const remaining = missing.length - added
  if (signal.aborted && remaining) stopped ??= 'Sync deadline reached'
  const exclusions = missing.filter(cid => exclusionPolicy.has(cid) && !pins.has(cid))
    .map(cid => ({ cid, reason: exclusionPolicy.get(cid) }))
  const excludedRoots = new Set(exclusions.map(e => e.cid))
  const resolvedExclusions = [...exclusionPolicy.keys()].filter(cid => roots.has(cid) && pins.has(cid))
  for (const org of orgs) {
    if (org.files) {
      org.pinned = org.files.filter(f => pins.has(f.cid)).length
      org.excluded = org.files.filter(f => excludedRoots.has(f.cid)).length
      org.eligible = org.files.length - org.excluded
      org.outstanding = org.eligible - org.pinned
    }
  }
  const resume = order[next] ?? fallback[second]
  const retryPending = !retryFirst && next <= boundary && boundary < order.length
  return { at: new Date(clock()).toISOString(), newlyPinned, orgs, total: roots.size, remaining, added, bytes,
    eligible: roots.size - exclusions.length, outstanding: remaining - exclusions.length, exclusions, resolvedExclusions,
    failed: [...failures.values()], deferred, outstandingDeferred: normal.deferred,
    stopped, resume, retryFirst: retryPending, complete: remaining === exclusions.length && orgs.every(org => !org.error) }
}

export function summary(report) {
  const excluded = report.exclusions ?? []
  const excludedRoots = new Set(excluded.map(e => e.cid))
  const eligible = report.eligible ?? report.total
  const lines = report.orgs.map(org => org.name + '  ' + (org.error ?? (org.pinned + '/' + (org.eligible ?? org.files.length) + ' eligible pinned' +
    (org.excluded ? ' (' + org.excluded + ' excluded)' : ''))))
  lines.push((report.total - report.remaining) + '/' + eligible + ' eligible unique files pinned, ' +
    report.added + ' new, ' + report.bytes + ' bytes downloaded and pinned.')
  if (report.stopped) lines.push(report.stopped)
  const pending = (report.failed ?? []).filter(f => !excludedRoots.has(f.cid))
  if (pending.length) {
    const retry = pending.map(f => f.retryAt).filter(Boolean).sort()[0]
    lines.push(pending.length + ' outstanding failures, ' + (report.outstandingDeferred ?? report.deferred ?? 0) + ' deferred.' +
      (retry ? ' Earliest retry window ' + retry + '.' : ' Pending retry.'))
  }
  if (excluded.length) lines.push(excluded.length + ' excluded (non-blocking); raw coverage ' +
    (report.total - report.remaining) + '/' + report.total + '. Excluded references are not retried.')
  lines.push(report.complete ? 'Sync complete' : 'Sync incomplete')
  return lines.join('\n')
}
