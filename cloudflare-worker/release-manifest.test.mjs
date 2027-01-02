import test from 'node:test';
import assert from 'node:assert/strict';
import { releaseResponse } from './release-manifest.mjs';
const cid = 'bafybeib2z25nayam354xv3cjagudop5t62354ka2tu6lr7brbuo6lp6h54';
test('manifest represents the configured deployment and is never cached', async () => {
  const res = releaseResponse('GET', cid);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), { version: 1, cid });
  const head = releaseResponse('HEAD', cid);
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
});
test('placeholder, invalid CID and unexpected methods fail closed', () => {
  for (const v of [undefined, 'placeholder', 'https://other.example/']) assert.equal(releaseResponse('GET', v).status, 503);
  assert.equal(releaseResponse('POST', cid).status, 405);
});
