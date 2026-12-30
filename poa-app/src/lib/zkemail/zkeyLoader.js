// The configured manifest CID authenticates the ordered part CIDs, WASM CID and whole-key digest.
// The optional mirror uses the same UnixFS verification as the shared fallback.
import localforage from 'localforage';
import { isValidIpfsCid, legacyRoot } from '@/lib/ipfs/integrity';
import { readCappedBytes } from '@/lib/ipfs/imageBytes';
import { hybridFetchBytes } from '@/lib/ipfs/hybridFetch';

const CONCURRENCY = 6;
const ATTEMPTS = 3;
const PART_BYTES = 8 * 1024 * 1024;
const MAX_PARTS = 96;
const MAX_MANIFEST_BYTES = 64 * 1024;
const MAX_WASM_BYTES = 16 * 1024 * 1024;
const store = localforage.createInstance({ name: 'pop-zkey-cache', storeName: 'zkeys' });

function isRoot(value) {
  return typeof value === 'string' && !value.includes('/') && isValidIpfsCid(value);
}

// Existing deployments can specify an HTTPS base path or a cat?arg={cid} template.
// Only legacy file roots can be reconstructed from a plain file response.
async function fetchMirror(gateway, cid, maxBytes, parent) {
  const template = gateway.includes('{cid}') ? gateway : `${gateway.replace(/\/$/, '')}/{cid}`;
  const url = new URL(template.replace('{cid}', cid));
  if (url.protocol !== 'https:' || url.username || url.password || url.hash ||
      template.split('{cid}').length !== 2 || !url.href.includes(cid)) {
    throw new Error('Invalid artifact gateway');
  }
  const timeout = AbortSignal.timeout(20000);
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout;
  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (response.status !== 200) {
    void response.body?.cancel();
    throw new Error('Artifact mirror unavailable');
  }
  const bytes = await readCappedBytes(response, maxBytes);
  if (await legacyRoot(bytes, signal) !== cid) throw new Error('Artifact CID mismatch');
  return bytes;
}

function parseManifest(bytes, expectedName) {
  const manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const { schema, name, totalSize, numParts, parts, sha256, wasmCid } = manifest ?? {};
  if (schema !== 'pop.zkey-chunks/2' || !['PopRoleClaim', 'PopRoleClaimV2'].includes(name) ||
      (expectedName && name !== expectedName) || !Number.isSafeInteger(totalSize) || totalSize <= 0 ||
      numParts !== Math.ceil(totalSize / PART_BYTES) || numParts > MAX_PARTS ||
      !Array.isArray(parts) || parts.length !== numParts || !parts.every(isRoot) || !isRoot(wasmCid) ||
      typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('Invalid proving key manifest');
  }
  return manifest;
}

async function fetchCidBytes(gateway, cid, maxBytes, signal) {
  for (let attempt = 1; ; attempt++) {
    signal?.throwIfAborted();
    if (gateway && cid.startsWith('Qm')) {
      try {
        return await fetchMirror(gateway, cid, maxBytes, signal);
      } catch {
        // A corrupt or unavailable mirror must not prevent independent verified retrieval.
        signal?.throwIfAborted();
      }
    }
    try {
      const bytes = await hybridFetchBytes(cid, { maxBytes, signal });
      if (!(bytes instanceof Uint8Array) || !bytes.length || bytes.length > maxBytes) {
        throw new Error('Invalid artifact size');
      }
      return bytes;
    } catch (error) {
      if (signal?.aborted || attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * attempt));
    }
  }
}

