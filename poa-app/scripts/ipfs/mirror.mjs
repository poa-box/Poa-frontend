import { spawnSync } from 'node:child_process'
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync,
  rmSync, rmdirSync, statSync, writeFileSync,
} from 'node:fs'
import { isAbsolute, join, parse as parsePath, sep } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const MiB = 1024 ** 2
const partSize = 8 * MiB
const maxFile = 64 * MiB
const defaults = [
  ['PopRoleClaim', 'QmcvZPhcdLA8NQUimRzTDCqFY7y1ujbQZ6AJjdPm2NozGc'],
  ['PopRoleClaimV2', 'QmU4MJG8rAsfXrGb2sdFCBwcBCosDoVTPKUE5bXowe7Gx4'],
]
const alphabet = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'

export function cid(value) {
  if (typeof value === 'string' && /^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(value)) {
    let n = 0n
    for (const c of value) n = n * 58n + BigInt(alphabet.indexOf(c))
    if ((n >> 256n) === 0x1220n) return value
  }
  throw Error('Expected a canonical CIDv0 file root')
}

export function inventory(documents) {
  const entries = []
  for (const [i, [name, root]] of defaults.entries()) {
    const m = documents[i]
    if (m.schema !== 'pop.zkey-chunks/2' || m.name !== name ||
        m.numParts !== 78 || !Array.isArray(m.parts) || m.parts.length !== 78 ||
        !Number.isSafeInteger(m.totalSize) || Math.ceil(m.totalSize / partSize) !== 78 ||
        typeof m.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(m.sha256)) {
      throw Error('Unexpected manifest for ' + name)
    }
    entries.push({ label: name + '/manifest', cid: root, limit: 65536 },
      { label: name + '/wasm', cid: cid(m.wasmCid), limit: maxFile })
    m.parts.forEach((part, index) => entries.push({
      label: name + '/part/' + index, cid: cid(part),
      limit: Math.min(partSize, m.totalSize - index * partSize), exact: true,
    }))
  }
  if (new Set(entries.map(e => e.cid)).size !== 160) throw Error('Duplicate circuit roots')
  return entries
}

const legacy = ['add', '-Q', '--cid-version=0', '--hash=sha2-256', '--raw-leaves=false',
  '--chunker=size-262144', '--trickle=false', '--max-file-links=174']

export function kubo(repo) {
  if (!repo || !isAbsolute(repo) || !existsSync(join(repo, 'config')) || existsSync(join(repo, 'api'))) {
    throw Error('Set IPFS_PATH to an initialized, stopped, absolute Kubo repository')
  }
  function run(args, input, maxBuffer = MiB) {
    const p = spawnSync('ipfs', ['--offline', ...args], {
      env: { PATH: process.env.PATH, IPFS_PATH: repo, HOME: process.env.HOME },
      input, maxBuffer, timeout: 90000, killSignal: 'SIGKILL',
    })
    if (p.error || p.status !== 0) {
      if (args[0] === 'pin' && p.stderr?.toString().includes('is not pinned')) return Buffer.alloc(0)
      throw Error('Kubo ' + args[0] + ' failed')
    }
    return p.stdout
  }
  return {
    verify(root, bytes) {
      if (run([...legacy, '--only-hash'], bytes).toString().trim() !== root) throw Error('CID mismatch')
    },
    pinned(root) {
      return run(['pin', 'ls', '-q', '--type=recursive', root]).toString().trim() === root
    },
    read(root, limit) {
      return run(['cat', '--length=' + (limit + 1), root], undefined, limit + 1)
    },
    add(root, bytes) {
      if (run([...legacy, '--pin=true'], bytes).toString().trim() !== root) throw Error('Wrong local pin')
    },
  }
}

