import { randomUUID } from 'node:crypto'
import { chmodSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { asCid } from './cid.mjs'
import { canonicalRoot, isReleaseCid } from './frontend.mjs'

export function atomicText(path, contents) {
  const tmp = path + '.' + randomUUID()
  try {
    writeFileSync(tmp, contents, { flag: 'wx', mode: 0o640 })
    chmodSync(tmp, 0o644) // only numeric public metrics; exporter runs as another user
    renameSync(tmp, path)
  } finally { try { unlinkSync(tmp) } catch (e) { if (e.code !== 'ENOENT') throw e } }
}

// Ledger records only pins newly created by a successfully completed local operation.
// Unknown/unowned pins and renamed pins are never removed, even if a ledger is lost.
export async function retain({ config, client, previous, report, frontend, signal, dryRun = false, now = Date.now() }) {
  const ledger = {}
  for (const [cid, record] of Object.entries(previous?.owned ?? {})) {
    if ((!asCid(cid) && !isReleaseCid(cid)) || !['org', 'frontend'].includes(record?.kind) || (record.kind === 'frontend' && !isReleaseCid(cid)) ||
        !Number.isSafeInteger(record.added) || record.added < 0 || record.added > now) continue
    ledger[cid] = { kind: record.kind, added: record.added,
      ...(Number.isSafeInteger(record.absent) && record.absent >= record.added && record.absent <= now ? { absent: record.absent } : {}) }
  }
  for (const cid of report.newlyPinned ?? []) ledger[cid] ??= { kind: 'org', added: now }
  if (frontend?.newlyPinned) ledger[frontend.cid] ??= { kind: 'frontend', added: now }
  const refs = new Set(report.orgs.flatMap(o => (o.files ?? []).map(f => f.cid)))
  const releaseRefs = new Set([...refs].filter(isReleaseCid).map(canonicalRoot))
  const referenced = cid => refs.has(cid) || (isReleaseCid(cid) && releaseRefs.has(canonicalRoot(cid)))
  const removed = []
  // Never prune during incomplete authority/discovery, cancellation, or release failure.
  // A dry run never enters this function.
  if (signal?.aborted || report.orgs.some(o => o.error) || report.stopped === 'Sync deadline reached') return { owned: ledger, removed }
  for (const [cid, record] of Object.entries(ledger)) {
    if (record.kind !== 'org') continue
    if (referenced(cid)) delete record.absent
    else record.absent ??= now
  }
  const candidates = []
  if (config.retention.mode === 'current') {
    for (const [cid, r] of Object.entries(ledger)) {
      if (r.kind === 'org' && r.absent !== undefined && now - r.absent >= config.retention.grace * 1000 && !referenced(cid)) candidates.push(cid)
    }
  }
  if (config.frontend.enabled && frontend?.ok) {
    const releases = Object.entries(ledger).filter(([cid, r]) => r.kind === 'frontend' && canonicalRoot(cid) !== canonicalRoot(frontend.cid))
      .sort((a, b) => b[1].added - a[1].added)
    // The current release is always kept even if it pre-dates this ledger.
    for (const [cid] of releases.slice(config.frontend.keep - 1)) if (!referenced(cid)) candidates.push(cid)
  }
  if (!candidates.length) return { owned: ledger, removed }
  const named = await client.namedPins()
  for (const cid of candidates) {
    signal?.throwIfAborted()
    const name = ledger[cid].kind === 'org' ? 'poa-community' : 'poa-frontend'
    if (named[cid]?.Type !== 'recursive' || named[cid]?.Name !== name) continue
    // Re-check in the RPC wrapper immediately prior to removal.
    if (dryRun) { removed.push(cid); continue }
    if (await client.removeOwned(cid, name, { signal })) { delete ledger[cid]; removed.push(cid) }
  }
  return { owned: ledger, removed }
}

export function metrics(report) {
  const n = v => Number.isFinite(v) && v >= 0 ? v : 0
  const fields = {
    last_attempt_timestamp_seconds: Date.parse(report.at) / 1000,
    last_success_timestamp_seconds: Date.parse(report.lastSuccess ?? '') / 1000,
    complete: report.complete ? 1 : 0,
    organizations: report.orgs?.length,
    organization_errors: report.orgs?.filter(o => o.error).length,
    referenced_files: report.total, remaining_files: report.remaining,
    added_files: report.added, imported_bytes: report.bytes, deferred_files: report.deferred,
    frontend_enabled: report.frontend?.enabled ? 1 : 0,
    frontend_ok: report.frontend?.ok ? 1 : 0,
    frontend_imported_bytes: report.frontend?.bytes,
    owned_pins: Object.keys(report.owned ?? {}).length,
    repo_bytes: report.repoBytes, disk_free_bytes: report.diskFree,
  }
  return Object.entries(fields).map(([k, v]) => 'poa_community_' + k + ' ' + n(v)).join('\n') + '\n'
}
