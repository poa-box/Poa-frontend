import { encode as encodeDagPb } from '@ipld/dag-pb';
import { UnixFS } from 'ipfs-unixfs';

export function encodeLegacyLeaf(bytes) {
  const file = new UnixFS({ type: 'file', data: bytes });
  return encodeDagPb({ Data: file.marshal(), Links: [] });
}