async function bounded(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel()
    throw Error('Response too large')
  }
  let size = 0
  const chunks = []
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit) throw Error('Response too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

export function transport(fetcher = fetch, wait = sleep) {
  return async function request(url, limit, options = {}) {
    for (let attempt = 0; attempt < 3; attempt++) {
      let delay = 1000 * 2 ** attempt
      try {
        const response = await fetcher(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(60000) })
        if (response.status === 200 || response.status === 201) return await bounded(response, limit)
        await response.body?.cancel()
        if (response.status !== 429 && (options.method === 'POST' || response.status < 500)) {
          throw Error('HTTP ' + response.status)
        }
        const retry = response.headers.get('retry-after')
        if (retry) {
          const requested = /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now()
          if (!Number.isNaN(requested)) delay = Math.max(delay, requested)
        }
        if (attempt === 2 || delay > 30000) throw Error('HTTP ' + response.status)
      } catch (error) {
        if (/^(HTTP \d{3}|Response too large)$/.test(error.message)) throw error
        // An interrupted upload might already have succeeded. Reconcile on rerun.
        if (options.method === 'POST' || attempt === 2) throw Error('Transfer failed')
      }
      await wait(delay)
    }
  }
}

export function pinata(jwt, host, request = transport(), wait = sleep) {
  if (!jwt || !host || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(host)) throw Error('Pinata configuration missing or invalid')
  const headers = { Authorization: 'Bearer ' + jwt }
  async function pinned(root) {
    const bytes = await request('https://api.pinata.cloud/data/pinList?status=pinned&cid=' + root, MiB, { headers })
    const { rows } = parse(bytes)
    if (!Array.isArray(rows) || rows.some(row => row?.ipfs_pin_hash !== root || row.date_unpinned != null)) {
      throw Error('Unexpected pin list')
    }
    return rows.length > 0
  }
  return async (root, bytes) => {
    if (!await pinned(root)) {
      const body = new FormData()
      body.set('file', new Blob([bytes]), root)
      body.set('pinataOptions', JSON.stringify({ cidVersion: 0, wrapWithDirectory: false }))
      const result = await request('https://api.pinata.cloud/pinning/pinFileToIPFS', MiB, { method: 'POST', headers, body })
      if (parse(result)?.IpfsHash !== root) throw Error('Wrong remote CID')
      for (let i = 0; !await pinned(root); i++) {
        if (i === 3) throw Error('Remote pin unconfirmed')
        await wait(2000 * 2 ** i)
      }
    }
    const copy = await request('https://' + host + '/ipfs/' + root, bytes.length)
    if (!copy.equals(bytes)) throw Error('Remote read-back mismatch')
  }
}

function parse(bytes) {
  try { return JSON.parse(bytes) } catch { throw Error('Invalid JSON') }
}

function checked(store, { cid: root, limit, exact }, bytes) {
  if (bytes.length > limit || (exact && bytes.length !== limit)) throw Error('Unexpected size')
  store.verify(root, bytes)
  return bytes
}

function pinnedBytes(store, entry) {
  if (!store.pinned(entry.cid)) throw Error('Missing recursive pin')
  return checked(store, entry, store.read(entry.cid, entry.limit))
}

export async function obtain(store, entry, request = transport()) {
  const { cid: root, limit } = entry
  const verify = bytes => checked(store, entry, bytes)
  if (store.pinned(root)) return verify(store.read(root, limit))
  if (entry.manifestBytes) return verify(entry.manifestBytes)
  try {
    return verify(await request('https://api.thegraph.com/ipfs/api/v0/cat?arg=' + root, limit))
  } catch {
    return verify(await request('https://gateway.pinata.cloud/ipfs/' + root, limit))
  }
}

export async function replicate(store, entries, remote, request, log = console.log) {
  let failed = 0
  for (const entry of entries) {
    const { cid: root, label, limit } = entry
    let stage = 'local'
    try {
      const bytes = await obtain(store, entry, request)
      if (!store.pinned(root)) {
        store.add(root, bytes)
        if (!store.pinned(root) || !store.read(root, limit).equals(bytes)) throw Error('Local pin or read-back failed')
      }
      if (remote) {
        stage = 'remote'
        await remote(root, bytes)
      }
      log('verified', label, root, bytes.length, remote ? 'local+remote' : 'local')
    } catch (error) {
      failed++
      log('failed', label, root, stage, error.message)
    }
  }
  log('verified', entries.length - failed, 'failed', failed, 'total', entries.length)
  return failed
}

