import { asCid } from './cid.mjs';

// Only the CID comes from the index. Never follow a URL supplied by metadata.
const gateways = [
  ['The Graph', 'https://api.thegraph.com/ipfs/api/v0/cat?arg='],
  ['Pinata', 'https://gateway.pinata.cloud/ipfs/'],
];
const MiB = 1024 * 1024;

class RejectedResponse extends Error {}

async function readBytes(response, limit, signal) {
  const reader = response.body?.getReader();
  const cancel = () => { reader?.cancel().catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  try {
    signal.throwIfAborted();
    if (response.status !== 200) throw new RejectedResponse('HTTP ' + response.status);
    if (response.redirected || !reader) {
      throw new RejectedResponse('unexpected HTTP response');
    }
    const length = response.headers.get('content-length');
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) {
      throw new RejectedResponse('invalid or excessive content length');
    }
    // The declared length is only a ceiling for identity responses. Never
    // allocate based on a header alone or use an encoded size for decoded data.
    const encoding = response.headers.get('content-encoding')?.trim().toLowerCase();
    const expected = length !== null && (!encoding || encoding === 'identity') ? Number(length) : null;
    const capacity = expected ?? limit;
    let bytes = Buffer.alloc(0);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      const end = size + value.byteLength;
      if (end > limit) throw new RejectedResponse('file exceeds byte limit');
      if (end > capacity) throw new RejectedResponse('content length mismatch');
      if (end > bytes.length) {
        const next = Buffer.alloc(Math.min(capacity, Math.max(end, bytes.length * 2, 4096)));
        bytes.copy(next, 0, 0, size);
        bytes = next;
      }
      bytes.set(value, size);
      size = end;
    }
    if (expected !== null && size !== expected) {
      throw new RejectedResponse('content length mismatch');
    }
    return bytes.length === size ? bytes : bytes.subarray(0, size);
  } catch (error) {
    cancel();
    throw error;
  } finally {
    signal.removeEventListener('abort', cancel);
    reader?.releaseLock();
  }
}

// The deadline includes verification, which may run in a separate Kubo process.
async function attempt(url, { signal, fetchImpl, limit, verify }) {
  signal.throwIfAborted();
  let abort;
  const cancelled = new Promise((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
  });
  async function download() {
    const response = await fetchImpl(url, {
      redirect: 'error', credentials: 'omit', headers: { 'Accept-Encoding': 'identity' }, signal,
    });
    const bytes = await readBytes(response, limit, signal);
    signal.throwIfAborted();
    if (await verify(bytes, { signal }) !== true) throw new RejectedResponse('CID mismatch');
    signal.throwIfAborted();
    return bytes;
  }
  try {
    return await Promise.race([download(), cancelled]);
  } finally {
    signal.removeEventListener('abort', abort);
  }
}

export async function retrieve(cid, { limit = 8 * MiB, verify, fetchImpl = globalThis.fetch, signal, stage = 'all' } = {}) {
  if (typeof cid !== 'string' || asCid(cid) !== cid) throw new Error('Expected a canonical file CID');
  if (typeof verify !== 'function') throw new TypeError('A CID verifier is required');
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 64 * MiB) throw new RangeError('Invalid byte limit');
  const deadline = AbortSignal.timeout(20_000);
  const total = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const failures = [];
  // The low-memory sync makes a short first pass, then tries other
  // providers after every file has had a chance to arrive.
  const sources = stage === 'first' ? gateways.slice(0, 1) : stage === 'fallback' ? gateways.slice(1) : gateways;
  for (const [name, prefix] of sources) {
    total.throwIfAborted();
    const timeout = AbortSignal.timeout(stage === 'first' ? 4_000 : 12_000);
    const scope = AbortSignal.any([total, timeout]);
    try {
      return await attempt(prefix + cid, { signal: scope, fetchImpl, limit, verify });
    } catch (error) {
      total.throwIfAborted();
      const reason = timeout.aborted ? 'timed out' : error instanceof RejectedResponse ? error.message : 'failed';
      failures.push(name + ' ' + reason);
    }
  }
  const error = new Error('No verified file received (' + failures.join(', ') + ')');
  error.providerFailures = failures;
  throw error;
}
