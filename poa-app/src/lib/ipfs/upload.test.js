import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { uploadVerified } from '@/lib/ipfs/upload';
import { gatewayOrigin, legacyRoot } from '@/lib/ipfs/integrity';

const text = '{"bio":"hi"}';
const root = 'QmTw7uucitSnqPxTL7uv5qUMKRmoDurdmGHruAiBhhkBWR';
const receipt = () => Response.json({ Hash: root, Size: '20' });

describe('uploadVerified', () => {
  beforeEach(async () => {
    await legacyRoot(new Uint8Array());
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('checks the exact multipart bytes and returns the existing API shape', async () => {
    const file = new Blob(['hello']);
    const hash = 'QmWfVY9y3xjsixTgbd9AorQxH7VtMpzfx2HaWtsoUYecaX';
    fetch.mockResolvedValueOnce(Response.json({ Hash: hash, Size: '13' }))
      .mockResolvedValueOnce(new Response('hello'));
    await expect(uploadVerified(file)).resolves.toEqual({ path: hash, size: '13' });
    expect(await fetch.mock.calls[0][1].body.get('file').text()).toBe('hello');
  });

  it('rejects a different valid root without retrying add', async () => {
    fetch.mockResolvedValueOnce(Response.json({ Hash: 'QmWfVY9y3xjsixTgbd9AorQxH7VtMpzfx2HaWtsoUYecaX' }));
    await expect(uploadVerified(text)).rejects.toThrow(/root mismatch/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('retries only cat for same-length wrong bytes and oversized read-backs', async () => {
    fetch.mockResolvedValueOnce(receipt()).mockResolvedValueOnce(new Response('{"bio":"no"}'))
      .mockResolvedValueOnce(new Response(text + '!')).mockResolvedValueOnce(new Response(text));
    const result = uploadVerified(text);
    await vi.runAllTimersAsync();
    await expect(result).resolves.toEqual({ path: root, size: '20' });
    expect(fetch.mock.calls.map(([url]) => new URL(url).pathname.split('/').pop()))
      .toEqual(['add', 'cat', 'cat', 'cat']);
  });

  it('fails closed when every read-back differs', async () => {
    fetch.mockResolvedValueOnce(receipt()).mockImplementation(async () => new Response('{"bio":"no"}'));
    const check = expect(uploadVerified(text)).rejects.toThrow(/read-back mismatch/);
    await vi.runAllTimersAsync();
    await check;
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('bounds stalled add requests without replaying them', async () => {
    fetch.mockReturnValue(new Promise(() => {}));
    const check = expect(uploadVerified(text)).rejects.toMatchObject({ name: 'TimeoutError' });
    await vi.runAllTimersAsync();
    await check;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  });
});

it('allows only an HTTPS gateway origin', () => {
  expect(gatewayOrigin('https://example.org:8443/')).toBe('https://example.org:8443');
  for (const value of ['http://example.org', 'https://user@example.org', 'https://example.org/ipfs',
    'https://example.org?x', 'https://example.org#x', 'https://example.org/../', 'https://']) {
    expect(gatewayOrigin(value)).toBeNull();
  }
});
