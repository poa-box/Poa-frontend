import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, existsSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { request } from 'node:http'
import { asCid } from './cid.mjs'

export const MiB = 1024 ** 2
export function save(path, data) {
  const tmp = path + '.' + randomUUID()
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
  renameSync(tmp, path)
}
export const load = path => JSON.parse(readFileSync(path, 'utf8'))

export function profile(pi) {
  return pi
    ? { workers: 1, memory: '160MiB', cores: 2, interval: 3600, batch: 128, budget: 64 * MiB }
    : { workers: 3, memory: '256MiB', cores: 2, interval: 3600, batch: 512, budget: 256 * MiB }
}

export function daemonEnv(home, pi) {
  const { memory, cores } = typeof pi === 'object' ? pi : profile(pi)
  return { ...process.env, IPFS_PATH: join(home, 'ipfs'), GOMEMLIMIT: memory,
    GOMAXPROCS: String(cores), GOLOG_LOG_LEVEL: 'error', DO_NOT_TRACK: '1', IPFS_TELEMETRY: 'off' }
}

export function binary(home) {
  const local = join(home, 'bin', 'ipfs')
  return existsSync(local) ? local : 'ipfs'
}

export function applyStorageTarget(home, bytes) {
  const path = join(home, 'ipfs/config')
  const config = load(path)
  // Kubo's own GC watermark is a target, not an enforced quota.
  const value = String(bytes) + 'B'
  if (config.Datastore.StorageMax !== value) {
    config.Datastore.StorageMax = value
    save(path, config)
  }
}

export function validateRepo(home) {
  const repo = join(home, 'ipfs')
  const config = load(join(repo, 'config'))
  if (realpathSync(repo) !== repo || config.Addresses.API !== '/unix' + home + '/ipfs-api.sock' ||
      config.Gateway.NoFetch !== true || config.Gateway.NoDNSLink !== true ||
      !/^\/ip4\/127\.0\.0\.1\/tcp\/\d+$/.test(config.Addresses.Gateway) ||
      config.Provide.Strategy !== 'pinned') throw Error('Expected a dedicated Poa Kubo repository with private API and local-only gateway')
}

export function initRepo(home, pi) {
  const repo = join(home, 'ipfs')
  if (existsSync(repo)) {
    // Adopt only the earlier Poa snapshot installation, never the default IPFS repo.
    if (!existsSync(join(home, 'ipfs-allowlist.json'))) throw Error('Refusing to take over an existing repository')
    validateRepo(home)
    if (pi) throw Error('The Pi profile requires a fresh dedicated repository')
    return
  }
  const run = (...args) => execFileSync(binary(home), args, { env: daemonEnv(home, pi), encoding: 'utf8', timeout: 30000 })
  run('init', '--empty-repo', '--profile=lowpower,randomports,unixfs-v0-2015')
  const path = join(repo, 'config')
  const config = load(path)
  Object.assign(config.Addresses, { API: '/unix' + home + '/ipfs-api.sock', Gateway: '/ip4/127.0.0.1/tcp/8180' })
  Object.assign(config.Gateway, { NoFetch: true, NoDNSLink: true, ExposeRoutingAPI: false })
  config.Datastore.StorageMax = '2GB'
  config.Provide = { Enabled: true, Strategy: 'pinned' }
  if (pi) {
    config.Swarm.ConnMgr = { Type: 'basic', LowWater: 12, HighWater: 24, GracePeriod: '1m' }
    config.Provide.DHT = { MaxWorkers: 2, DedicatedPeriodicWorkers: 1, DedicatedBurstWorkers: 0,
      MaxProvideConnsPerWorker: 4 }
    config.Import = { ...config.Import, FastProvideRoot: false, FastProvideDAG: false }
  }
  save(path, config)
  validateRepo(home)
  const initial = run('--offline', 'pin', 'ls', '--type=recursive', '-q').trim()
  if (initial) {
    const empty = run('--offline', 'files', 'stat', '--hash', '/').trim()
    if (initial !== empty) throw Error('Unexpected initial Kubo pins')
    run('--offline', 'pin', 'rm', initial)
  }
}

