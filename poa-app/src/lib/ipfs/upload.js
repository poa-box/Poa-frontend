import { bytes32ToIpfsCid, ipfsCidToBytes32 } from '@/lib/ipfs/cidBytes32';
import { readCappedBytes } from '@/lib/ipfs/imageBytes';
import { legacyRoot } from '@/lib/ipfs/integrity';

const API = 'https://api.thegraph.com/ipfs/api/v0';
const MAX_RECEIPT_BYTES = 64 * 1024;
export const MAX_DOCUMENT_BYTES = 16 * 1024 * 1024;

// Include the response body in the deadline, even for a stalled reader.
async function request(operation) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      operation(controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new DOMException('IPFS request timed out', 'TimeoutError'));
          controller.abort();
        }, 20000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function retry(operation, isUpload = false) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await request(operation);
    } catch (error) {
      if (attempt === 3 || (isUpload && error.name === 'TimeoutError')) throw error;
      const base = error.rateLimited ? 15000 : 1500;
      const delay = base * 2 ** attempt + Math.floor(Math.random() * 1000);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

async function checkStatus(response) {
  if (!response.ok) {
    // Detect Cloudflare's longer cooldown without logging the response.
    const body = await readCappedBytes(response, MAX_RECEIPT_BYTES).catch(() => null);
    const error = new Error(`IPFS request failed (HTTP ${response.status})`);
    error.rateLimited = response.status === 429 ||
      (body && /\b1015\b|rate.?limit|too many requests|access denied/i.test(new TextDecoder().decode(body)));
    throw error;
  }
}

export async function uploadVerified(content) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: 'application/json' });
  if (blob.size > MAX_DOCUMENT_BYTES) throw new RangeError('IPFS upload too large');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const expected = await legacyRoot(bytes);
  const form = new FormData();
  form.append('file', blob, content?.name || 'metadata.json');

  const response = await retry(async signal => {
    const res = await fetch(`${API}/add`, { method: 'POST', body: form, signal });
    await checkStatus(res);
    // Once add succeeds, no receipt or read-back failure may replay it.
    return readCappedBytes(res, MAX_RECEIPT_BYTES).catch(() => null);
  }, true);
  let receipt;
  try {
    receipt = JSON.parse(new TextDecoder().decode(response));
  } catch {
    throw new Error('Invalid IPFS upload receipt');
  }
  if (receipt?.Hash !== expected || bytes32ToIpfsCid(ipfsCidToBytes32(expected)) !== expected) {
    throw new Error('IPFS upload root mismatch');
  }

  await retry(async signal => {
    const res = await fetch(`${API}/cat?arg=${expected}`, { cache: 'no-store', signal });
    await checkStatus(res);
    const back = await readCappedBytes(res, bytes.length);
    if (back.length !== bytes.length || !back.every((byte, i) => byte === bytes[i])) {
      throw new Error('IPFS read-back mismatch');
    }
  });
  return { path: expected, size: receipt.Size };
}
