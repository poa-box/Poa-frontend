import { CID as ContentId } from 'multiformats/cid';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const getVerifiedFetch = vi.fn();
vi.mock('./heliaClient', () => ({ getVerifiedFetch: () => getVerifiedFetch() }));
vi.mock('./ipfsMetrics', () => ({ recordOutcome: vi.fn() }));

let hybridFetchBytes, ImageTooLargeError, MAX_AVATAR_IMAGE_BYTES;

const CID = 'QmWCc2B7zWRiyFNRSAVJn3cTReMHxrYat38j7b4hJbwKj1';
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Synthetic PNG header and padding, hashed by Kubo 0.42 (unixfs-v0-2015). */
function fixturePng() {
  const payload = new Uint8Array(126027);
  payload.set(PNG_MAGIC, 0);
  return payload;
}

/** Response stand-in that streams `payload` in 16 KiB chunks. */
function streamed(payload, headers = {}) {
  const queue = [];
  for (let i = 0; i < payload.length; i += 16384) queue.push(payload.subarray(i, i + 16384));
  const lower = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    ok: true,
    status: 200,
    headers: { get: (k) => lower[k.toLowerCase()] ?? null },
    body: {
      getReader: () => ({
        read: async () => (queue.length ? { done: false, value: queue.shift() } : { done: true }),
        cancel: async () => { queue.length = 0; },
        releaseLock: () => {},
      }),
    },
    arrayBuffer: async () => { throw new Error('should have streamed'); },
  };
}

let originalFetch;

beforeEach(async () => {
  // Simulate a fresh tab for every case, including the gateway health state.
  vi.resetModules();
  ({ hybridFetchBytes } = await import('./hybridFetch'));
  ({ ImageTooLargeError, MAX_AVATAR_IMAGE_BYTES } = await import('./imageBytes'));
  originalFetch = globalThis.fetch;
  getVerifiedFetch.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  globalThis.fetch = originalFetch;
  vi.useRealTimers();
});

