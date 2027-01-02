import { createHash } from 'node:crypto'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { asCid } from './cid.mjs'

const MiB = 1024 ** 2
const alphabet = 'abcdefghijklmnopqrstuvwxyz234567'
export const releaseURL = 'https://poa.box/.well-known/poa-release.json'
const carGateway = 'https://trustless-gateway.link/ipfs/'
export const isReleaseCid = value => typeof value === 'string' &&
  (asCid(value) === value && value.startsWith('Qm') || /^bafybei[a-h][a-z2-7]{50}[aeimquy4]$/.test(value))
function base32(bytes) {
  let bits = 0, pending = 0, out = 'b'
  for (const byte of bytes) {
    bits = (bits << 8) | byte
    pending += 8
    while (pending >= 5) { pending -= 5; out += alphabet[(bits >> pending) & 31] }
  }
  if (pending) out += alphabet[(bits << (5 - pending)) & 31]
  return out
}
function cidKey(bytes) {
  const v0 = bytes.length === 34 && bytes[0] === 0x12 && bytes[1] === 32
  if (v0) bytes = Buffer.concat([Buffer.from([1, 0x70]), bytes])
  if (bytes.length !== 36 || bytes[0] !== 1 || ![0x55, 0x70].includes(bytes[1]) || bytes[2] !== 0x12 || bytes[3] !== 32)
    throw Error('Unsupported CAR CID (expected sha2-256 UnixFS/raw)')
  return base32(bytes)
}
export function canonicalRoot(cid) {
  if (!isReleaseCid(cid)) throw Error('Invalid release CID')
  if (cid.startsWith('b')) return cid
  const digits = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
  let n = 0n
  for (const c of cid) n = n * 58n + BigInt(digits.indexOf(c))
  return cidKey(Buffer.from(n.toString(16).padStart(68, '0'), 'hex'))
}
function varint(b, pos) {
  let x = 0, scale = 1
  for (let i = pos; i < b.length && i < pos + 5; i++) {
    x += (b[i] & 127) * scale
    if (b[i] < 128) {
      if (i > pos && b[i] === 0) throw Error('Noncanonical varint')
      return [x, i + 1]
    }
    scale *= 128
  }
  throw Error('Invalid varint')
}
// CARv1 header is a two-entry DAG-CBOR map, one tagged CID and version 1.
// Accept either key order; reject extra roots, duplicate keys and trailing bytes.
function carRoot(b) {
  let p = 0
  const expect = (...bytes) => { for (const x of bytes) if (b[p++] !== x) throw Error('Invalid CAR header') }
  expect(0xa2)
  let root, version
  for (let i = 0; i < 2; i++) {
    if (b[p] === 0x65 && b.subarray(p + 1, p + 6).toString() === 'roots' && !root) {
      p += 6; expect(0x81, 0xd8, 0x2a, 0x58)
      const length = b[p++]; if (![35, 37].includes(length)) throw Error('Invalid CAR root')
      expect(0); root = cidKey(b.subarray(p, p + length - 1)); p += length - 1
    } else if (b[p] === 0x67 && b.subarray(p + 1, p + 8).toString() === 'version' && !version) {
      p += 8; expect(1); version = true
    } else throw Error('Invalid CAR header')
  }
  if (!root || !version || p !== b.length) throw Error('Invalid CAR header')
  return root
}
// Decode only the protobuf fields relevant to DAG-PB links. No arbitrary
// codec traversal; raw leaves have no links. Limit all metadata work.
function fields(bytes) {
  const out = []; let p = 0
  while (p < bytes.length) {
    let tag; [tag, p] = varint(bytes, p)
    if (tag % 8 === 2) {
      let n; [n, p] = varint(bytes, p); if (n > bytes.length - p) throw Error('Truncated dag-pb')
      out.push([tag >> 3, bytes.subarray(p, p + n)]); p += n
    } else if (tag % 8 === 0) { let n; [n, p] = varint(bytes, p); out.push([tag >> 3, n]) }
    else throw Error('Unsupported dag-pb field')
    if (out.length > 50000) throw Error('Too many dag-pb fields')
  }
  return out
}
function links(bytes) {
  return fields(bytes).flatMap(([tag, value]) => {
    if (tag === 1 && Buffer.isBuffer(value)) return []
    if (tag !== 2 || !Buffer.isBuffer(value)) throw Error('Invalid dag-pb node')
    const f = fields(value)
    const hashes = f.filter(([tag]) => tag === 1)
    if (hashes.length !== 1 || !Buffer.isBuffer(hashes[0][1])) throw Error('Invalid dag-pb link')
    return [cidKey(hashes[0][1])]
  })
}

