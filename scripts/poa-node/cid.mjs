// Poa stores the digest of a CIDv0 (dag-pb, sha2-256) in bytes32 fields.
// Keep the standalone CLI independent of the frontend and its wallet packages.
const base58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const prefix = 0x1220n << 256n

export function asCid(value) {
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (/^0x[0-9a-fA-F]{64}$/.test(text)) {
    if (!BigInt(text)) return null
    let number = prefix | BigInt(text)
    let cid = ''
    while (number) {
      cid = base58[Number(number % 58n)] + cid
      number /= 58n
    }
    return cid
  }
  const cid = text.replace(/^ipfs:\/\/(?:ipfs\/)?/, '')
  // Only direct image URIs can use a raw CIDv1, never an on-chain bytes32.
  if (/^bafkrei[a-h][a-z2-7]{50}[aeimquy4]$/.test(cid)) return cid
  if (!/^Qm[1-9A-HJ-NP-Za-km-z]{44}$/.test(cid)) return null
  let number = 0n
  for (const char of cid) number = number * 58n + BigInt(base58.indexOf(char))
  return number >> 256n === 0x1220n && number !== prefix ? cid : null
}
