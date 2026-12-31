import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NETWORKS } from '@/config/networks';
import { createParityHost } from '@/test/parityHost';
import { ProfileHubProvider } from '@/context/profileHubContext';
import { loadProfileHubDirectory } from '@/context/profileHubDirectory';
vi.mock('@/context/profileHubDirectory', () => ({
  loadProfileHubDirectory: vi.fn((networks, { onDirectory }) => onDirectory([
    { id: 'First', totalMembers: 2 }, { id: 'Second', totalMembers: 3 },
  ], [])),
  profileHubOrganization: org => org,
}));
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
import LedgerStrip from '@/components/marketing/landing/LedgerStrip';
let host, unavailable;
const HASH = `0x${'ab'.repeat(32)}`;
beforeEach(() => {
  unavailable = true;
  loadProfileHubDirectory.mockClear();
  vi.stubGlobal('fetch', vi.fn(async (url, input) => {
    const network = Object.values(NETWORKS).find(row => row.subgraphUrl === url || row.rpcUrl === url);
    if (!network || unavailable) throw new Error('Controlled offline source unavailable');
    const request = JSON.parse(input.body);
    if (request.method) return { ok: true, json: async () => ({ result: request.method === 'eth_chainId'
      ? `0x${network.chainId.toString(16)}` : { number: '0x64', hash: HASH } }) };
    return { ok: true, json: async () => ({ data: {
      taskManagers: [], paymentManagerContracts: [], executorContracts: [], paymasterHubContracts: [],
      payments: [], paymasterDepositEvents: [], solidarityEvents: [],
      _meta: { block: { number: 100, hash: null, timestamp: null }, hasIndexingErrors: false },
    } }) };
  }));
  host = createParityHost();
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });
it('mounts the actual landing activity strip, distinguishes unavailable inflows from proven zero, and retries real core readers', async () => {
  const activity = enabled => (
    <ProfileHubProvider><LedgerStrip enabled={enabled} /></ProfileHubProvider>
  );
  await host.render(activity(false));
  expect(fetch).not.toHaveBeenCalled();
  expect(loadProfileHubDirectory).not.toHaveBeenCalled();
  await host.render(activity(true));
  expect(loadProfileHubDirectory).toHaveBeenCalledTimes(1);
  expect(host.container.textContent).toContain('2 organizations and 5 memberships');
  expect(fetch).not.toHaveBeenCalled();
  const disclosure = host.nodes().find(node => node.tagName === 'DETAILS');
  const toggle = open => act(() => host.props(disclosure).onToggle({ currentTarget: { open } }));
  await toggle(true);
  await vi.waitFor(async () => { await act(async () => { await Promise.resolve(); }); expect(host.button('Try again')).toBeDefined(); });
  expect(host.container.textContent).toContain('Total inflows across Poa · Unavailable');
  unavailable = false; await host.click(host.button('Try again'));
  await vi.waitFor(async () => { await act(async () => { await Promise.resolve(); }); expect(host.container.textContent).toContain('Total inflows across Poa · $0'); });
  expect(host.button('Try again')).toBeUndefined();
  const total = fetch.mock.calls.length;
  await toggle(false);
  await toggle(true);
  expect(fetch).toHaveBeenCalledTimes(total);
  expect(loadProfileHubDirectory).toHaveBeenCalledTimes(1);
  const requests = fetch.mock.calls.map(([url, input]) => ({ url, ...JSON.parse(input.body) }));
  expect(requests.some(request => request.query?.includes('FetchHistoricalPotsPage'))).toBe(true);
  expect(requests.some(request => request.query?.includes('FetchIndexed'))).toBe(true);
  expect(requests.filter(request => request.method === 'eth_chainId')).toHaveLength(Object.values(NETWORKS).filter(network => !network.isTestnet).length);
  expect(requests.some(request => request.method === 'eth_getLogs')).toBe(false); // Proven empty pot universe needs no log scan.
});
