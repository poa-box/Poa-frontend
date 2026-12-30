import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { IPFSprovider, useIPFScontext } from '@/context/ipfsContext';
import { hybridFetchBytes } from '@/lib/ipfs/hybridFetch';
import { legacyRoot } from '@/lib/ipfs/integrity';
import { recordOutcome } from '@/lib/ipfs/ipfsMetrics';
import { fetchVerifiedFile } from '@/lib/ipfs/verifiedFileCache';

vi.mock('@/lib/ipfs/hybridFetch', () => ({ hybridFetchBytes: vi.fn() }));
vi.mock('@/lib/ipfs/ipfsMetrics', () => ({ recordOutcome: vi.fn() }));

const data = new TextEncoder().encode('{"hello":1}');
const cid = await legacyRoot(data);
const cap = 256 * 1024;
const prefix = 'https://example.org/.poa-verified-files/v1/';
const key = prefix + cid;
const load = (id = cid, limit = cap) => fetchVerifiedFile(id, limit, bytes => bytes);
let entries, cache, open;

function provider() {
  let api;
  function Reader() {
    api = useIPFScontext();
    return null;
  }
  renderToStaticMarkup(<IPFSprovider><Reader /></IPFSprovider>);
  return api;
}

beforeEach(() => {
  entries = new Map();
  cache = {
    match: vi.fn(async req => entries.get(req.url)?.clone()),
    keys: async () => Array.from(entries.keys(), url => new Request(url)),
    delete: vi.fn(async req => entries.delete(req.url)),
    put: vi.fn(async (req, res) => entries.set(req.url, res)),
  };
  open = vi.fn(async () => cache);
  let tail = Promise.resolve();
  const locks = { request: (_, options, fn = options) => {
    const next = tail.then(fn);
    tail = next.catch(() => {});
    return next;
  } };
  vi.stubGlobal('window', {
    location: { origin: 'https://example.org' }, caches: { open }, navigator: { locks },
  });
  hybridFetchBytes.mockResolvedValue(data);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  vi.useRealTimers();
});

it('shares a cold read, then serves fresh providers offline with type checks and separate metrics', async () => {
  const first = provider();
  await Promise.all([first.fetchFromIpfs(cid), first.fetchFromIpfs(cid)]);
  expect(hybridFetchBytes).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => expect(entries.has(key)).toBe(true));
  expect(open).toHaveBeenCalledWith('poa-verified-files-v1');
  expect(cache.put.mock.calls[0][0].credentials).toBe('omit');
  hybridFetchBytes.mockRejectedValue(new Error('offline'));
  await expect(provider().fetchFromIpfs(cid)).resolves.toEqual({ hello: 1 });
  expect(recordOutcome).toHaveBeenCalledWith('fileCache');
  await expect(provider().fetchImageFromIpfs(cid)).rejects.toThrow();
  expect(hybridFetchBytes).toHaveBeenCalledTimes(1);
});

it('creates a new blob from a verified cached avatar and rejects it as JSON', async () => {
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0);
  const id = await legacyRoot(png);
  entries.set(prefix + id, new Response(png));
  const api = provider();
  const url = await api.fetchImageFromIpfs(id);
  expect(api.peekImage(id)).toBe(url);
  URL.revokeObjectURL(url);
  await expect(api.fetchFromIpfs(id)).rejects.toThrow();
  expect(hybridFetchBytes).not.toHaveBeenCalled();
});

it.each([
  () => new Response('{"hello":2}'),
  () => new Response(data, { status: 500 }),
  () => new Response(data, { headers: { 'Content-Length': '3' } }),
  () => new Response(new Uint8Array(cap + 1), { headers: { 'Content-Length': '1' } }),
  () => new Response(new Uint8Array(cap + 1)),
])('deletes forged, stale, failed or oversized entries even when offline (%#)', async make => {
  entries.set(key, make());
  hybridFetchBytes.mockRejectedValue(new Error('offline'));
  await expect(load()).rejects.toThrow('offline');
  expect(entries.has(key)).toBe(false);
  expect(recordOutcome).not.toHaveBeenCalled();
});

