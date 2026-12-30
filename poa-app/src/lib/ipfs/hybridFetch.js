import { getVerifiedFetch } from '@/lib/ipfs/heliaClient';
import { recordOutcome } from '@/lib/ipfs/ipfsMetrics';
import { ImageTooLargeError, readCappedBytes } from '@/lib/ipfs/imageBytes';
import { gatewayOrigin, isValidIpfsCid, legacyRoot, warmLegacyLeaf } from '@/lib/ipfs/integrity';

const HEDGE_DELAY_MS = 400;
// After a confirmed cache miss, allow a fast block request (~100 ms in
// browser replays) to finish before also asking for the whole file.
const CACHE_MISS_GRACE_MS = 150;
// If a worker still wins an accelerated race, avoid repeatedly issuing
// redundant requests during the same burst of reads. No CIDs are stored.
const WORKER_PREFERENCE_MS = 30_000;
const preferWorkerUntil = new WeakMap();
const MAX_ACTIVE = 2;
const MIRROR_FIRST_BYTE_MS = 8000;
const IDLE_TIMEOUT_MS = 2500;
const FETCH_TIMEOUT_MS = 20000;
const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;
const GRAPH_CAT = 'https://api.thegraph.com/ipfs/api/v0/cat';

// One tab-local observation, independent of the worker and content being read.
const GRAPH_COOLDOWN_MS = 15_000;
const GRAPH_ORIGIN = new URL(GRAPH_CAT).origin;
let graphCooldownUntil = 0;

function constrainedConnection() {
  const connection = globalThis.navigator?.connection;
  return connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType);
}

function preferMirror() {
  return performance.now() < graphCooldownUntil && !constrainedConnection();
}

class GatewayHttpError extends Error {
  constructor(status) {
    super(`IPFS gateway returned HTTP ${status}`);
    this.unavailable = status === 429 || (status >= 500 && status < 600);
  }
}

async function fileFetch(url, cid, signal, maxBytes, onBytes) {
  warmLegacyLeaf();
  const res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (res.status !== 200) {
    void res.body?.cancel().catch(() => {});
    throw new GatewayHttpError(res.status);
  }
  const bytes = await readCappedBytes(res, maxBytes, onBytes);
  if (await legacyRoot(bytes, signal) !== cid) throw new Error('IPFS file integrity check failed');
  return bytes;
}

