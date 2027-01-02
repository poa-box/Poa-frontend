import test from 'node:test';
import assert from 'node:assert/strict';
import { retrieve } from './retrieve.mjs';

const cid = 'QmcvZPhcdLA8NQUimRzTDCqFY7y1ujbQZ6AJjdPm2NozGc';
const raw = 'bafkreiflezpk3kjz6zsv23pbvowtatnd5hmqfkdro33x5mh2azlhne3ah4';
const graph = 'https://api.thegraph.com/ipfs/api/v0/cat?arg=' + cid;
const pinata = 'https://gateway.pinata.cloud/ipfs/' + cid;
const verify = async bytes => bytes.equals(Buffer.from('good'));

test('rejects alternate encodings, paths and invalid inputs before fetching', async () => {
  let calls = 0;
  const fetchImpl = async () => { calls++; };
  for (const id of [null, undefined, {}, '', 'Qm' + '0'.repeat(44), 'ipfs://' + cid,
    cid + '/index', cid + '?a=b', '0x' + '1'.repeat(64), 'https://example.com',
    raw.toUpperCase(), raw + '/image', raw.slice(0, -1) + '5', 'ipfs://' + raw]) {
    await assert.rejects(retrieve(id, { verify, fetchImpl }), /canonical file CID/);
  }
  for (const limit of [0, -1, 1.2, NaN, Infinity, 64 * 1024 * 1024 + 1]) {
    await assert.rejects(retrieve(cid, { limit, verify, fetchImpl }), /limit/);
  }
  await assert.rejects(retrieve(cid, { fetchImpl }), /verifier/);
  assert.equal(calls, 0);
});

test('passes raw image CIDs unchanged to the same fixed gateways', async () => {
  const calls = [];
  const result = await retrieve(raw, {
    fetchImpl: async url => {
      calls.push(url);
      return new Response(calls.length === 1 ? 'wrong' : 'good');
    },
    verify,
  });
  assert.deepEqual(calls, [graph.replace(cid, raw), pinata.replace(cid, raw)]);
  assert.equal(result.toString(), 'good');
});

test('returns verified bytes at the exact limit and stops after success', async () => {
  const bytes = Buffer.alloc(9000, 172);
  const calls = [];
  const result = await retrieve(cid, {
    limit: bytes.length,
    fetchImpl: async (url, options) => {
      calls.push([url, options.redirect, options.credentials]);
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.subarray(0, 300));
          controller.enqueue(bytes.subarray(300));
          controller.close();
        },
      }), { headers: { 'content-length': String(bytes.length) } });
    },
    verify: async input => Buffer.isBuffer(input) && input.equals(bytes),
  });
  assert.deepEqual(result, bytes);
  assert.deepEqual(calls, [[graph, 'error', 'omit']]);
});

test('declared identity lengths cap buffer growth, including small files and partial reads', async () => {
  for (const size of [0, 7, 4097, 16385]) {
    const content = Buffer.alloc(size, 39);
    const result = await retrieve(cid, {
      fetchImpl: async () => new Response(new ReadableStream({
        start(controller) {
          for (let i = 0; i < size; i += 37) controller.enqueue(content.subarray(i, i + 37));
          controller.close();
        },
      }), { headers: { 'content-length': String(size) } }),
      verify: async b => b.equals(content),
    });
    assert.deepEqual(result, content);
    assert.equal(result.buffer.byteLength, size);
  }
});

test('an identity overrun cancels at the first excess byte even below the file limit', async () => {
  let pulls = 0;
  let cancellations = 0;
  await assert.rejects(retrieve(cid, {
    stage: 'first',
    fetchImpl: async () => new Response(new ReadableStream({
      pull(controller) {
        if (++pulls === 1) controller.enqueue(Buffer.from('good'));
        else controller.close();
      },
      cancel() { cancellations++; },
    }, { highWaterMark: 0 }), { headers: { 'content-length': '3' } }),
    verify,
  }), /content length mismatch/);
  assert.equal(pulls, 1);
  assert.equal(cancellations, 1);
});

test('decoded bytes may exceed the encoded length but still require verification', async () => {
  const result = await retrieve(cid, {
    fetchImpl: async () => new Response('good', { headers: { 'content-length': '3', 'content-encoding': 'gzip' } }),
    verify,
  });
  assert.equal(result.toString(), 'good');
});

test('explicit identity encoding enforces the declared length in both directions', async () => {
  for (const declared of [3, 4, 5]) {
    const request = retrieve(cid, {
      stage: 'first',
      fetchImpl: async () => new Response('good', {
        headers: { 'content-length': String(declared), 'content-encoding': '  IdEnTiTy  ' },
      }),
      verify,
    });
    if (declared === 4) assert.equal((await request).buffer.byteLength, 4);
    else await assert.rejects(request, /content length mismatch/);
  }
});

