import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { useGlobalAccount } from '@/hooks/useGlobalAccount';
import { RefreshEvent } from '@/context/RefreshContext';

const fixture = vi.hoisted(() => ({
  auth: {}, read: vi.fn(), listeners: new Map(),
  subscribe(event, callback) {
    fixture.listeners.set(event, callback);
    return () => fixture.listeners.delete(event);
  },
}));
vi.mock('@/context/authState', () => ({ useAuth: () => fixture.auth }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}) }));
vi.mock('@/util/crossChainUsername', () => ({ findGlobalAccountAcrossChains: fixture.read }));
vi.mock('@/context/RefreshContext', async original => ({
  ...await original(), useRefresh: () => ({ subscribe: fixture.subscribe }),
}));

const original = { username: 'alice', profileMetadata: { bio: 'Old bio', avatar: 'old' }, isComplete: true };
let host, account;
function Probe() {
  const current = useGlobalAccount();
  React.useEffect(() => { account = current; }, [current]);
  return null;
}

beforeEach(() => {
  fixture.auth = { accountAddress: '0xABC', isAuthHydrated: true, sessionGeneration: 1 };
  fixture.read.mockReset().mockResolvedValue(original);
  host = createParityHost();
});
afterEach(async () => {
  await host.unmount();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps confirmed edits across overlapping reads and accepts later indexed updates', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  await host.render(<Probe />);
  const delayed = Promise.withResolvers();
  fixture.read.mockReturnValueOnce(delayed.promise);
  await act(async () => {
    account.applyConfirmedProfile({ username: 'renamed' });
    fixture.listeners.get(RefreshEvent.USERNAME_CHANGED)({ data: { address: '0xabc' } });
  });
  expect(account.isLoading).toBe(true);
  await act(async () => { account.applyConfirmedProfile({ profileMetadata: {} }); });
  await act(async () => { delayed.resolve(original); });
  expect(account).toMatchObject({ globalUsername: 'renamed', profileMetadata: {}, isLoading: false });
  await act(async () => { await fixture.listeners.get(RefreshEvent.PROFILE_UPDATED)(); });
  expect(account).toMatchObject({ globalUsername: 'renamed', profileMetadata: {} });
  now.mockReturnValue(17000);
  fixture.read.mockResolvedValue({ ...original, username: 'latest', profileMetadata: { bio: 'Changed elsewhere' } });
  await act(async () => { await account.refetchAccount(); });
  expect(account).toMatchObject({ globalUsername: 'latest', profileMetadata: { bio: 'Changed elsewhere' } });
});

it('ignores another account’s events and stale callbacks after the same address signs in again', async () => {
  await host.render(<Probe />);
  const previous = account;
  await act(async () => {
    await fixture.listeners.get(RefreshEvent.USERNAME_CHANGED)({ data: { address: '0xdef' } });
  });
  expect(fixture.read).toHaveBeenCalledOnce();
  fixture.auth = { ...fixture.auth, sessionGeneration: 2 };
  await host.render(<Probe />);
  await act(async () => {
    previous.applyConfirmedProfile({ username: 'stale' });
    await previous.refetchAccount();
  });
  expect(fixture.read).toHaveBeenCalledTimes(2);
  expect(account.globalUsername).toBe('alice');
});