// Canonical UnixFS v0 without links, mode, or mtime. Only used for a single
// dag-pb chunk. Kubo remains the importer and independently returns its CID.
function singleChunkFrame(byteLength) {
  function varint(n) {
    const out = []
    while (n >= 128) {
      out.push((n & 127) | 128)
      n >>>= 7
    }
    return [...out, n]
  }
  const size = varint(byteLength)
  // UnixFS Data { Type: File, Data: optional bytes, filesize: uint64 }
  const file = byteLength ? [0x08, 0x02, 0x12, ...size] : [0x08, 0x02]
  const tail = Buffer.from([0x18, ...size])
  const length = file.length + byteLength + tail.length
  const header = Buffer.from([0x0a, ...varint(length), ...file]) // PBNode.Data
  return { header, tail }
}

function singleChunkCid(bytes) {
  const { header, tail } = singleChunkFrame(bytes.length)
  const hash = createHash('sha256').update(header).update(bytes).update(tail)
  return asCid('0x' + hash.digest('hex'))
}

function singleChunkBytes(block) {
  // Read just enough of PBNode.Data to find a candidate payload length.
  // Neither length can occupy more than three bytes for a 256 KiB chunk.
  let offset = 1
  function readLength() {
    let n = 0
    for (let shift = 0; shift <= 14; shift += 7) {
      const b = block[offset++]
      n |= (b & 127) << shift
      if (b < 128) return n
    }
    throw Error('Expected a single-block file')
  }
  const length = readLength()
  if (length !== block.length - offset) throw Error('Expected a single-block file')
  offset += 2 // UnixFS File type
  const size = block[offset++] === 0x12 ? readLength() : 0
  // Compare all framing bytes against the same canonical encoding used for
  // verification. Links, extra fields and non-minimal lengths are rejected.
  const { header, tail } = singleChunkFrame(size)
  const end = header.length + size
  if (size > 262144 || block.length !== end + tail.length ||
      !block.subarray(0, header.length).equals(header) || !block.subarray(end).equals(tail)) {
    throw Error('Expected a single-block file')
  }
  return block.subarray(header.length, end)
}

function rawImageCid(bytes) {
  // CIDv1, raw, sha2-256, length 32. Base32 encodes these 36 bytes as 58
  // digits with two zero bits on the right. Include the leading zero digit.
  const digest = createHash('sha256').update(bytes).digest('hex')
  let bits = BigInt('0x01551220' + digest) << 2n
  let encoded = ''
  for (let i = 0; i < 58; i++) {
    encoded = 'abcdefghijklmnopqrstuvwxyz234567'[Number(bits & 31n)] + encoded
    bits >>= 5n
  }
  return 'b' + encoded
}