export async function verifyCar(path, cid, { signal, maxBlocks = 50000 } = {}) {
  const file = await open(path, 'r')
  try {
    let offset = 0
    const size = (await file.stat()).size
    async function frame(max) {
      signal?.throwIfAborted()
      const head = Buffer.alloc(5)
      const { bytesRead } = await file.read(head, 0, Math.min(5, size - offset), offset)
      const [length, n] = varint(head.subarray(0, bytesRead), 0)
      offset += n
      if (!length || length > max || length > size - offset) throw Error('Invalid CAR frame size')
      const bytes = Buffer.alloc(length)
      let pos = 0
      while (pos < length) {
        const { bytesRead: count } = await file.read(bytes, pos, length - pos, offset + pos)
        if (!count) throw Error('Truncated CAR')
        pos += count
      }
      offset += length
      return bytes
    }
    const root = canonicalRoot(cid)
    if (carRoot(await frame(256)) !== root) throw Error('CAR root differs from release')
    const blocks = new Map()
    let edges = 0
    while (offset < size) {
      const b = await frame(2 * MiB + 36)
      const len = b[0] === 0x12 ? 34 : 36
      const id = cidKey(b.subarray(0, len))
      const content = b.subarray(len)
      if (!createHash('sha256').update(content).digest().equals(b.subarray(len - 32, len))) throw Error('CAR block hash mismatch')
      if (blocks.has(id)) continue
      if (blocks.size >= maxBlocks) throw Error('Too many CAR blocks')
      const refs = b[0] === 0x12 || b[1] === 0x70 ? links(content) : []
      edges += refs.length
      if (edges > 100000) throw Error('Too many CAR links')
      blocks.set(id, refs)
    }
    const seen = new Set(), pending = [root]
    while (pending.length) {
      const id = pending.pop()
      if (seen.has(id)) continue
      if (!blocks.has(id)) throw Error('Incomplete CAR graph')
      seen.add(id)
      for (const link of blocks.get(id)) pending.push(link)
    }
    if (seen.size !== blocks.size) throw Error('CAR contains unrelated blocks')
    return { blocks: seen.size, bytes: size }
  } finally { await file.close() }
}

async function get(url, fetchImpl, signal, accept) {
  const response = await fetchImpl(url, { redirect: 'error', credentials: 'omit', signal,
    headers: { Accept: accept, 'Accept-Encoding': 'identity' } })
  if (response.status !== 200 || response.redirected || !response.body) {
    await response.body?.cancel(); throw Error('Release source unavailable')
  }
  return response
}
export async function syncFrontend({ config, client, home, free, signal, fetchImpl = globalThis.fetch }) {
  if (!config.frontend.enabled) return { enabled: false }
  const scope = AbortSignal.any([signal, AbortSignal.timeout(5 * 60 * 1000)].filter(Boolean))
  let cid, dir
  try {
    const manifest = await get(releaseURL, fetchImpl, scope, 'application/json')
    let text = '', bytes = 0
    for await (const b of manifest.body) {
      scope.throwIfAborted(); bytes += b.length
      if (bytes > 1024) throw Error('Oversized release manifest')
      text += Buffer.from(b).toString('utf8')
    }
    const release = JSON.parse(text)
    if (release?.version !== 1 || !isReleaseCid(release.cid)) throw Error('Invalid release manifest')
    cid = release.cid
    const pins = await client.pins()
    if ([...pins].some(pin => isReleaseCid(pin) && canonicalRoot(pin) === canonicalRoot(cid))) return { enabled: true, ok: true, cid, bytes: 0 }
    const direct = client.directPins ? await client.directPins() : new Set()
    const preexisting = [...direct].some(pin => isReleaseCid(pin) && canonicalRoot(pin) === canonicalRoot(cid))
    const { RepoSize, StorageMax } = await client.stats()
    if (![RepoSize, StorageMax].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Invalid Kubo capacity')
    const l = config.limits
    const limit = Math.min(l.frontendLimit, Math.floor(Math.min(l.storageMax, StorageMax) * 0.9) - RepoSize, Math.floor((free() - l.minFree) / 2))
    if (!Number.isSafeInteger(limit) || limit < MiB) throw Error('Release storage reserve reached')
    dir = await mkdtemp(join(home, 'release-'))
    const path = join(dir, 'release.car')
    const response = await get(carGateway + cid + '?format=car&dag-scope=all', fetchImpl, scope, 'application/vnd.ipld.car; version=1')
    const file = await open(path, 'wx', 0o600)
    let count = 0
    try {
      for await (const chunk of response.body) {
        scope.throwIfAborted(); count += chunk.length
        if (count > limit || free() < l.minFree + count) throw Error('Release exceeds storage budget')
        await file.writeFile(chunk)
      }
    } finally { await file.close() }
    await verifyCar(path, cid, { signal: scope, maxBlocks: config.profile === 'pi3' ? 10000 : 50000 })
    scope.throwIfAborted()
    if (free() < l.minFree + count) throw Error('Release storage reserve reached')
    await client.importRelease(cid, path, count, { signal: scope })
    return { enabled: true, ok: true, cid, bytes: count, newlyPinned: !preexisting }
  } catch (error) {
    return { enabled: true, ok: false, cid, error: error.message }
  } finally { if (dir) await rm(dir, { recursive: true, force: true }) }
}
