import { createHash } from 'node:crypto'
function varint(n) {
  const b = []
  while (n >= 128) { b.push((n & 127) | 128); n >>>= 7 }
  return Buffer.from([...b, n])
}
export const frame = b => Buffer.concat([varint(b.length), b])
export function block(codec, data) {
  const cid = Buffer.concat([Buffer.from([1, codec, 0x12, 32]), createHash('sha256').update(data).digest()])
  return { cid, data }
}
function base32(bytes) {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz234567'
  let bits = [...bytes].map(x => x.toString(2).padStart(8, '0')).join('')
  bits += '0'.repeat((5 - bits.length % 5) % 5)
  return 'b' + bits.match(/.{5}/g).map(x => alphabet[parseInt(x, 2)]).join('')
}
export function fixture() {
  const leaf = block(0x55, Buffer.from('hello'))
  // UnixFS directory (Data.Type=Directory) containing one raw file.
  const link = Buffer.concat([Buffer.from([0x0a, 36]), leaf.cid, Buffer.from([0x12, 1, 97, 0x18, 5])])
  const root = block(0x70, Buffer.concat([Buffer.from([0x12]), frame(link), Buffer.from([0x0a, 2, 8, 1])]))
  const header = frame(Buffer.concat([Buffer.from([0xa2, 0x65]), Buffer.from('roots'),
    Buffer.from([0x81, 0xd8, 0x2a, 0x58, 37, 0]), root.cid, Buffer.from([0x67]), Buffer.from('version'), Buffer.from([1])]))
  const rootFrame = frame(Buffer.concat([root.cid, root.data]))
  const leafFrame = frame(Buffer.concat([leaf.cid, leaf.data]))
  return { cid: base32(root.cid), header, rootFrame, leafFrame, car: Buffer.concat([header, rootFrame, leafFrame]) }
}
