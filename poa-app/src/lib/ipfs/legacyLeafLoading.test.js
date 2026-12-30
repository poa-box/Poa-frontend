import { expect, it, vi } from 'vitest';
import { legacyRoot, warmLegacyLeaf } from '@/lib/ipfs/integrity';

// Isolate the failed chunk from tests that have already loaded the real
// codecs. Preloading must neither leak a rejection nor bypass verification.
const { loadLeaf, loadImporter } = vi.hoisted(() => ({
  loadLeaf: vi.fn(() => { throw new Error('offline'); }),
  loadImporter: vi.fn(() => { throw new Error('unexpected importer'); }),
}));
vi.mock('@/lib/ipfs/legacyLeaf', loadLeaf);
vi.mock('ipfs-unixfs-importer', loadImporter);

it('warms only the leaf codec and fails closed when its chunk is unavailable', async () => {
  warmLegacyLeaf();
  await vi.dynamicImportSettled();
  expect(loadLeaf).toHaveBeenCalled();
  await expect(legacyRoot(new Uint8Array(262144))).rejects.toThrow();
  expect(loadImporter).not.toHaveBeenCalled();
});
