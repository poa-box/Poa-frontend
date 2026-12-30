import { hybridFetchBytes } from '@/lib/ipfs/hybridFetch';
import { isValidIpfsCid, legacyRoot } from '@/lib/ipfs/integrity';
import { recordOutcome } from '@/lib/ipfs/ipfsMetrics';
// Keep legacyRoot's single-leaf codec in the page bundle. A local hit must
// work offline even when no gateway has warmed the dynamic import yet.
import '@/lib/ipfs/legacyLeaf';

const NAME = 'poa-verified-files-v1';
const PREFIX = '/.poa-verified-files/v1/';
const MAX_BYTES = 256 * 1024; // One legacy UnixFS leaf.
const MAX_ENTRIES = 64; // FIFO, at most 16 MiB of file data per origin.
const READ_MS = 100;
const pendingWrites = new Set();

function storageKey(cid, maxBytes) {
  if (typeof window === 'undefined' || !Number.isSafeInteger(maxBytes) || maxBytes <= 0 ||
      typeof cid !== 'string' || !cid.startsWith('Qm') || cid.includes('/') || !isValidIpfsCid(cid)) return;
  try {
    const prefix = window.location.origin + PREFIX;
    const request = new Request(prefix + cid, { credentials: 'omit', referrerPolicy: 'no-referrer' });
    const storage = window.caches;
    if (storage) return { storage, prefix, request, cid };
  } catch {
    // Opaque origins and private browsing may deny even the getter.
  }
}

async function readLeaf(response, limit, signal) {
  if (response.status !== 200 || !response.body?.getReader) return null;
  const reader = response.body.getReader();
  const cancel = () => void reader.cancel().catch(() => {});
  signal.addEventListener('abort', cancel, { once: true });
  try {
    const declared = response.headers.get('content-length');
    if (declared !== null && Number(declared) > limit) return null;
    const bytes = new Uint8Array(limit);
    let size = 0;
    while (!signal.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        if (declared !== null && Number(declared) !== size) return null;
        return bytes.subarray(0, size);
      }
      if (!(value instanceof Uint8Array) || !value.length || size + value.length > limit) return null;
      bytes.set(value, size);
      size += value.length;
    }
  } catch {
    return null;
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
  }
}

async function lookup(cache, { request, cid }, limit, signal, locked = false) {
  signal.throwIfAborted();
  const response = await cache.match(request);
  if (!response || signal.aborted) return;
  const bytes = await readLeaf(response, limit, signal);
  signal.throwIfAborted();
  if (bytes && await legacyRoot(bytes, signal) === cid) return bytes;
  // A caller with a smaller budget may simply have encountered a valid
  // larger file. Never remove that file on the strength of its size.
  if (!bytes && limit < MAX_BYTES) return;
  if (!locked && window.navigator?.locks) {
    // A concurrent tab may have repaired this entry while we hashed it.
    // Recheck under the writer lock before deleting anything.
    return window.navigator.locks.request(NAME, { signal }, () =>
      lookup(cache, { request, cid }, limit, signal, true));
  }
  await cache.delete(request);
}

async function read(key, maxBytes) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      key.storage.open(NAME).then(cache => lookup(cache, key, Math.min(maxBytes, MAX_BYTES), controller.signal)),
      new Promise(resolve => {
        timer = setTimeout(() => {
          controller.abort();
          resolve();
        }, READ_MS);
      }),
    ]);
  } catch {
    // Denial, unavailable codecs and storage failures are ordinary misses.
  } finally {
    clearTimeout(timer);
  }
}

async function persist({ storage, prefix, request, cid }, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > MAX_BYTES ||
      pendingWrites.has(cid) || pendingWrites.size >= MAX_ENTRIES) return;
  pendingWrites.add(cid);
  try {
    // Cache Storage has no atomic count-and-put. Require an origin-wide
    // Web Lock for writes so even simultaneous tabs respect the cap.
    const locks = window.navigator.locks;
    if (!locks) return;
    const copy = new Uint8Array(bytes);
    if (await legacyRoot(copy) !== cid) return;
    const cache = await storage.open(NAME);
    await locks.request(NAME, async () => {
      const keys = (await cache.keys()).filter(key =>
        key.url.startsWith(prefix) && key.url !== request.url);
      while (keys.length >= MAX_ENTRIES) {
        if (!await cache.delete(keys.shift())) return;
      }
      await cache.put(request, new Response(copy));
    });
  } catch {
    // Best effort only, including quota errors and disabled storage.
  } finally {
    pendingWrites.delete(cid);
  }
}

// The provider already coalesces reads per CID and type. Run the same
// synchronous JSON/image checks on both paths before scheduling any write.
export async function fetchVerifiedFile(cid, maxBytes, consume) {
  const key = storageKey(cid, maxBytes);
  const hit = key && await read(key, maxBytes);
  if (hit) recordOutcome('fileCache');
  const bytes = hit || await hybridFetchBytes(cid, { maxBytes });
  const result = consume(bytes);
  if (key && !hit) void persist(key, bytes);
  return result;
}
