import { it, expect, vi } from 'vitest';
import { connectVerifiedFetchWorker, serveVerifiedFetchWorker } from '@/lib/ipfs/verifiedFetchWorkerBridge';

// Keep the real Helia storage, routing and verification paths in the test.
// Only replace the browser's IndexedDB backing stores and network.
vi.mock('blockstore-idb', async () => {
  const { MemoryBlockstore } = await import('blockstore-core/memory');
  return { IDBBlockstore: class extends MemoryBlockstore { open() {} } };
});
vi.mock('datastore-idb', async () => {
  const { MemoryDatastore } = await import('datastore-core/memory');
  return { IDBDatastore: class extends MemoryDatastore { open() {} } };
});

it('signals a Helia root miss once, then serves the verified block locally', { timeout: 15000 }, async () => {
  // Single-block Kubo UnixFS fixture containing "hello".
  const resource = 'ipfs://QmWfVY9y3xjsixTgbd9AorQxH7VtMpzfx2HaWtsoUYecaX';
  const network = vi.fn(async url => String(url).includes('format=raw')
    ? new Response(Buffer.from('CgsIAhIFaGVsbG8YBQ==', 'base64'))
    : new Response(null, { status: 404 }));
  vi.stubGlobal('fetch', network);
  const { port1, port2 } = new MessageChannel();
  port1.start();
  port2.start();
  const { Helia } = await import('@helia/utils');
  const start = vi.spyOn(Helia.prototype, 'start');
  try {
    const { createClient } = await import('@/lib/ipfs/verifiedFetchClient');
    const ready = connectVerifiedFetchWorker(port1);
    await serveVerifiedFetchWorker(port2, createClient);
    const { verifiedFetch } = await ready;
    // The bridge only forwards blocks:get:providers:get for this exact root.
    const onCacheMiss = vi.fn();
    expect(await (await verifiedFetch(resource, { onCacheMiss })).text()).toBe('hello');
    expect(onCacheMiss).toHaveBeenCalledOnce();
    expect(network).toHaveBeenCalled();

    network.mockClear();
    onCacheMiss.mockClear();
    expect(await (await verifiedFetch(resource, { onCacheMiss })).text()).toBe('hello');
    expect(onCacheMiss).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  } finally {
    port1.close();
    port2.close();
    await start.mock.contexts[0]?.stop();
    start.mockRestore();
    vi.unstubAllGlobals();
  }
});