it('never buffers a non-streaming response or exceeds a smaller caller limit', async () => {
  const arrayBuffer = vi.fn();
  cache.match.mockResolvedValueOnce({ status: 200, arrayBuffer });
  hybridFetchBytes.mockRejectedValue(new Error('miss'));
  await expect(load()).rejects.toThrow('miss');
  expect(arrayBuffer).not.toHaveBeenCalled();
  entries.set(key, new Response(data));
  await expect(load(cid, 2)).rejects.toThrow('miss');
  expect(hybridFetchBytes).toHaveBeenLastCalledWith(cid, { maxBytes: 2 });
  await expect(load(cid, data.length)).resolves.toEqual(data);
});

it('evicts only scoped oldest entries across concurrent writes at capacity', async () => {
  const foreign = 'https://example.org/elsewhere';
  entries.set(foreign, new Response());
  for (let i = 0; i < 64; i++) entries.set(prefix + i, new Response());
  const full = new Uint8Array(cap);
  const other = await legacyRoot(full);
  hybridFetchBytes.mockImplementation(async id => id === cid ? data : full);
  await Promise.all([load(), load(other), load()]);
  await vi.waitFor(() => expect(entries.has(key) && entries.has(prefix + other)).toBe(true));
  expect(cache.put).toHaveBeenCalledTimes(2);
  expect(entries.size).toBe(65);
  expect(entries.has(foreign)).toBe(true);
  expect(entries.has(prefix + 0) || entries.has(prefix + 1)).toBe(false);
});

it('skips paths, invalid limits, nonlegacy references and credentials', async () => {
  for (const id of [cid + '/avatar', cid + '?secret', 'https://user:pass@example.org/' + cid, 'bad']) {
    await load(id);
  }
  await load(cid, 0);
  expect(open).not.toHaveBeenCalled();
});

it('never persists oversized, mismatched or rejected content', async () => {
  hybridFetchBytes.mockResolvedValueOnce(new Uint8Array(cap + 1))
    .mockResolvedValueOnce(Uint8Array.of(1));
  await load();
  await load();
  const invalid = Uint8Array.of(1);
  hybridFetchBytes.mockResolvedValue(invalid);
  await expect(provider().fetchFromIpfs(await legacyRoot(invalid))).rejects.toThrow();
  await vi.dynamicImportSettled();
  expect(cache.put).not.toHaveBeenCalled();
});

it('tolerates denied storage, quota failures, and SSR', async () => {
  cache.put.mockRejectedValue(new Error('quota'));
  await expect(load()).resolves.toBe(data);
  await vi.waitFor(() => expect(cache.put).toHaveBeenCalled());
  open.mockRejectedValue(new Error('denied'));
  await expect(load()).resolves.toBe(data);
  Object.defineProperty(window, 'caches', { get() { throw new Error('denied'); } });
  await expect(load()).resolves.toBe(data);
  vi.unstubAllGlobals();
  await expect(load()).resolves.toBe(data);
});

it('bounds stalled storage and cancels stalled streams', async () => {
  vi.useFakeTimers();
  open.mockReturnValueOnce(new Promise(() => {}));
  const cancel = vi.fn();
  cache.match.mockResolvedValueOnce(new Response(new ReadableStream({ cancel })));
  hybridFetchBytes.mockRejectedValue(new Error('offline'));
  const done = Promise.all([expect(load()).rejects.toThrow('offline'), expect(load()).rejects.toThrow('offline')]);
  await vi.advanceTimersByTimeAsync(110);
  await done;
  expect(cancel).toHaveBeenCalled();
});

it('does not delete a concurrent repair after reading stale bytes', async () => {
  cache.match.mockResolvedValueOnce(new Response('stale'));
  entries.set(key, new Response(data));
  await expect(load()).resolves.toEqual(data);
  expect(cache.delete).not.toHaveBeenCalled();
  expect(hybridFetchBytes).not.toHaveBeenCalled();
});