// Start the next source on a timer or immediately on failure. A failed
// integrity check disqualifies only that response, never another in-flight leg.
export async function hybridFetchBytes(cid, { maxBytes = DEFAULT_MAX_BYTES, signal } = {}) {
  if (!isValidIpfsCid(cid)) throw new TypeError('Invalid IPFS reference');
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0) throw new RangeError('Invalid IPFS byte limit');
  signal?.throwIfAborted();

  const legacy = cid.startsWith('Qm') && !cid.includes('/');
  let worker;
  const sources = [
    ['worker', async (signal, onBytes, onCacheMiss) => {
      const { verifiedFetch } = await getVerifiedFetch();
      signal.throwIfAborted();
      if (!verifiedFetch) throw new Error('IPFS worker unavailable');
      worker = verifiedFetch;
      const res = await verifiedFetch(`ipfs://${cid}`, {
        signal, maxBytes, onBytes, onCacheMiss, redirect: 'error', supportWebRedirects: false, supportDirectoryIndexes: false,
      });
      if (res.status !== 200) throw new Error('Verified IPFS retrieval failed');
      return readCappedBytes(res, maxBytes, onBytes);
    }],
  ];
  const configured = gatewayOrigin();
  const fileMirror = legacy ? gatewayOrigin(process.env.NEXT_PUBLIC_IPFS_FILE_MIRROR || '') : null;
  const pinata = 'https://gateway.pinata.cloud';
  const trustless = 'https://trustless-gateway.link';
  const publicGateways = ['https://ipfs.io', 'https://dweb.link'];
  const rawOrigins = new Set([configured, trustless, pinata, ...publicGateways]);
  if (legacy) {
    // Static exports have whole files only. Never advertise their origin to
    // Helia or ask them for raw blocks, paths, or other CID layouts.
    const fileOrigins = new Set([fileMirror, GRAPH_ORIGIN, configured, pinata, ...publicGateways]);
    for (const origin of fileOrigins) {
      if (!origin || origin === trustless) continue;
      const graph = origin === GRAPH_ORIGIN;
      const url = graph ? `${GRAPH_CAT}?arg=${cid}` : `${origin}/ipfs/${cid}`;
      sources.push([graph ? 'graph' : 'gateway', (signal, onBytes) => fileFetch(url, cid, signal, maxBytes, onBytes), origin]);
    }
  }
  for (const origin of rawOrigins) {
    if (!origin) continue;
    sources.push(['gateway', async (signal, onBytes) => {
      const { rawGateway } = await import('@/lib/ipfs/rawGateway');
      return rawGateway(origin, cid, signal, maxBytes, onBytes);
    }, origin]);
  }

  return new Promise((resolve, reject) => {
    const active = new Map();
    const activeOrigins = new Set();
    let hedge;
    let earlyHedge;
    let racedEarly = false;
    let triedMirror = false;
    let graphWaitingSince;
    let settled = false;
    let failure;
    const deadline = setTimeout(() => finish(new DOMException('IPFS retrieval timed out', 'TimeoutError')), FETCH_TIMEOUT_MS);
    const cancel = () => finish(signal.reason);
    signal?.addEventListener('abort', cancel, { once: true });

    function finish(error, source, bytes) {
      if (settled) return;
      settled = true;
      clearTimeout(hedge);
      clearTimeout(earlyHedge);
      clearTimeout(deadline);
      signal?.removeEventListener('abort', cancel);
      for (const [controller, timer] of active) {
        clearTimeout(timer);
        controller.abort();
      }
      active.clear();
      // A worker can time out first. A verified mirror can then finish just
      // before Graph's own timeout. Learn from that prolonged wait too, but
      // never from normal cancellation or a response already streaming.
      if (source === 'gateway' && graphWaitingSince != null && !constrainedConnection() &&
          performance.now() - graphWaitingSince >= IDLE_TIMEOUT_MS - HEDGE_DELAY_MS) {
        graphCooldownUntil = performance.now() + GRAPH_COOLDOWN_MS;
      }
      if (source === 'worker' && racedEarly) {
        preferWorkerUntil.set(worker, performance.now() + WORKER_PREFERENCE_MS);
      }
      recordOutcome(source || 'failure');
      if (source) resolve(bytes);
      else reject(error);
    }

    async function startNext() {
      clearTimeout(hedge);
      clearTimeout(earlyHedge);
      if (settled || active.size >= MAX_ACTIVE) return;
      if (!sources.length) {
        if (!active.size) finish(failure);
        return;
      }
      // Keep the other slot available for independent routes. Retry a mirror
      // as raw blocks only after its file request fails or stalls.
      const available = ([, , origin]) => !activeOrigins.has(origin);
      let index = sources.findIndex(available);
      if (index < 0) return;
      // Promote just one independent file mirror. Graph remains next in
      // line if that mirror fails or needs a hedge.
      if (!triedMirror && sources[index][0] === 'graph' && preferMirror()) {
        const mirrorIndex = sources.findIndex(leg => leg[0] === 'gateway' && available(leg));
        if (mirrorIndex >= 0) index = mirrorIndex;
      }
      const [[source, read, origin]] = sources.splice(index, 1);
      if (source === 'gateway') triedMirror = true;
      const isMirror = source === 'gateway' && (origin === pinata || origin === configured || origin === fileMirror);
      const learnGraphHealth = source === 'graph' && !constrainedConnection();
      const startedAt = performance.now();
      if (learnGraphHealth) graphWaitingSince = startedAt;
      if (origin) activeOrigins.add(origin);
      const controller = new AbortController();
      // Expire even an unresponsive worker startup or fetch that ignores abort.
      // A late result must never win or free another slot.
      function fail(error, firstByteTimeout = false) {
        if (!active.has(controller)) return;
        if (source === 'graph') graphWaitingSince = undefined;
        if (learnGraphHealth && !constrainedConnection() &&
            (firstByteTimeout || (error instanceof GatewayHttpError && error.unavailable))) {
          graphCooldownUntil = performance.now() + GRAPH_COOLDOWN_MS;
        }
        clearTimeout(active.get(controller));
        active.delete(controller);
        activeOrigins.delete(origin);
        // Once a mirror has spent a full idle window, give independent routes
        // priority over its raw retry, even if it eventually returned an error.
        if (isMirror && performance.now() - startedAt >= IDLE_TIMEOUT_MS) {
          const retry = sources.findIndex(([, , candidate]) => candidate === origin);
          if (retry >= 0) sources.push(...sources.splice(retry, 1));
        }
        controller.abort();
        if (!failure || error instanceof ImageTooLargeError ||
            (source !== 'worker' && !(failure instanceof ImageTooLargeError))) failure = error;
        void startNext();
      }
      function armTimeout(ms) {
        if (controller.signal.aborted) return;
        clearTimeout(active.get(controller));
        active.set(controller, setTimeout(() => {
          fail(new DOMException('IPFS source stalled', 'TimeoutError'), !receivedBytes);
        }, ms));
      }
      // Keep the original timer as a backstop for slow startup, unsupported
      // workers and stalled streams. Only shorten the first worker → file
      // race. A miss is a timing hint, never proof of download progress.
      let receivedBytes = false;
      const onCacheMiss = () => {
        if (!legacy || receivedBytes || controller.signal.aborted || active.size !== 1 || earlyHedge != null) return;
        if (constrainedConnection()) return;
        earlyHedge = setTimeout(() => {
          // A concurrent read may have completed while this one was waiting.
          if (!preferMirror() && performance.now() < (preferWorkerUntil.get(worker) ?? 0)) return;
          racedEarly = true;
          void startNext();
        }, CACHE_MISS_GRACE_MS);
      };
      const onBytes = () => {
        if (source === 'graph') graphWaitingSince = undefined;
        if (!receivedBytes && earlyHedge != null) clearTimeout(earlyHedge);
        receivedBytes = true;
        armTimeout(IDLE_TIMEOUT_MS);
      };
      // Cold mirrors can take over seven seconds to deliver the first byte.
      // After that, only actual progress renews the shorter idle window.
      armTimeout(isMirror ? MIRROR_FIRST_BYTE_MS : IDLE_TIMEOUT_MS);
      if (sources.length && active.size < MAX_ACTIVE) hedge = setTimeout(startNext, HEDGE_DELAY_MS);
      try {
        const bytes = await read(controller.signal, onBytes, onCacheMiss);
        if (controller.signal.aborted) return;
        if (source === 'graph') graphCooldownUntil = 0;
        finish(null, source, bytes);
      } catch (error) {
        fail(error);
      }
    }
    void startNext();
  });
}