// Copy each verified part straight into its final position, even on out-of-order completion.
async function fetchParts(gateway, { parts, totalSize }, onProgress) {
  const data = new Uint8Array(totalSize);
  const controller = new AbortController();
  let next = 0;
  let done = 0;
  async function worker() {
    try {
      while (!controller.signal.aborted && next < parts.length) {
        const i = next++;
        const offset = i * PART_BYTES;
        const size = Math.min(PART_BYTES, totalSize - offset);
        const part = await fetchCidBytes(gateway, parts[i], size, controller.signal);
        if (part.length !== size) throw new Error('Proving key part size mismatch');
        data.set(part, offset);
        onProgress({ phase: 'download', done: ++done, total: parts.length });
      }
    } catch (error) {
      controller.abort();
      throw error;
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, parts.length) }, worker));
  return data;
}

/**
 * In-session memo + in-flight dedup, keyed by manifest CID.
 *
 * Two callers need the SAME load: the step-2 PREFETCH (fired while the user is off sending their
 * email, hiding the ~download behind mail-delivery dead time) and the prove-time `loadZkey`. Without
 * dedup they would race and download the ~640 MB key twice; without the memo a second prove in the
 * same session would re-read it from IndexedDB. Progress listeners fan out so the prove-time UI still
 * gets download progress for a load the prefetch started. Failed loads clear the slot so a retry
 * actually retries.
 */
const inFlight = new Map(); // manifestCid -> { promise, listeners: Set<fn> }

function _entry(manifestCid) {
  let entry = inFlight.get(manifestCid);
  if (!entry) {
    entry = { promise: null, listeners: new Set() };
    inFlight.set(manifestCid, entry);
  }
  return entry;
}

/**
 * Fire-and-forget warm-up: start (or join) the load so the key is ready before proving. Never throws —
 * a failed prefetch just means prove-time falls back to a fresh, error-surfacing load.
 */
export function prefetchZkey(gateway, manifestCid, onProgress, expectedName) {
  if (!manifestCid) return;
  loadZkey(gateway, manifestCid, onProgress, expectedName).catch(() => {
    /* swallowed — prefetch is best-effort; loadZkey cleared the slot so prove retries cleanly */
  });
}

// Use separate slots if the two circuit settings accidentally point to the same manifest.
export function loadZkey(gateway, manifestCid, onProgress, expectedName) {
  if (!isRoot(manifestCid)) return Promise.reject(new Error('Invalid manifest CID'));
  const key = `${expectedName || ''}:${manifestCid}`;
  const entry = _entry(key);
  if (onProgress && entry.listeners) entry.listeners.add(onProgress);
  if (!entry.promise) {
    const fanOut = (p) => entry.listeners?.forEach((fn) => fn(p));
    entry.promise = loadArtifacts(gateway, manifestCid, fanOut, expectedName).catch((error) => {
      inFlight.delete(key);
      throw error;
    }).finally(() => { entry.listeners = null; });
  }
  return entry.promise;
}

async function matchesDigest(data, expected) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') === expected;
}

async function loadArtifacts(gateway, manifestCid, onProgress, expectedName) {
  const manifest = parseManifest(await fetchCidBytes(gateway, manifestCid, MAX_MANIFEST_BYTES), expectedName);
  const cacheKey = `${manifest.name}:${manifest.sha256}`;
  const [wasmBytes, cached] = await Promise.all([
    fetchCidBytes(gateway, manifest.wasmCid, MAX_WASM_BYTES),
    store.getItem(cacheKey).catch(() => null),
  ]);

  if (cached instanceof ArrayBuffer && cached.byteLength === manifest.totalSize) {
    const data = new Uint8Array(cached);
    if (await matchesDigest(data, manifest.sha256)) {
      onProgress({ phase: 'cache-hit' });
      return { zkey: { type: 'mem', data }, wasmBytes };
    }
  }

  const data = await fetchParts(gateway, manifest, onProgress);
  onProgress({ phase: 'assemble' });
  if (!await matchesDigest(data, manifest.sha256)) throw new Error('Proving key sha256 mismatch');
  try {
    await store.setItem(cacheKey, data.buffer);
  } catch (_) {
    /* IndexedDB quota — proceed uncached */
  }
  return { zkey: { type: 'mem', data }, wasmBytes };
}
