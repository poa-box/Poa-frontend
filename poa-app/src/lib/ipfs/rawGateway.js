import { exporter } from 'ipfs-unixfs-exporter';
import { ImageTooLargeError, readCappedBytes } from '@/lib/ipfs/imageBytes';
import { verifyBlock } from '@/lib/ipfs/integrity';

// For directory paths and CIDv1 the decoded file cannot prove its ancestry.
// Traverse only links from verified blocks, bounding both DAG and output bytes.
export async function rawGateway(origin, ref, signal, maxBytes, onBytes) {
  const store = {
    async *get(cid, { maxSize }) {
      const res = await fetch(`${origin}/ipfs/${cid}?format=raw`, {
        signal, headers: { Accept: 'application/vnd.ipld.raw' },
      });
      if (res.status !== 200) throw new Error('IPFS block unavailable');
      const bytes = await readCappedBytes(res, maxSize, onBytes);
      await verifyBlock(cid, bytes);
      yield bytes;
    },
  };
  return readUnixfsFile(store, ref, signal, maxBytes);
}

export async function readUnixfsFile(store, ref, signal, maxBytes, onBytes) {
  const blockLimit = 2 * 1024 * 1024;
  let budget = maxBytes + 2 * blockLimit;
  let requests = 64 + Math.ceil(maxBytes / 65536);
  // Charge every directory and file block, including cached Helia reads.
  const boundedStore = {
    async *get(cid) {
      signal.throwIfAborted();
      if (--requests < 0 || budget <= 0) throw new Error('IPFS traversal limit exceeded');
      const limit = Math.min(blockLimit, budget);
      let size = 0;
      // Helia forwards maxSize to its trustless broker before caching.
      // Recheck here for cached blocks and stores returning multiple chunks.
      for await (const chunk of store.get(cid, { signal, maxSize: limit })) {
        signal.throwIfAborted();
        size += chunk.byteLength;
        budget -= chunk.byteLength;
        if (size > limit || budget < 0) throw new Error('IPFS traversal limit exceeded');
        if (chunk.byteLength) onBytes?.();
        yield chunk;
      }
    },
  };
  const options = { signal, blockReadConcurrency: 1 };
  const entry = await exporter(ref, boundedStore, options);
  if (!['file', 'raw'].includes(entry.type)) throw new Error('Expected an IPFS file');
  if (entry.size > maxBytes) throw new ImageTooLargeError(maxBytes, Number(entry.size));
  const bytes = new Uint8Array(Number(entry.size));
  let offset = 0;
  for await (const chunk of entry.content(options)) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  if (offset !== bytes.length) throw new Error('Incomplete IPFS file');
  return bytes;
}