// Walk the supplied path before normalizing '..' so a link cannot be hidden by it.
// Use a trusted, single-writer parent and keep the export outside the Kubo repo.
function freshDirectory(path, repo) {
  const { root } = parsePath(path)
  let parent = root || process.cwd()
  const parts = path.slice(root.length).split(sep).filter(Boolean)
  const name = parts.pop()
  if (!name || name === '.' || name === '..') throw Error('Expected a fresh export directory')
  for (const part of parts) {
    parent = join(parent, part)
    if (!lstatSync(parent).isDirectory()) throw Error('Expected a directory without symlinks')
  }
  const repository = statSync(repo)
  for (let dir = parent; ; dir = join(dir, '..')) {
    const info = statSync(dir)
    if (info.dev === repository.dev && info.ino === repository.ino) throw Error('Cannot export inside Kubo repository')
    if (dir === join(dir, '..')) break
  }
  const directory = join(parent, name)
  mkdirSync(directory, { mode: 0o700 })
  return directory
}

function exportGateway(store, entries, path, repo) {
  const directory = freshDirectory(path, repo)
  let staging
  try {
    staging = mkdtempSync(join(directory, '.staging-'))
    for (const entry of entries) {
      try {
        const bytes = pinnedBytes(store, entry)
        writeFileSync(join(staging, entry.cid), bytes, { flag: 'wx' })
      } catch (error) {
        throw Error(entry.label + ' ' + entry.cid + ' failed: ' + error.message)
      }
    }
    // Publish the entire verified route in one same-filesystem rename.
    renameSync(staging, join(directory, 'ipfs'))
  } catch (error) {
    if (staging) rmSync(staging, { recursive: true, force: true })
    rmdirSync(directory)
    throw error
  }
}

export async function main([mode, ...args], repo = process.env.IPFS_PATH, openStore = kubo) {
  const exporting = mode === '--export'
  const path = exporting && args.shift()
  if ((!exporting && !['--dry-run', '--local', '--pinata'].includes(mode)) ||
      (exporting && (!path || path.startsWith('-'))) || !args.length || args.length > 160) {
    throw Error('Use --dry-run|--local|--pinata|--export DIR followed by --email or up to 160 approved CIDv0s')
  }
  const store = openStore(repo)
  const manifest = exporting ? pinnedBytes : obtain
  const remote = mode === '--pinata' && pinata(process.env.PINATA_JWT, process.env.PINATA_GATEWAY)
  let entries
  if (args.length === 1 && args[0] === '--email') {
    const prover = readFileSync(new URL('../../src/lib/zkemail/prover.js', import.meta.url), 'utf8')
    const manifests = new Map()
    for (const [index, [name, root]] of defaults.entries()) {
      if (!prover.includes(name + ": process.env.NEXT_PUBLIC_ZKEMAIL_V" + (index + 1) + "_MANIFEST || '" + root + "'")) {
        throw Error('Review changed prover defaults before mirroring')
      }
      try {
        manifests.set(root, await manifest(store, { cid: root, limit: 65536 }))
      } catch (error) {
        throw Error(name + ' manifest ' + root + ' failed: ' + error.message)
      }
    }
    entries = inventory([...manifests.values()].map(parse))
    if (!exporting && mode !== '--dry-run') {
      for (const entry of entries) {
        if (manifests.has(entry.cid)) entry.manifestBytes = manifests.get(entry.cid)
      }
    }
  } else {
    entries = [...new Set(args.map(cid))].map(root => ({ cid: root, label: 'approved', limit: maxFile }))
  }
  if (mode === '--dry-run') console.log(JSON.stringify(entries, null, 2))
  else if (exporting) {
    exportGateway(store, entries, path, repo)
    console.log('exported', entries.length, 'verified files')
  } else if (await replicate(store, entries, remote)) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
