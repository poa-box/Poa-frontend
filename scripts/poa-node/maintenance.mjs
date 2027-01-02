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

// Telemetry failures must never make a successful sync incomplete. This is a
// local-only snapshot, capped by both the RPC limit and the refresh deadline.
export async function collectTelemetry({ report, client, signal }) {
  delete report.pinStorage
  delete report.pinStorageError
  delete report.network
  for (const org of report.orgs ?? []) delete org.pinnedRootDagBytes
  const scoped = ms => signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms)
  try {
    const { byRoot, ...storage } = await client.pinStats({ signal: scoped(20000) })
    report.pinStorage = { ...storage, at: new Date().toISOString() }
    for (const org of report.orgs ?? []) {
      if (org.error || !Array.isArray(org.files)) continue
      const roots = [...new Set(org.files.map(f => f.cid))].filter(cid => byRoot.has(cid))
      // This is a sum of root DAG sizes, not a cross-root deduplicated total.
      if (roots.length === org.pinned) org.pinnedRootDagBytes = roots.reduce((sum, root) => sum + byRoot.get(root), 0)
    }
  } catch (error) {
    delete report.pinStorage
    // Keep a useful local diagnostic without storing untrusted RPC bodies.
    const known = new Set(['Incomplete pin measurement summary', 'Incomplete pin measurement roots', 'Inconsistent pin measurement sizes', 'Pin measurement root limit reached', 'Oversized Kubo response', 'Kubo failed dag/stat', 'Kubo failed pin/ls'])
    const reason = known.has(error?.message) ? error.message : ['AbortError', 'TimeoutError'].includes(error?.name) ? 'Measurement deadline or cancellation' : 'Local RPC failed'
    report.pinStorageError = 'Local pin measurement unavailable: ' + reason
  }
  try { report.network = await client.networkStats({ signal: scoped(5000) }) } catch { /* optional */ }
}

// Export only the operational settings, not the full config (paths, org IDs,
// and excluded CID lists are deliberately not part of this public snapshot).
// The schedule uses the actual automatic refresh completion time; a manual
// refresh or a config change must not reset that anchor.
export function applyConfiguration(report, config, { automatic = false, previous = report, now = Date.now() } = {}) {
  const l = config.limits
  const anchor = automatic ? now : previous?.automaticFinishedAtMs
  report.storageTarget = l.storageMax
  report.syncInterval = l.interval
  report.configuration = {
    profile: { pi3: 1, standard: 2, server: 3 }[config.profile],
    workers: l.workers, cores: l.cores, memoryBytes: Number(l.memory.slice(0, -3)) * 1024 * 1024,
    batch: l.batch, budgetBytes: l.budget, maxFileBytes: l.maxFile, deadlineSeconds: l.deadline,
    minFreeBytes: l.minFree, maxOrganizations: l.followLimit, frontendLimitBytes: l.frontendLimit,
    frontendKeep: config.frontend.keep, retentionMode: config.retention.mode === 'current' ? 1 : 0,
    retentionGraceSeconds: config.retention.grace, organizationMetrics: config.metricsOrganizations ? 1 : 0,
  }
  if (Number.isSafeInteger(anchor) && anchor > 0 && Number.isSafeInteger(anchor + l.interval * 1000)) {
    report.automaticFinishedAtMs = anchor
    report.nextAutomaticRefetchAtMs = anchor + l.interval * 1000
  } else {
    delete report.automaticFinishedAtMs
    delete report.nextAutomaticRefetchAtMs
  }
  return report
}