describe('hybridFetchBytes size cap', () => {
  it('starts the gateway after 400ms even while Helia initialization is stalled', async () => {
    vi.useFakeTimers();
    getVerifiedFetch.mockReturnValue(new Promise(() => {}));
    globalThis.fetch = vi.fn(async () => streamed(fixturePng()));
    const result = hybridFetchBytes(CID, { maxBytes: MAX_AVATAR_IMAGE_BYTES });
    await vi.advanceTimersByTimeAsync(399);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await result).length).toBe(126027);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  });

  it('does not start a late Helia request after the gateway already completed', async () => {
    vi.useFakeTimers();
    let finishInit;
    getVerifiedFetch.mockReturnValue(new Promise(resolve => { finishInit = resolve; }));
    const verifiedFetch = vi.fn(async () => streamed(fixturePng()));
    globalThis.fetch = vi.fn(async () => streamed(fixturePng()));
    const result = hybridFetchBytes(CID, { maxBytes: MAX_AVATAR_IMAGE_BYTES });
    await vi.advanceTimersByTimeAsync(400);
    await result;
    finishInit({ verifiedFetch, disabled: false });
    await vi.advanceTimersByTimeAsync(0);
    expect(verifiedFetch).not.toHaveBeenCalled();
  });

  it('falls back immediately when Helia initialization rejects', async () => {
    getVerifiedFetch.mockRejectedValue(new Error('CDN unavailable'));
    globalThis.fetch = vi.fn(async () => streamed(fixturePng()));
    const bytes = await hybridFetchBytes(CID, { maxBytes: MAX_AVATAR_IMAGE_BYTES });
    expect(bytes.length).toBe(126027);
  });

  it('terminates when Helia initialization hangs and the gateway cannot respond', async () => {
    vi.useFakeTimers();
    getVerifiedFetch.mockReturnValue(new Promise(() => {}));
    let gatewaySignal;
    globalThis.fetch = vi.fn((_url, { signal }) => {
      gatewaySignal = signal;
      return new Promise(() => {});
    });
    const result = hybridFetchBytes(CID);
    const rejected = expect(result).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.advanceTimersByTimeAsync(20000);
    await rejected;
    expect(gatewaySignal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns the fixture avatar payload unchanged through the gateway-only path', async () => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    // The real shape observed on api.thegraph.com: brotli, no usable length.
    globalThis.fetch = vi.fn(async () => streamed(fixturePng(), { 'content-encoding': 'br' }));

    const bytes = await hybridFetchBytes(CID, { maxBytes: MAX_AVATAR_IMAGE_BYTES });
    expect(bytes.length).toBe(126027);
    expect([...bytes.slice(0, 8)]).toEqual(PNG_MAGIC);
  });

  it('caps the gateway leg and does not retry an over-sized body', async () => {
    // Each independent endpoint gets one attempt.
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    const fetchMock = vi.fn(async () => streamed(new Uint8Array(64 * 1024)));
    globalThis.fetch = fetchMock;

    await expect(hybridFetchBytes(CID, { maxBytes: 1024 }))
      .rejects.toBeInstanceOf(ImageTooLargeError);
    expect(new Set(fetchMock.mock.calls.map(([url]) => url)).size).toBe(fetchMock.mock.calls.length);
  });

  it('caps the Helia leg too', async () => {
    // Helia wins the race by design, so a cap that only reached the gateway
    // would be bypassed on essentially every successful fetch. Both legs serve
    // the same over-cap content here: if either failed to enforce the limit it
    // would resolve with 64 KiB instead of rejecting.
    const verifiedFetch = vi.fn(async () => streamed(new Uint8Array(64 * 1024)));
    getVerifiedFetch.mockResolvedValue({ verifiedFetch, disabled: false });
    const fetchMock = vi.fn(async () => streamed(new Uint8Array(64 * 1024)));
    globalThis.fetch = fetchMock;

    await expect(hybridFetchBytes(CID, { maxBytes: 1024 }))
      .rejects.toBeInstanceOf(ImageTooLargeError);
    expect(verifiedFetch).toHaveBeenCalledTimes(1);
    expect(new Set(fetchMock.mock.calls.map(([url]) => url)).size).toBe(fetchMock.mock.calls.length);
  });

  it('resolves from Helia before the gateway is ever fired', async () => {
    const verifiedFetch = vi.fn(async () => streamed(fixturePng()));
    getVerifiedFetch.mockResolvedValue({ verifiedFetch, disabled: false });
    const fetchMock = vi.fn(() => new Promise(() => {}));
    globalThis.fetch = fetchMock;

    const bytes = await hybridFetchBytes(CID, { maxBytes: MAX_AVATAR_IMAGE_BYTES });
    expect(bytes.length).toBe(126027);
    expect(fetchMock, 'gateway fired despite a fast Helia win').not.toHaveBeenCalled();
  });

  it('caps metadata even without an explicit limit', async () => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(async () => streamed([], { 'content-length': 1e9 }));
    await expect(hybridFetchBytes(CID)).rejects.toBeInstanceOf(ImageTooLargeError);
  });
});

// Independent Kubo 0.42 fixtures (ipfs init --profile=unixfs-v0-2015).
const JSON_CID = 'QmTw7uucitSnqPxTL7uv5qUMKRmoDurdmGHruAiBhhkBWR';
const JSON_TEXT = '{"bio":"hi"}';
const DIR = 'QmVQoEjmf9EBRAcSJkbDKZDtwdpniuYKKXLcKdvx3CEiEz';
const FILE = 'QmWfVY9y3xjsixTgbd9AorQxH7VtMpzfx2HaWtsoUYecaX';
const blocks = {
  [DIR]: 'Ei0KIhIge7EpE2zVw5H2okAeXLcxdXXc95NSJJU2vqOpN675vZwSBWhlbGxvGA0KAggB',
  [FILE]: 'CgsIAhIFaGVsbG8YBQ==',
};

