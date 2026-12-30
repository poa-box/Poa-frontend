import { encode, prepare } from '@ipld/dag-pb';
import { CID } from 'multiformats/cid';
import { sha256 } from 'multiformats/hashes/sha2';
import { describe, expect, it } from 'vitest';
import { verifyBlock } from '@/lib/ipfs/integrity';
import { readUnixfsFile } from '@/lib/ipfs/rawGateway';

// A verified blockstore like Helia's, with a tiny file under nested directories.
async function directoryChain(depth, padding = 0) {
  const blocks = new Map();
  const reads = [];
  const file = CID.parse('QmWfVY9y3xjsixTgbd9AorQxH7VtMpzfx2HaWtsoUYecaX');
  blocks.set(file.toString(), Buffer.from('CgsIAhIFaGVsbG8YBQ==', 'base64'));
  let root = file;
  for (let i = 0; i < depth; i++) {
    const links = [{ Name: 'a', Hash: root.toString() }];
    if (padding) links.push({ Name: 'z'.repeat(padding), Hash: file.toString() });
    const bytes = encode(prepare({ Data: Uint8Array.of(8, 1), Links: links }));
    root = CID.createV0(await sha256.digest(bytes));
    blocks.set(root.toString(), bytes);
  }
  const store = {
    async *get(cid, options) {
      reads.push({ cid: cid.toString(), ...options });
      const bytes = blocks.get(cid.toString());
      await verifyBlock(cid, bytes);
      yield bytes;
    },
  };
  return { store, reads, ref: root + '/a'.repeat(depth), file: file.toString() };
}

describe('worker UnixFS traversal', () => {
  it.each([
    [66, 0, 65],
    [5, 1024 * 1024, 4],
    [1, 2 * 1024 * 1024, 1],
  ])('bounds %i directories with %i padding bytes before reading the file', async (depth, padding, count) => {
    const { store, reads, ref, file } = await directoryChain(depth, padding);
    const { signal } = new AbortController();
    await expect(readUnixfsFile(store, ref, signal, 5)).rejects.toThrow(/traversal limit/);
    expect(reads).toHaveLength(count);
    expect(reads.every(read => read.signal === signal && read.cid !== file)).toBe(true);
    if (depth === 5) expect(reads.at(-1).maxSize).toBeLessThan(padding);
  });

  it('propagates cancellation and gives a new retrieval its own budget', async () => {
    const { store, reads, ref } = await directoryChain(3);
    const controller = new AbortController();
    await expect(readUnixfsFile(store, ref, controller.signal, 5, () => controller.abort()))
      .rejects.toMatchObject({ name: 'AbortError' });
    expect(reads).toHaveLength(1);
    expect(reads[0].signal.aborted).toBe(true);
    const bytes = await readUnixfsFile(store, ref, new AbortController().signal, 5);
    expect(new TextDecoder().decode(bytes)).toBe('hello');
  });
});