test('falls back on mismatches, transport failures and unsuccessful verification', async () => {
  for (const first of [
    () => new Response('bad'),
    () => { throw new Error('fetch failed'); },
    () => new Response('throw'),
    () => new Response('wrong type'),
    () => new Response('good', { headers: { 'content-length': '3' } }),
    () => new Response('good', { headers: { 'content-length': 'NaN' } }),
  ]) {
    const calls = [];
    const value = await retrieve(cid, {
      fetchImpl: async url => {
        calls.push(url);
        return url === graph ? first() : new Response('good');
      },
      verify: async bytes => {
        if (bytes.toString() === 'throw') throw new Error('verification failed');
        if (bytes.toString() === 'wrong type') return 'true';
        return verify(bytes);
      },
    });
    assert.equal(value.toString(), 'good');
    assert.deepEqual(calls, [graph, pinata]);
  }
});

test('cancels excess, partial, redirected and error bodies without invoking the verifier', async () => {
  for (const init of [
    { headers: { 'content-length': '5' } },
    { headers: { 'content-length': '2', 'content-encoding': 'gzip' } },
    { status: 206 }, { status: 302, headers: { location: 'http://localhost' } },
    { status: 503 }, {},
  ]) {
    let cancels = 0;
    let checks = 0;
    const request = retrieve(cid, {
      limit: 4,
      fetchImpl: async () => new Response(new ReadableStream({
        pull(controller) { controller.enqueue(Buffer.from('abc')); },
        cancel() { cancels++; },
      }), init),
      verify: async () => { checks++; return true; },
    });
    await assert.rejects(request, /No verified file/);
    assert.equal(checks, 0);
    assert.equal(cancels, 2);
  }
});

test('preserves HTTP status while excluding response body from failure diagnostics', async () => {
  await assert.rejects(retrieve(cid, {
    fetchImpl: async url => new Response('private error body', { status: url === graph ? 404 : 429 }), verify,
  }), error => {
    assert.deepEqual(error.providerFailures, ['The Graph HTTP 404', 'Pinata HTTP 429'])
    assert.doesNotMatch(error.message, /private/)
    return true
  })
})
test('reports both mismatches without exposing raw errors or unverified bytes', async () => {
  await assert.rejects(retrieve(cid, { fetchImpl: async () => new Response('bad'), verify }),
    /The Graph CID mismatch, Pinata CID mismatch/);
  await assert.rejects(retrieve(cid, {
    fetchImpl: async () => { throw new Error('private error'); }, verify,
  }), /\(The Graph failed, Pinata failed\)$/);
});

test('caller cancellation stops a stalled body and prevents a second request', async () => {
  const abort = new AbortController();
  let calls = 0;
  let cancelled = false;
  const request = retrieve(cid, {
    signal: abort.signal, verify,
    fetchImpl: async () => {
      calls++;
      return new Response(new ReadableStream({
        pull() { setImmediate(() => abort.abort()); },
        cancel() { cancelled = true; },
      }));
    },
  });
  await assert.rejects(request, { name: 'AbortError' });
  assert.equal(cancelled, true);
  assert.equal(calls, 1);
});

test('per-attempt timeout allows one fallback but overall timeout also bounds verification', async t => {
  const clocks = [];
  t.mock.method(AbortSignal, 'timeout', ms => {
    const controller = new AbortController();
    clocks.push({ ms, controller });
    return controller.signal;
  });
  const request = retrieve(cid, {
    fetchImpl: async url => {
      if (url === graph) {
        clocks[1].controller.abort();
        return new Promise(() => {});
      }
      return new Response('good');
    },
    verify: async () => {
      clocks[0].controller.abort(new DOMException('Deadline', 'TimeoutError'));
      return new Promise(() => {});
    },
  });
  await assert.rejects(request, { name: 'TimeoutError' });
  assert.deepEqual(clocks.map(clock => clock.ms), [20_000, 12_000, 12_000]);
});

test('verification receives the attempt deadline and fallback uses a fresh signal', async t => {
  const controllers = [];
  t.mock.method(AbortSignal, 'timeout', () => {
    const controller = new AbortController();
    controllers.push(controller);
    return controller.signal;
  });
  const signals = [];
  const result = await retrieve(cid, {
    fetchImpl: async () => new Response('good'),
    verify: async (bytes, { signal }) => {
      signals.push(signal);
      if (signals.length === 1) {
        controllers[1].abort();
        signal.throwIfAborted();
      }
      return verify(bytes);
    },
  });
  assert.equal(result.toString(), 'good');
  assert.equal(signals.length, 2);
  assert.equal(signals[0].aborted, true);
  assert.equal(signals[1].aborted, false);
});

test('first pass and delayed fallback contact different providers', async () => {
  const urls = [];
  for (const stage of ['first', 'fallback']) {
    await retrieve(cid, { stage, verify, fetchImpl: async url => {
      urls.push(url);
      return new Response('good');
    } });
  }
  assert.equal(urls[0], graph);
  assert.equal(urls.length, 2);
  assert.match(urls[1], /^https:\/\/gateway\.pinata\.cloud\/ipfs\//);
});
