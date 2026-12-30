import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { IPFSprovider, useIPFScontext } from '@/context/ipfsContext';
import { hybridFetchBytes } from '@/lib/ipfs/hybridFetch';
import { IPFSError, IPFSErrorCode } from '@/lib/errors/IPFSError';

vi.mock('@/lib/ipfs/hybridFetch', () => ({ hybridFetchBytes: vi.fn() }));

const cid = 'QmcJmonrdFPySQZftHRtvzoWePiGwNeG7wn35Z2qkJbbae';
function reader() {
  let api;
  function Consumer() {
    api = useIPFScontext();
    return null;
  }
  renderToStaticMarkup(<IPFSprovider><Consumer /></IPFSprovider>);
  return api;
}

afterEach(() => {
  vi.restoreAllMocks();
  hybridFetchBytes.mockReset();
});

it.each([
  ['safeFetchFromIpfs', 'fetchFromIpfs'],
  ['safeFetchImageFromIpfs', 'fetchImageFromIpfs'],
])('keeps a caught %s timeout out of the development error overlay', async (safe, strict) => {
  const api = reader();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const timeout = new DOMException('IPFS retrieval timed out', 'TimeoutError');
  hybridFetchBytes.mockRejectedValue(timeout);
  const optional = api[safe](cid);
  const required = api[strict](cid);
  await expect(optional).resolves.toBeNull();
  await expect(required).rejects.toMatchObject({ originalError: timeout, code: IPFSErrorCode.FETCH_FAILED });
  expect(hybridFetchBytes).toHaveBeenCalledTimes(1);
  expect(error).not.toHaveBeenCalled();
  await expect(api[strict](cid)).rejects.toBeInstanceOf(IPFSError);
  expect(hybridFetchBytes).toHaveBeenCalledTimes(2);
});

it('lets a later attempt recover from malformed optional material', async () => {
  const api = reader();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  hybridFetchBytes.mockResolvedValueOnce(new TextEncoder().encode('invalid'))
    .mockResolvedValueOnce(new TextEncoder().encode('{"lesson":1}'));
  await expect(api.safeFetchFromIpfs(cid)).resolves.toBeNull();
  await expect(api.safeFetchFromIpfs(cid)).resolves.toEqual({ lesson: 1 });
  expect(error).not.toHaveBeenCalled();
});