describe('adaptive worker head start', () => {
  let worker;
  beforeEach(() => {
    vi.useFakeTimers();
    getVerifiedFetch.mockResolvedValue({
      verifiedFetch: (_, options) => new Promise(resolve => {
        worker = { ...options, respond: () => resolve(new Response(JSON_TEXT)) };
      }),
    });
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
  });

  it('starts Graph 150 ms after the root misses, keeping only two active legs', async () => {
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(80);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(149);
    worker.onCacheMiss();
    expect(globalThis.fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(globalThis.fetch.mock.calls[0][0]).toContain('api.thegraph.com');
    await vi.advanceTimersByTimeAsync(400);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
    worker.respond();
    await result;
    expect(globalThis.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('backs off after a worker win, then retries early hedging after 30 seconds', async () => {
    const first = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(0);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(175);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
    worker.respond();
    await first;

    const next = hybridFetchBytes(FILE);
    await vi.advanceTimersByTimeAsync(0);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(399);
    expect(globalThis.fetch).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    worker.respond();
    await next;

    await vi.advanceTimersByTimeAsync(29600);
    const later = hybridFetchBytes(CID);
    await vi.advanceTimersByTimeAsync(0);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(150);
    expect(globalThis.fetch).toHaveBeenCalledTimes(3);
    worker.respond();
    await later;
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['no miss', 'late miss', 'bytes before miss', 'bytes after miss', 'saveData', '2g', 'slow-2g'])(
    'preserves the 400 ms backstop for %s', async mode => {
      vi.stubGlobal('navigator', { connection: { saveData: mode === 'saveData', effectiveType: mode } });
      const result = hybridFetchBytes(JSON_CID);
      await vi.advanceTimersByTimeAsync(mode === 'late miss' ? 325 : 50);
      if (mode === 'bytes before miss') worker.onBytes();
      if (mode !== 'no miss') worker.onCacheMiss();
      if (mode === 'bytes after miss') worker.onBytes();
      await vi.advanceTimersByTimeAsync(mode === 'late miss' ? 74 : 349);
      expect(globalThis.fetch).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(globalThis.fetch).toHaveBeenCalledOnce();
      worker.onCacheMiss();
      await vi.advanceTimersByTimeAsync(300);
      expect(globalThis.fetch).toHaveBeenCalledOnce();
      worker.respond();
      await result;
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([DIR + '/hello', ContentId.parse(FILE).toV1().toString()])(
    'does not accelerate block traversal for %s', async ref => {
      const result = hybridFetchBytes(ref);
      await vi.advanceTimersByTimeAsync(50);
      worker.onCacheMiss();
      await vi.advanceTimersByTimeAsync(349);
      worker.respond();
      await result;
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(['worker wins', 'caller cancels'])('cleans up both timers when the %s', async mode => {
    const controller = new AbortController();
    const result = hybridFetchBytes(JSON_CID, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(50);
    worker.onCacheMiss();
    if (mode === 'worker wins') {
      worker.respond();
      await result;
    } else {
      controller.abort();
      await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    }
    worker.onCacheMiss();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(500);
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('rejects corrupt early bytes and still lets the worker win', async () => {
    globalThis.fetch.mockResolvedValueOnce(new Response('wrong'));
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(30);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(150);
    await vi.waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    expect(worker.signal.aborted).toBe(false);
    worker.respond();
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('never counts a cache miss as byte progress', async () => {
    const controller = new AbortController();
    const result = hybridFetchBytes(JSON_CID, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(200);
    worker.onCacheMiss();
    await vi.advanceTimersByTimeAsync(2300);
    expect(worker.signal.aborted).toBe(true);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('verified race', () => {
  it.each([
    ['https://gateway.pinata.cloud', '', ''],
    ['https://mirror.example', 'https://mirror.example', ''],
    ['https://static.example', '', 'https://static.example'],
  ])('allows a seven-second first byte from %s when Graph fails', async (origin, configured, fileMirror) => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', configured);
    vi.stubEnv('NEXT_PUBLIC_IPFS_FILE_MIRROR', fileMirror);
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    const resultBytes = new TextEncoder().encode(JSON_TEXT);
    let mirrorSignal;
    globalThis.fetch = vi.fn(async (url, { signal }) => {
      if (url === `${origin}/ipfs/${JSON_CID}`) {
        mirrorSignal = signal;
        return new Response(new ReadableStream({
          start(controller) {
            setTimeout(() => {
              controller.enqueue(resultBytes);
              controller.close();
            }, 7000);
          },
        }));
      }
      return new Response(null, { status: url.includes('thegraph') ? 503 : 429 });
    });
    const result = expect(hybridFetchBytes(JSON_CID)).resolves.toEqual(resultBytes);
    await vi.advanceTimersByTimeAsync(3000);
    expect(mirrorSignal.aborted).toBe(false);
    expect(globalThis.fetch.mock.calls.some(([url]) => url.startsWith('https://ipfs.io/'))).toBe(true);
    await vi.advanceTimersByTimeAsync(4000);
    await result;
    expect(globalThis.fetch.mock.calls.filter(([url]) => url.startsWith(origin))).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rotates two silent primary mirrors to a healthy public gateway before the deadline', async () => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://mirror.example');
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    const stalled = [];
    globalThis.fetch = vi.fn(async (url, { signal }) => {
      if (url.includes('thegraph')) return new Response(null, { status: 503 });
      if (url.startsWith('https://ipfs.io/')) {
        expect(stalled.some(leg => leg.aborted)).toBe(true);
        return new Response(JSON_TEXT);
      }
      stalled.push(signal);
      return new Promise(() => {});
    });
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(7999);
    expect(stalled.map(leg => leg.aborted)).toEqual([false, false]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
    expect(stalled.every(leg => leg.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['stalled', ''],
    ['stalled', 'https://static.example'],
    ['delayed 503', ''],
  ])('reaches the last public raw gateway with %s mirrors and static origin "%s"', async (mode, fileMirror) => {
    // Keep module loading outside the simulated network deadline.
    await import('@/lib/ipfs/rawGateway');
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://mirror.example');
    vi.stubEnv('NEXT_PUBLIC_IPFS_FILE_MIRROR', fileMirror);
    if (mode === 'stalled') getVerifiedFetch.mockReturnValue(new Promise(() => {}));
    else getVerifiedFetch.mockResolvedValue({ disabled: true });
    const stalled = [];
    let peak = 0;
    const active = new Set();
    globalThis.fetch = vi.fn(async (url, { signal }) => {
      active.add(signal);
      peak = Math.max(peak, active.size);
      signal.addEventListener('abort', () => active.delete(signal), { once: true });
      if (mode === 'delayed 503') {
        if (url.includes('thegraph')) return new Response(null, { status: 503 });
        if (url === `https://mirror.example/ipfs/${FILE}` || url === `https://gateway.pinata.cloud/ipfs/${FILE}`) {
          await new Promise(resolve => setTimeout(resolve, 7000));
          return new Response(null, { status: 503 });
        }
      }
      if (url === `https://dweb.link/ipfs/${FILE}?format=raw`) {
        return new Response(Buffer.from(blocks[FILE], 'base64'));
      }
      stalled.push(signal);
      return new Promise(() => {});
    });
    const result = expect(hybridFetchBytes(FILE)).resolves.toEqual(new TextEncoder().encode('hello'));
    await Promise.all([result, vi.advanceTimersByTimeAsync(20000)]);
    expect(peak).toBe(2);
    expect(stalled.every(signal => signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps two progressing streams alive and aborts the loser', async () => {
    vi.useFakeTimers();
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    const streams = [];
    globalThis.fetch = vi.fn(async (_, { signal }) => new Response(new ReadableStream({
      start(controller) { streams.push({ controller, signal }); },
    })));
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(400);
    for (const char of JSON_TEXT) {
      expect(streams).toHaveLength(2);
      for (const { controller, signal } of streams) {
        expect(signal.aborted).toBe(false);
        controller.enqueue(new TextEncoder().encode(char));
      }
      await vi.advanceTimersByTimeAsync(500);
    }
    streams[1].controller.close();
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    expect(streams[0].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps a progressing worker and ignores a late result from an expired source', async () => {
    vi.useFakeTimers();
    let progress;
    let release;
    let workerSignal;
    getVerifiedFetch.mockResolvedValue({
      verifiedFetch: (_, { signal, onBytes }) => new Promise(resolve => {
        progress = onBytes;
        workerSignal = signal;
        release = () => resolve(new Response(JSON_TEXT));
      }),
    });
    let failLate;
    globalThis.fetch = vi.fn()
      .mockImplementationOnce(() => new Promise((_, reject) => { failLate = reject; }))
      .mockImplementation(() => new Promise(() => {}));
    const result = hybridFetchBytes(JSON_CID);
    for (let i = 0; i < 4; i++) {
      await vi.advanceTimersByTimeAsync(1000);
      progress();
    }
    expect(workerSignal.aborted).toBe(false);
    expect(globalThis.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    failLate(new Error('late failure'));
    await vi.advanceTimersByTimeAsync(0);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
    release();
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
    expect(globalThis.fetch.mock.calls[1][1].signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('replaces stalled sources even after headers and reaches a later healthy gateway', async () => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', '');
    getVerifiedFetch.mockReturnValue(new Promise(() => {}));
    const stalled = [];
    globalThis.fetch = vi.fn(async (url, { signal }) => {
      if (url === `https://dweb.link/ipfs/${JSON_CID}`) return new Response(JSON_TEXT);
      stalled.push(signal);
      return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new Uint8Array([1])); },
      }));
    });
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(6000);
    expect(stalled).toHaveLength(3);
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
    expect(stalled.every(signal => signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['{"bio":"no"}', '<html>error</html>'])('ignores HTTP 200 %s while the worker is pending', async body => {
    vi.useFakeTimers();
    let release;
    let workerSignal;
    getVerifiedFetch.mockResolvedValue({
      verifiedFetch: (_, { signal }) => new Promise(resolve => {
        workerSignal = signal;
        release = () => resolve(new Response(JSON_TEXT));
      }),
    });
    globalThis.fetch = vi.fn(async () => new Response(body));
    const result = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(400);
    await vi.waitFor(() => expect(globalThis.fetch.mock.calls.length).toBeGreaterThan(1));
    expect(workerSignal.aborted).toBe(false);
    release();
    expect(new TextDecoder().decode(await result)).toBe(JSON_TEXT);
  });

  it.each(['gateway.pinata.cloud', 'ipfs.io', 'dweb.link'])(
    'recovers an 8 MiB Kubo file when only %s serves the correct file', async host => {
      const cid = 'Qma1zn6B1fbeMSFy85hwe9om1A5BFY88p4j4BtZMpyn1VZ';
      getVerifiedFetch.mockResolvedValue({ disabled: true });
      const bytes = new Uint8Array(8 * 1024 * 1024).fill(42);
      const corrupt = bytes.slice();
      corrupt[300000] ^= 1;
      globalThis.fetch = vi.fn(async url => {
        if (url.includes('thegraph')) return streamed(corrupt);
        if (url === `https://${host}/ipfs/${cid}`) return streamed(bytes);
        return new Response('unavailable', { status: 503 });
      });
      const result = await hybridFetchBytes(cid, { maxBytes: bytes.length });
      expect(Buffer.compare(result, bytes)).toBe(0);
    },
  );

  it('verifies directory links and the final block without a worker', async () => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(async url => {
      const cid = new URL(url).pathname.split('/').pop();
      return new Response(Buffer.from(blocks[cid], 'base64'));
    });
    expect(new TextDecoder().decode(await hybridFetchBytes(`${DIR}/hello`))).toBe('hello');
    await expect(hybridFetchBytes(`${DIR}/other`)).rejects.toThrow();
    globalThis.fetch = vi.fn(async () => new Response(Buffer.from(blocks[DIR], 'base64')));
    await expect(hybridFetchBytes(`${DIR}/hello`)).rejects.toThrow(/integrity/);
  });

  it('can use a configured raw-only origin when the worker and file gateways fail', async () => {
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://mirror.example/');
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(async (url, options) => {
      if (url === `https://mirror.example/ipfs/${FILE}?format=raw` &&
          options.headers.Accept === 'application/vnd.ipld.raw') {
        return new Response(Buffer.from(blocks[FILE], 'base64'));
      }
      return new Response('wrong');
    });
    expect(new TextDecoder().decode(await hybridFetchBytes(FILE))).toBe('hello');
  });

  it('verifies a CIDv1 DAG-PB root as raw blocks', async () => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    const root = ContentId.parse(FILE).toV1().toString();
    globalThis.fetch = vi.fn(async () => new Response(Buffer.from(blocks[FILE], 'base64')));
    expect(new TextDecoder().decode(await hybridFetchBytes(root))).toBe('hello');
    expect(globalThis.fetch.mock.calls[0][0]).toContain(`/ipfs/${root}?format=raw`);
  });

  it('does not accept arbitrary HTTP bytes for CIDv1', async () => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(async () => new Response('wrong'));
    await expect(hybridFetchBytes('bafybeigprb5sszgq2zpupgeoddj7hvimnxdfivgwp3nennfdinxbduqoe4')).rejects.toThrow(/integrity/);
  });

  it('rejects ambiguous paths and bad limits before fetching', async () => {
    globalThis.fetch = vi.fn();
    for (const suffix of ['/../x', '/%2e%2e/x', '/a\\b', '/a?x', '/a#b', '//x', '/x\n', 'x']) {
      await expect(hybridFetchBytes(CID + suffix)).rejects.toThrow(/Invalid/);
    }
    for (const maxBytes of [0, Infinity, -1, NaN, '5']) {
      await expect(hybridFetchBytes(CID, { maxBytes })).rejects.toThrow(/limit/);
    }
    expect(getVerifiedFetch).not.toHaveBeenCalled();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('aborts all pending legs on caller cancellation', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(() => new Promise(() => {}));
    const result = hybridFetchBytes(CID, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(450);
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(globalThis.fetch.mock.calls.length).toBeGreaterThan(1);
    for (const [, { signal }] of globalThis.fetch.mock.calls) expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Graph cooldown across roots', () => {
  const graph = cid => `https://api.thegraph.com/ipfs/api/v0/cat?arg=${cid}`;
  const mirror = cid => `https://mirror.example/ipfs/${cid}`;
  const calls = () => globalThis.fetch.mock.calls.map(([url]) => url);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://mirror.example/');
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    globalThis.fetch = vi.fn(async url => new Response(url.includes(FILE) ? 'hello' : JSON_TEXT));
  });

  it.each([429, 503])('promotes a verified configured mirror after %i until expiry', async status => {
    globalThis.fetch.mockResolvedValueOnce(new Response(null, { status }));
    await hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(14999);
    expect(new TextDecoder().decode(await hybridFetchBytes(FILE))).toBe('hello');
    await vi.advanceTimersByTimeAsync(1);
    await hybridFetchBytes(JSON_CID);
    expect(calls()).toEqual([graph(JSON_CID), mirror(JSON_CID), mirror(FILE), graph(JSON_CID)]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('learns when a fast mirror wins after a silent worker expires just before Graph', async () => {
    getVerifiedFetch.mockReturnValue(new Promise(() => {}));
    globalThis.fetch.mockImplementationOnce(() => new Promise(() => {}));
    const first = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(2500);
    await first;
    expect(calls()).toEqual([graph(JSON_CID), mirror(JSON_CID)]);
    const next = hybridFetchBytes(FILE);
    await vi.advanceTimersByTimeAsync(400);
    expect(new TextDecoder().decode(await next)).toBe('hello');
    expect(calls()).toEqual([graph(JSON_CID), mirror(JSON_CID), mirror(FILE)]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects corrupt mirror bytes and restores Graph after verified fallback success', async () => {
    globalThis.fetch.mockResolvedValueOnce(new Response(null, { status: 502 }));
    await hybridFetchBytes(JSON_CID);
    globalThis.fetch.mockResolvedValueOnce(new Response('wrong'));
    expect(new TextDecoder().decode(await hybridFetchBytes(FILE))).toBe('hello');
    await hybridFetchBytes(JSON_CID);
    expect(calls()).toEqual([graph(JSON_CID), mirror(JSON_CID), mirror(FILE), graph(FILE), graph(JSON_CID)]);
  });

  it('bypasses worker preference after a first-byte expiry, retaining both legs', async () => {
    vi.stubEnv('NEXT_PUBLIC_IPFS_GATEWAY', 'https://api.thegraph.com');
    let worker;
    getVerifiedFetch.mockResolvedValue({
      verifiedFetch: (_, options) => new Promise(resolve => {
        worker = { ...options, respond: () => resolve(new Response(JSON_TEXT)) };
        options.onCacheMiss();
      }),
    });
    globalThis.fetch.mockImplementation(() => new Promise(() => {}));
    const first = hybridFetchBytes(JSON_CID);
    await vi.advanceTimersByTimeAsync(2000);
    worker.onBytes();
    await vi.advanceTimersByTimeAsync(649);
    expect(calls()).toEqual([graph(JSON_CID)]);
    await vi.advanceTimersByTimeAsync(1);
    expect(globalThis.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    worker.respond();
    await first;

    const controller = new AbortController();
    const next = hybridFetchBytes(FILE, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(149);
    expect(calls()).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls()).toEqual([
      graph(JSON_CID),
      `https://gateway.pinata.cloud/ipfs/${JSON_CID}`,
      `https://gateway.pinata.cloud/ipfs/${FILE}`,
    ]);
    await vi.advanceTimersByTimeAsync(400);
    expect(calls()).toHaveLength(3);
    expect(worker.signal.aborted).toBe(false);
    controller.abort();
    await expect(next).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.signal.aborted).toBe(true);
    expect(globalThis.fetch.mock.calls.every(([, { signal }]) => signal.aborted)).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['404', 'size', 'integrity', 'saveData', '2g', 'partial'])(
    'keeps Graph first after %s', async mode => {
      vi.stubGlobal('navigator', { connection: { saveData: mode === 'saveData', effectiveType: mode } });
      const responses = {
        size: () => new Response('x'.repeat(100)),
        integrity: () => new Response('wrong'),
        partial: () => new Response(new ReadableStream({
          start(controller) { controller.enqueue(new Uint8Array([1])); },
        })),
      };
      globalThis.fetch.mockResolvedValueOnce(responses[mode]?.() ??
        new Response(null, { status: mode === '404' ? 404 : 503 }));
      if (mode === 'partial') globalThis.fetch.mockImplementationOnce(() => new Promise(() => {}));
      const first = hybridFetchBytes(JSON_CID, { maxBytes: 32 });
      if (mode === 'partial') await vi.advanceTimersByTimeAsync(2500);
      await first;
      vi.unstubAllGlobals();
      await hybridFetchBytes(FILE);
      expect(calls().at(-1)).toBe(graph(FILE));
    },
  );

  it.each(['cancelled', 'superseded'])('ignores late 503 from a %s leg', async mode => {
    let release;
    globalThis.fetch.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const controller = new AbortController();
    const first = hybridFetchBytes(JSON_CID, { signal: controller.signal });
    await vi.advanceTimersByTimeAsync(0);
    if (mode === 'cancelled') {
      controller.abort();
      await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    } else {
      await vi.advanceTimersByTimeAsync(400);
      await first;
    }
    expect(globalThis.fetch.mock.calls[0][1].signal.aborted).toBe(true);
    release(new Response(null, { status: 503 }));
    await vi.advanceTimersByTimeAsync(0);
    await hybridFetchBytes(FILE);
    expect(calls().at(-1)).toBe(graph(FILE));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('static file mirror', () => {
  const host = 'https://static.example';
  beforeEach(() => {
    getVerifiedFetch.mockResolvedValue({ disabled: true });
    vi.stubEnv('NEXT_PUBLIC_IPFS_FILE_MIRROR', host + '/');
  });

  it('uses an anonymous verified file before Graph when configured', async () => {
    globalThis.fetch = vi.fn(async () => new Response('hello'));
    expect(new TextDecoder().decode(await hybridFetchBytes(FILE))).toBe('hello');
    expect(globalThis.fetch).toHaveBeenCalledExactlyOnceWith(host + '/ipfs/' + FILE, expect.objectContaining({
      credentials: 'omit', referrerPolicy: 'no-referrer',
    }));
  });

  it('rejects a corrupt static file and retains the verified fallback', async () => {
    globalThis.fetch = vi.fn(async url => new Response(url.startsWith(host) ? 'wrong' : 'hello'));
    expect(new TextDecoder().decode(await hybridFetchBytes(FILE))).toBe('hello');
    expect(globalThis.fetch.mock.calls.map(([url]) => url)).toEqual([
      host + '/ipfs/' + FILE, 'https://api.thegraph.com/ipfs/api/v0/cat?arg=' + FILE,
    ]);
  });

  it('never sends raw requests to a file-only origin', async () => {
    globalThis.fetch = vi.fn(async url => url.includes('format=raw')
      ? new Response(Buffer.from(blocks[FILE], 'base64')) : new Response(null, { status: 404 }));
    for (const root of [FILE, ContentId.parse(FILE).toV1().toString()]) {
      expect(new TextDecoder().decode(await hybridFetchBytes(root))).toBe('hello');
    }
    expect(globalThis.fetch.mock.calls.map(([url]) => url).filter(url => url.startsWith(host)))
      .toEqual([host + '/ipfs/' + FILE]);
  });

  it.each(['http://static.example', 'https://user@static.example', 'https://static.example/path'])(
    'ignores invalid or credentialed origins %s', async value => {
      vi.stubEnv('NEXT_PUBLIC_IPFS_FILE_MIRROR', value);
      globalThis.fetch = vi.fn(async () => new Response('hello'));
      await hybridFetchBytes(FILE);
      expect(globalThis.fetch.mock.calls[0][0]).toContain('https://api.thegraph.com/');
    },
  );
});
