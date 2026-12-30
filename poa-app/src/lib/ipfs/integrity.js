import { CID } from 'multiformats/cid';
import { sha256 } from 'multiformats/hashes/sha2';
import { isResolvableIpfsReference, BYTES32_RE } from '@/lib/ipfs/imageBytes';

export function isValidIpfsCid(ref) {
  if (typeof ref !== 'string' || ref.length > 2048 || ref.trim() !== ref ||
      /[?#%\\]/.test(ref) || BYTES32_RE.test(ref) || !isResolvableIpfsReference(ref)) return false;
  const [root] = ref.split('/');
  const cid = CID.parse(root.trim());
  return root === root.trim() && CID.decode(cid.bytes).toString() === root &&
    cid.multihash.code === sha256.code && cid.multihash.size === 32 &&
    (cid.code === 0x70 || cid.code === 0x55);
}

export function gatewayOrigin(value = process.env.NEXT_PUBLIC_IPFS_GATEWAY) {
  if (!/^https:\/\/[^/?#@\\\s]+\/?$/i.test(value)) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const LEGACY_CHUNK_BYTES = 256 * 1024;
const loadLegacyLeaf = () => import('@/lib/ipfs/legacyLeaf');

// Overlap loading the codecs with a gateway request. This is speculative:
// legacyRoot still awaits the module and rejects if it is unavailable.
export function warmLegacyLeaf() {
  void loadLegacyLeaf().catch(() => {});
}

export async function legacyRoot(bytes, signal) {
  signal?.throwIfAborted();
  // In unixfs-v0-2015 a single leaf (even an empty file) is its own root.
  // Use the importer's codecs directly so avatars and metadata can be
  // verified without first fetching the importer and its DAG builders.
  if (bytes instanceof Uint8Array && bytes.byteLength <= LEGACY_CHUNK_BYTES) {
    const { encodeLegacyLeaf } = await loadLegacyLeaf();
    signal?.throwIfAborted();
    const digest = await sha256.digest(encodeLegacyLeaf(bytes));
    signal?.throwIfAborted();
    return CID.createV0(digest).toString();
  }

  // Preserve Kubo's balanced layout for multi-block files.
  const { importBytes } = await import('ipfs-unixfs-importer');
  signal?.throwIfAborted();
  const { cid } = await importBytes(bytes, {
    async put(key) {
      signal?.throwIfAborted();
      return key;
    },
  }, { profile: 'unixfs-v0-2015' });
  signal?.throwIfAborted();
  return cid.toString();
}

export async function verifyBlock(cid, bytes) {
  const digest = await sha256.digest(bytes);
  if (cid.multihash.code !== digest.code || cid.multihash.size !== digest.size ||
      !digest.digest.every((byte, i) => byte === cid.multihash.digest[i])) {
    throw new Error('IPFS block integrity check failed');
  }
}