export function metrics(report, { organizations = false } = {}) {
  const n = v => Number.isFinite(v) && v >= 0 ? v : 0
  const excluded = new Set((report.exclusions ?? []).map(e => e.cid))
  const pendingFailures = (report.failed ?? []).filter(f => !excluded.has(f.cid))
  const nextRetry = failures => Math.min(...failures.map(f => Date.parse(f.retryAt)).filter(Number.isFinite)) / 1000
  const fields = {
    last_attempt_timestamp_seconds: Date.parse(report.at) / 1000,
    last_success_timestamp_seconds: Date.parse(report.lastSuccess ?? '') / 1000,
    complete: report.complete ? 1 : 0,
    organizations: report.orgs?.length,
    organization_errors: report.orgs?.filter(o => o.error).length,
    referenced_files: report.total, remaining_files: report.remaining,
    eligible_files: report.eligible ?? report.total, outstanding_files: report.outstanding ?? report.remaining,
    excluded_files: excluded.size, outstanding_failed_files: pendingFailures.length,
    outstanding_deferred_files: report.outstandingDeferred ?? report.deferred,
    next_outstanding_retry_timestamp_seconds: nextRetry(pendingFailures),
    added_files: report.added, imported_bytes: report.bytes, deferred_files: report.deferred,
    frontend_enabled: report.frontend?.enabled ? 1 : 0,
    frontend_ok: report.frontend?.ok ? 1 : 0,
    frontend_imported_bytes: report.frontend?.bytes,
    owned_pins: Object.keys(report.owned ?? {}).length,
    repo_bytes: report.repoBytes, disk_free_bytes: report.diskFree,
    storage_target_bytes: report.storageTarget, sync_interval_seconds: report.syncInterval,
    sync_error: report.error ? 1 : 0, discovery_ok: !report.error && !report.orgs?.some(o => o.error) ? 1 : 0,
    failed_files: report.failed?.length, next_retry_timestamp_seconds: nextRetry(pendingFailures),
    pin_measurement_ok: report.pinStorage ? 1 : 0,
  }
  if (Number.isSafeInteger(report.nextAutomaticRefetchAtMs) && report.nextAutomaticRefetchAtMs > 0) {
    fields.next_automatic_refetch_timestamp_seconds = report.nextAutomaticRefetchAtMs / 1000
    fields.last_automatic_finish_timestamp_seconds = report.automaticFinishedAtMs / 1000
  }
  if (report.configuration) {
    const c = report.configuration
    Object.assign(fields, {
      config_profile: c.profile, config_sync_workers: c.workers, config_cpu_cores: c.cores,
      config_memory_target_bytes: c.memoryBytes, config_batch_files: c.batch,
      config_download_budget_bytes: c.budgetBytes, config_max_file_bytes: c.maxFileBytes,
      config_sync_deadline_seconds: c.deadlineSeconds, config_min_free_bytes: c.minFreeBytes,
      config_max_organizations: c.maxOrganizations, config_frontend_limit_bytes: c.frontendLimitBytes,
      config_frontend_keep: c.frontendKeep, config_retention_mode: c.retentionMode,
      config_retention_grace_seconds: c.retentionGraceSeconds, config_organization_metrics: c.organizationMetrics,
    })
  }
  if (report.pinStorage) Object.assign(fields, {
    pinned_block_bytes: report.pinStorage.bytes, pinned_unique_blocks: report.pinStorage.blocks,
    pinned_shared_bytes: report.pinStorage.sharedBytes, recursive_pins: report.pinStorage.roots,
    direct_pins: report.pinStorage.directPins, pin_measurement_timestamp_seconds: Date.parse(report.pinStorage.at) / 1000,
  })
  if (report.network) Object.assign(fields, { connected_peers: report.network.peers,
    network_received_bytes_total: report.network.received, network_sent_bytes_total: report.network.sent })
  const lines = Object.entries(fields).map(([k, v]) => 'poa_community_' + k + ' ' + n(v))
  const providerCounts = new Map()
  const outstandingProviderCounts = new Map()
  const excludedProviderCounts = new Map()
  for (const failure of report.failed ?? []) for (const entry of Array.isArray(failure.providers) ? failure.providers : []) {
    if (typeof entry !== 'string') continue
    const match = /^(The Graph|Pinata) (.+)$/.exec(entry)
    if (!match) continue
    const [, name, reason] = match
    const provider = name === 'The Graph' ? 'graph' : 'pinata'
    const category = reason === 'HTTP 404' ? 'not_found' : reason === 'HTTP 429' ? 'rate_limited' : /^HTTP [1-5][0-9]{2}$/.test(reason) ? 'http_error' :
      reason === 'timed out' ? 'timeout' : reason === 'CID mismatch' ? 'cid_mismatch' : reason === 'failed' ? 'transport' : 'invalid_response'
    const label = `{provider="${provider}",reason="${category}"}`
    providerCounts.set(label, (providerCounts.get(label) ?? 0) + 1)
    const group = excluded.has(failure.cid) ? excludedProviderCounts : outstandingProviderCounts
    group.set(label, (group.get(label) ?? 0) + 1)
  }
  for (const [label, count] of providerCounts) lines.push(`poa_community_provider_failed_files${label} ${count}`)
  for (const [label, count] of outstandingProviderCounts) lines.push(`poa_community_outstanding_provider_failed_files${label} ${count}`)
  for (const [label, count] of excludedProviderCounts) lines.push(`poa_community_excluded_provider_failed_files${label} ${count}`)
  if (organizations) for (const org of report.orgs ?? []) {
    if (!Number.isSafeInteger(org.chainId) || !/^0x[0-9a-f]{64}$/i.test(org.id) || typeof org.name !== 'string') continue
    const escape = value => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')
    const label = `{chain_id="${org.chainId}",org_id="${org.id}",org="${escape(org.name)}"}`
    lines.push(`poa_community_org_discovery_error${label} ${org.error ? 1 : 0}`)
    if (!org.error && Array.isArray(org.files)) {
      lines.push(`poa_community_org_referenced_files${label} ${n(org.files.length)}`, `poa_community_org_pinned_files${label} ${n(org.pinned)}`)
      lines.push(`poa_community_org_eligible_files${label} ${n(org.eligible ?? org.files.length)}`,
        `poa_community_org_excluded_files${label} ${n(org.excluded)}`,
        `poa_community_org_outstanding_files${label} ${n(org.outstanding ?? org.files.length - org.pinned)}`)
      if (report.pinStorage && Number.isFinite(org.pinnedRootDagBytes)) lines.push(`poa_community_org_pinned_root_dag_bytes${label} ${n(org.pinnedRootDagBytes)}`)
    }
  }
  return lines.join('\n') + '\n'
}
