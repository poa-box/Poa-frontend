import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { legacyRoot } from '@/lib/ipfs/integrity';

const { read, store } = vi.hoisted(() => ({
  read: vi.fn(), store: { getItem: vi.fn(), setItem: vi.fn() },
}));
vi.mock('@/lib/ipfs/hybridFetch', () => ({ hybridFetchBytes: read }));
vi.mock('localforage', () => ({ default: { createInstance: () => store } }));

const key = Uint8Array.of(1, 2, 3);
const wasm = Uint8Array.of(0, 97, 115, 109, 1, 0, 0, 0);
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const partCid = await legacyRoot(key);
const wasmCid = await legacyRoot(wasm);
const manifest = {
  schema: 'pop.zkey-chunks/2', name: 'PopRoleClaim', numParts: 1, totalSize: key.length,
  sha256: hash(key), wasmCid, parts: [partCid],
};
const root = await legacyRoot(encode(manifest));
let loadZkey, prefetchZkey, files;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  ({ loadZkey, prefetchZkey } = await import('@/lib/zkemail/zkeyLoader'));
  files = new Map([[root, encode(manifest)], [wasmCid, wasm], [partCid, key]]);
  read.mockImplementation(async cid => files.get(cid));
  store.getItem.mockResolvedValue(null);
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('No direct network')));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shares prefetch, progress and session memory, with separate limits for each file', async () => {
  const progress = vi.fn();
  prefetchZkey(undefined, root);
  const result = await loadZkey(undefined, root, progress);
  expect(result).toEqual({ wasmBytes: wasm, zkey: { type: 'mem', data: key } });
  expect(await loadZkey(undefined, root)).toBe(result);
  expect(progress).toHaveBeenCalledWith({ phase: 'download', done: 1, total: 1 });
  expect(read.mock.calls).toEqual([
    [root, { maxBytes: 65536 }], [wasmCid, { maxBytes: 16 * 1024 * 1024 }], [partCid, { maxBytes: 3, signal: expect.any(AbortSignal) }],
  ]);
  expect(store.setItem).toHaveBeenCalledWith(`PopRoleClaim:${manifest.sha256}`, key.buffer);
  expect(fetch).not.toHaveBeenCalled();
});

it('checks the cached key and still verifies WASM', async () => {
  store.getItem.mockResolvedValue(key.buffer);
  const progress = vi.fn();
  expect((await loadZkey(null, root, progress)).wasmBytes).toBe(wasm);
  expect(progress).toHaveBeenCalledWith({ phase: 'cache-hit' });
  expect(read.mock.calls.map(([cid]) => cid)).toEqual([root, wasmCid]);
});

it.each([new ArrayBuffer(3), new ArrayBuffer(1), null])('repairs bad or unavailable storage (%s)', async cached => {
  if (cached) store.getItem.mockResolvedValue(cached);
  else store.getItem.mockRejectedValue(new Error('blocked'));
  store.setItem.mockRejectedValue(new Error('quota'));
  expect((await loadZkey(null, root)).zkey.data).toEqual(key);
  expect(store.setItem).toHaveBeenCalledOnce();
});

it.each([
  { schema: 'unknown' }, { name: 'PopRoleClaimV2' }, { numParts: 2 }, { totalSize: 0 },
  { totalSize: 2 ** 31 }, { sha256: undefined }, { wasmCid: 'https://example.org' }, { parts: [partCid + '/path'] },
])('rejects invalid manifests before cache access or child downloads (%j)', async patch => {
  files.set(root, encode({ ...manifest, ...patch }));
  await expect(loadZkey(null, root, undefined, 'PopRoleClaim')).rejects.toThrow(/manifest/);
  expect(read).toHaveBeenCalledOnce();
  expect(store.getItem).not.toHaveBeenCalled();
});

it('rejects same-length corruption before caching and clears the failed slot', async () => {
  files.set(partCid, Uint8Array.of(1, 2, 0));
  await expect(loadZkey(null, root)).rejects.toThrow(/sha256/);
  expect(store.setItem).not.toHaveBeenCalled();
  files.set(partCid, key);
  expect((await loadZkey(null, root)).zkey.data).toEqual(key);
});

it.each([root, wasmCid, partCid])('bounds retries on failed verification of %s', async failed => {
  vi.useFakeTimers();
  read.mockImplementation(async cid => {
    if (cid === failed) throw new Error('integrity');
    return files.get(cid);
  });
  const rejected = expect(loadZkey(null, root)).rejects.toThrow('integrity');
  await vi.runAllTimersAsync();
  await rejected;
  expect(read.mock.calls.filter(([cid]) => cid === failed)).toHaveLength(3);
  expect(store.setItem).not.toHaveBeenCalled();
  if (failed === root) expect(store.getItem).not.toHaveBeenCalled();
});

it('uses a verified HTTPS mirror and recovers from a wrong 200 response', async () => {
  fetch.mockImplementation(async url => {
    const cid = url.searchParams.get('arg');
    return new Response(cid === root ? encode({ ...manifest, name: 'wrong' }) : files.get(cid));
  });
  const result = await loadZkey('https://example.org/cat?arg={cid}', root);
  expect(result.wasmBytes).toEqual(wasm);
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(read).toHaveBeenCalledOnce();
  expect(read.mock.calls[0][0]).toBe(root);
});

it('retries only the missing part and assembles out-of-order downloads', async () => {
  const size = 8 * 1024 * 1024;
  const data = new Uint8Array(size + key.length);
  data.set(key, size);
  const first = 'QmUyadgDYLf37rDybQfNSYFTSdo2mZki2ZN7uVfjimTA3B';
  files.set(root, encode({ ...manifest, numParts: 2, totalSize: data.length, parts: [first, partCid], sha256: hash(data) }));
  let attempts = 0;
  read.mockImplementation(async cid => {
    if (cid !== first) return files.get(cid);
    if (!attempts++) throw new Error('timeout');
    return data.subarray(0, size);
  });
  const result = await loadZkey(null, root);
  expect(result.zkey.data.slice(size)).toEqual(key);
  expect(read.mock.calls.map(([cid]) => cid)).toEqual([root, wasmCid, first, partCid, first]);
});

it('recovers a missing part from a base-path mirror when shared sources are offline', async () => {
  read.mockRejectedValue(new Error('offline'));
  let attempts = 0;
  fetch.mockImplementation(async url => {
    const cid = url.pathname.split('/').pop();
    if (cid === partCid && !attempts++) return new Response(Uint8Array.of(0, 0, 0));
    return new Response(files.get(cid));
  });
  const result = await loadZkey('https://example.org/ipfs/', root);
  expect(result.zkey.data).toEqual(key);
  expect(attempts).toBe(2);
  expect(read.mock.calls.map(([cid]) => cid)).toEqual([partCid]);
});

it('ignores credential-bearing mirror URLs', async () => {
  await loadZkey('https://user@example.org/ipfs/{cid}', root);
  expect(fetch).not.toHaveBeenCalled();
});

it('rejects truncated parts before caching', async () => {
  files.set(partCid, key.slice(1));
  await expect(loadZkey(null, root)).rejects.toThrow(/size mismatch/);
  expect(store.setItem).not.toHaveBeenCalled();
});