// Reuse the local socket. No extra Go process or temporary file per CID.
export function kubo(home) {
  const socketPath = join(home, 'ipfs-api.sock')
  async function rpc(method, params = {}, bytes, max = 2 * MiB, { expected, signal, upload } = {}) {
    const timeout = AbortSignal.timeout(upload ? 240000 : 35000)
    return new Promise((resolve, reject) => {
      const req = request({ method: 'POST', socketPath, signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        path: '/api/v0/' + method + '?' + new URLSearchParams(params),
      }, res => {
        const chunks = []
        let n = 0
        res.on('error', reject)
        res.on('data', chunk => {
          n += chunk.length
          if (n > max) return res.destroy(Error('Oversized Kubo response'))
          // Compare pin read-back directly against the source without retaining
          // chunks or concatenating another copy of a multi-MiB file.
          if (!expected) chunks.push(chunk)
          else if (expected.compare(chunk, 0, chunk.length, n - chunk.length, n) !== 0) {
            res.destroy(Error('Read-back failed'))
          }
        })
        res.on('end', () => {
          if (res.statusCode !== 200 || res.trailers['x-stream-error']) return reject(Error('Kubo failed ' + method))
          if (expected) return n === expected.length ? resolve() : reject(Error('Read-back failed'))
          const body = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, n)
          try {
            if (method === 'dag/import') return resolve(body.toString('utf8').trim().split(/\n/).filter(Boolean).map(line => JSON.parse(line)))
            resolve(method === 'block/get' ? body : JSON.parse(body))
          } catch (err) { reject(err) }
        })
      })
      req.on('error', reject)
      if (!bytes && !upload) return req.end()
      const boundary = randomUUID()
      const header = Buffer.from('--' + boundary + '\r\nContent-Disposition: form-data; name="file"; filename="data"\r\nContent-Type: application/octet-stream\r\n\r\n')
      const footer = Buffer.from('\r\n--' + boundary + '--\r\n')
      req.setHeader('Content-Type', 'multipart/form-data; boundary=' + boundary)
      req.setHeader('Content-Length', header.length + (upload?.size ?? bytes.length) + footer.length)
      req.write(header)
      if (upload) {
        const stream = createReadStream(upload.path)
        stream.on('error', err => req.destroy(err))
        req.on('close', () => stream.destroy())
        stream.on('end', () => req.end(footer))
        stream.pipe(req, { end: false })
      } else {
        req.write(bytes)
        req.end(footer)
      }
    })
  }
  async function add(cid, bytes, onlyHash, { signal } = {}) {
    signal?.throwIfAborted()
    if (typeof cid !== 'string' || asCid(cid) !== cid) throw Error('Invalid content identifier')
    const raw = cid.startsWith('b')
    if (onlyHash && raw && bytes.length <= MiB) return rawImageCid(bytes) === cid
    if (onlyHash && !raw && bytes.length <= 262144) return singleChunkCid(bytes) === cid
    const result = await rpc('add', {
      'cid-version': raw ? 1 : 0, hash: 'sha2-256', 'raw-leaves': raw, trickle: false,
      chunker: raw ? 'size-1048576' : 'size-262144', 'max-file-links': 174,
      'only-hash': onlyHash, pin: false, progress: false,
    }, bytes, undefined, { signal })
    return result.Hash === cid
  }
  const namedPins = async () => (await rpc('pin/ls', { type: 'recursive', stream: false, names: true }, undefined, 8 * MiB)).Keys ?? {}
  return {
    namedPins,
    directPins: async () => new Set(Object.keys((await rpc('pin/ls', { type: 'direct', stream: false }, undefined, 8 * MiB)).Keys ?? {})),
    async removeOwned(cid, name, { signal } = {}) {
      const current = (await namedPins())[cid]
      if (current?.Type !== 'recursive' || current?.Name !== name) return false
      const { Pins } = await rpc('pin/rm', { arg: cid, recursive: true }, undefined, undefined, { signal })
      return Pins?.includes(cid) === true
    },
    async importRelease(cid, path, size, { signal } = {}) {
      // CAR verified locally before this call; all reachable blocks are included.
      // Pin roots in the import operation itself, under Kubo's GC lock.
      const results = await rpc('dag/import', { 'pin-roots': true, silent: false, 'fast-provide-root': false, 'fast-provide-dag': false }, undefined, 2 * MiB, { signal, upload: { path, size } })
      if (results.some(result => result.Root?.PinErrorMsg)) throw Error('Kubo could not pin release root')
      const pins = await namedPins()
      if (!pins[cid]) throw Error('Kubo did not confirm release pin')
      // Name the newly installed root. Retention checks the name before removal.
      await rpc('pin/add', { arg: cid, recursive: true, name: 'poa-frontend' }, undefined, undefined, { signal })
    },
    stats: () => rpc('repo/stat', { 'size-only': true }),
    // Measure the union of recursively pinned DAGs, not their summed sizes.
    // A bounded, offline request must never fetch missing blocks or pin data.
    async pinStats({ signal, maxRoots = 4096 } = {}) {
      const roots = Object.keys((await rpc('pin/ls', { type: 'recursive', stream: false, offline: true }, undefined, 8 * MiB, { signal })).Keys ?? {})
      const direct = (await rpc('pin/ls', { type: 'direct', stream: false, offline: true }, undefined, 8 * MiB, { signal })).Keys ?? {}
      const directPins = Object.keys(direct).length
      if (roots.length > maxRoots) throw Error('Pin measurement root limit reached')
      if (!roots.length) return { bytes: 0, blocks: 0, sharedBytes: 0, roots: 0, directPins, byRoot: new Map() }
      const query = new URLSearchParams({ progress: 'false', offline: 'true' })
      for (const root of roots) query.append('arg', root)
      const result = await rpc('dag/stat', query, undefined, 2 * MiB, { signal })
      const valid = value => Number.isSafeInteger(value) && value >= 0
      if (!valid(result.UniqueBlocks) || !Array.isArray(result.DagStats) || result.DagStats.length !== roots.length) throw Error('Incomplete pin measurement summary')
      // Kubo omits zero-valued per-DAG Size (e.g. the empty raw block).
      // Require a positive block count before accepting the omitted zero.
      const byRoot = new Map(result.DagStats.map(row => [typeof row.Cid === 'string' ? row.Cid : row.Cid?.['/'],
        Object.hasOwn(row, 'Size') ? row.Size : valid(row.NumBlocks) && row.NumBlocks > 0 ? 0 : undefined]))
      if (byRoot.size !== roots.length || roots.some(root => !valid(byRoot.get(root)))) throw Error('Incomplete pin measurement roots')
      // Kubo's JSON representation omits zero-valued size fields. Only allow
      // an omitted aggregate when all the other statistics establish zero.
      const summed = [...byRoot.values()].reduce((sum, size) => sum + size, 0)
      const bytes = Object.hasOwn(result, 'TotalSize') ? result.TotalSize : summed === 0 ? 0 : undefined
      const sharedBytes = Object.hasOwn(result, 'SharedSize') ? result.SharedSize : bytes === summed ? 0 : undefined
      if (!valid(summed) || !valid(bytes) || !valid(sharedBytes) || bytes > summed) throw Error('Inconsistent pin measurement sizes')
      return { bytes, blocks: result.UniqueBlocks, sharedBytes, roots: roots.length, directPins, byRoot }
    },
    async networkStats({ signal } = {}) {
      const [peers, bw] = await Promise.all([
        rpc('swarm/peers', {}, undefined, 2 * MiB, { signal }),
        rpc('stats/bw', { poll: false }, undefined, undefined, { signal }),
      ])
      if (!Array.isArray(peers.Peers ?? []) || ![bw.TotalIn, bw.TotalOut].every(n => Number.isSafeInteger(n) && n >= 0)) throw Error('Invalid network measurement')
      return { peers: (peers.Peers ?? []).length, received: bw.TotalIn, sent: bw.TotalOut }
    },
    pins: async () => new Set(Object.keys((await rpc('pin/ls', { type: 'recursive', stream: false }, undefined, 8 * MiB)).Keys ?? {})),
    async ready() {
      if (!statSync(socketPath).isSocket()) throw Error('Missing Kubo socket')
      const { ID } = await rpc('id')
      if (!ID || ID !== load(join(home, 'ipfs/config')).Identity.PeerID) throw Error('Wrong Kubo peer')
    },
    // Ask Kubo for the root block only. Do not walk a directory or an
    // arbitrary linked graph from an indexer-controlled digest.
    async peerFile(cid, { signal } = {}) {
      signal?.throwIfAborted()
      if (typeof cid !== 'string' || asCid(cid) !== cid) throw Error('Invalid peer root')
      const raw = cid.startsWith('b')
      const max = raw ? MiB : 262144 + 14 // largest canonical UnixFS frame
      const block = await rpc('block/get', { arg: cid, timeout: '15s' }, undefined, max, { signal })
      return raw ? block : singleChunkBytes(block)
    },
    verify: (cid, bytes, options) => add(cid, bytes, true, options),
    async pin(cid, bytes, { signal } = {}) {
      if (!await add(cid, bytes, false, { signal })) throw Error('Wrong local CID')
      await rpc('cat', { arg: cid, length: bytes.length + 1 }, undefined, bytes.length, { expected: bytes, signal })
      // Only commit a pin after read-back. An interruption leaves at most
      // unpinned blocks for GC and the next sync will retry the file.
      const { Pins } = await rpc('pin/add', { arg: cid, recursive: true, name: 'poa-community' }, undefined, undefined, { signal })
      if (!Pins?.includes(cid)) throw Error('Kubo did not confirm the pin')
    },
  }
}
