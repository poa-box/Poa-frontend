import React, { act, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { RequestCancellations } from '@/components/tokenRequest/RequestCancellations';
import PendingRequestsPanel from '@/components/tokenRequest/PendingRequestsPanel';
import UserRequestHistory from '@/components/tokenRequest/UserRequestHistory';

const fixture = vi.hoisted(() => ({
  auth: { accountAddress: '0x' + '1'.repeat(40), isAuthHydrated: true, isAuthenticated: true },
  po: { orgId: 'org', orgChainId: 100, participationTokenAddress: '0x' + '2'.repeat(40), subgraphUrl: 'mock://org' },
  service: { cancelRequest: vi.fn() },
  execute: action => action(),
  query: vi.fn(),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => fixture.po }));
vi.mock('@/context/authState', () => ({ useAuth: () => fixture.auth }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({}) }));
vi.mock('@/hooks/useWeb3Services', () => ({
  useWeb3: () => ({ isReady: true, tokenRequest: fixture.service, executeWithNotification: fixture.execute }),
  useWeb3Services: () => ({ isReady: true, tokenRequest: fixture.service }),
}));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: {}, useRefreshSubscription: () => {} }));
vi.mock('@/util/queries', () => ({ FETCH_USER_TOKEN_REQUESTS: 'history', FETCH_PENDING_TOKEN_REQUESTS: 'pending' }));
vi.mock('@/util/apolloClient', () => ({ useSubgraphClient: () => ({}) }));
vi.mock('@apollo/client', () => ({ useQuery: fixture.query }));

function Views({ approvals }) {
  const [review, setReview] = useState({ active: null, reviewed: [] });
  return approvals
    ? <PendingRequestsPanel review={review} setReview={setReview} executeWithNotification={fixture.execute} />
    : <UserRequestHistory />;
}

let host;
const render = (approvals, scope = 'member') => host.render(
  <RequestCancellations key={scope}><Views approvals={approvals} /></RequestCancellations>
);
beforeEach(() => {
  host = createParityHost();
  vi.clearAllMocks();
  fixture.query.mockReturnValue({ data: { tokenRequests: [{
    id: 'request', requestId: '7', requester: fixture.auth.accountAddress, status: 'Pending', amount: '1',
  }] } });
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

it.each([true, false])('blocks duplicate cancellation across views before indexing (approvals first %s)', async approvals => {
  const request = Promise.withResolvers();
  fixture.service.cancelRequest.mockReturnValueOnce(request.promise);
  await render(approvals);
  let pending;
  await act(async () => { pending = host.props(host.button('Cancel')).onClick(); });
  await render(!approvals);
  expect(host.button('Cancel').disabled).toBe(true);
  const stale = host.props(host.button('Cancel')).onClick;
  await act(stale);
  await act(async () => { request.resolve({ success: true }); await pending; });
  expect(host.button('Cancel')).toBeUndefined();
  await act(stale);
  await render(approvals);
  expect(host.button('Cancel')).toBeUndefined();
  expect(fixture.service.cancelRequest).toHaveBeenCalledOnce();
  await render(false, 'new session');
  expect(host.button('Cancel').disabled).toBe(false);
});

it('unlocks the other view after a failed cancellation', async () => {
  fixture.service.cancelRequest.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true });
  await render(true);
  await host.click(host.button('Cancel'));
  await render(false);
  expect(host.button('Cancel').disabled).toBe(false);
  await host.click(host.button('Cancel'));
  expect(fixture.service.cancelRequest).toHaveBeenCalledTimes(2);
  expect(host.container.textContent).toContain('Cancelled');
});
