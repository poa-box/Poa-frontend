import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { OrgAuthorityProvider, useOrgAuthority } from '@/hooks/accessV2/useOrgAuthority';
import { TaskFolderProvider, useTaskManagerV4State } from '@/hooks/useTaskManagerV4State';

const f = vi.hoisted(() => ({
  query: vi.fn(), refresh: vi.fn(), read: vi.fn(), client: {}, events: {},
  org: {}, path: '', active: true, capable: true,
}));
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: f.path }) }));
vi.mock('@/hooks/useUserActive', () => ({ useUserActive: () => f.active }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => f.org }));
vi.mock('@/hooks/accessV2/useSubgraphCapability', () => ({ useSubgraphCapabilityState: () => ({ supported: f.capable }) }));
vi.mock('@/util/subgraphCapabilities', () => ({ CAPABILITY: {} }));
vi.mock('@/util/apolloClient', () => ({ useSubgraphClient: () => f.client }));
vi.mock('@/util/queries', () => ({ FETCH_ORG_AUTHORITY: {} }));
vi.mock('@/context/RefreshContext', () => ({
  RefreshEvent: { PROPOSAL_COMPLETED: 'vote', FOLDERS_UPDATED: 'folders' },
  useRefreshSubscription: (events, callback) => { for (const event of events) f.events[event] = callback; },
}));
vi.mock('@apollo/client', () => ({ useQuery: (...args) => f.query(...args) }));
vi.mock('@/services/web3/read/taskManagerV4State', () => ({ readTaskManagerV4State: (...args) => f.read(...args) }));

let host;
function Panel() {
  const { enabled } = useOrgAuthority();
  const { foldersRoot } = useTaskManagerV4State();
  return <span>{String(enabled)} {foldersRoot}</span>;
}
async function visit(path) {
  f.path = path;
  await host.render(<OrgAuthorityProvider><TaskFolderProvider>
    <Panel key={path} /><Panel key={path + '-two'} />
  </TaskFolderProvider></OrgAuthorityProvider>);
  await act(async () => { await vi.dynamicImportSettled(); });
}
beforeEach(() => {
  host = createParityHost();
  f.events = {};
  f.active = f.capable = true;
  f.org = { orgId: 'a', orgChainId: 100, subgraphUrl: 'test', taskManagerContractAddress: 'tasks' };
  f.refresh.mockReset().mockResolvedValue({});
  f.read.mockReset().mockResolvedValue({ foldersRoot: 'first', organizerHatIds: [] });
  f.query.mockReset().mockReturnValue({ refetch: f.refresh, data: { organization: {
    id: 'a', membershipAuthority: { id: '0x' + '1'.repeat(40), cutoverAt: '5', isRouterBound: true },
  } } });
});
afterEach(async () => { await host.unmount(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('shares one authority observer, rechecks stale views on return, and fails closed on errors and org changes', async () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  await visit('/dashboard');
  expect(f.query).toHaveBeenCalledTimes(1);
  expect(host.container.textContent).toContain('true');
  await visit('/voting');
  expect(f.refresh).not.toHaveBeenCalled();
  now.mockReturnValue(33_000);
  f.active = false;
  await visit('/learn');
  expect(f.refresh).not.toHaveBeenCalled();
  f.active = true;
  await visit('/learn');
  expect(f.refresh).toHaveBeenCalledTimes(1);
  f.events.vote();
  f.events.vote();
  expect(f.refresh).toHaveBeenCalledTimes(2);
  f.org.orgId = 'b';
  await visit('/home');
  expect(host.container.textContent).not.toContain('true');
  f.org.orgId = 'a';
  f.query.mockReturnValue({ ...f.query.mock.results[0].value, error: new Error('offline') });
  await visit('/tasks');
  expect(host.container.textContent).not.toContain('true');
});

it('never reads folders before visiting tasks and keeps the read across short switches, invalidating on edits', async () => {
  await visit('/dashboard');
  expect(f.read).not.toHaveBeenCalled();
  await visit('/tasks');
  await visit('/voting');
  await visit('/tasks');
  expect(f.read).toHaveBeenCalledOnce();
  expect(host.container.textContent).toContain('first');
  await visit('/learn');
  await act(async () => f.events.folders());
  expect(f.read).toHaveBeenCalledOnce();
  f.read.mockResolvedValue({ foldersRoot: 'second' });
  await visit('/tasks');
  expect(f.read).toHaveBeenCalledTimes(2);
  expect(host.container.textContent).toContain('second');
  f.read.mockRejectedValue(new Error('offline'));
  await act(async () => { f.events.folders(); await vi.dynamicImportSettled(); });
  expect(host.container.textContent).toContain('second');
  f.org.orgChainId = 2;
  await visit('/tasks');
  expect(host.container.textContent).not.toContain('second');
  expect(f.read).toHaveBeenLastCalledWith(2, 'tasks');
});
