import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { resolveTokenLabel } from '@/util/tokenLabel';
import UserRolesCard from '@/components/profileHub/UserRolesCard';
import TokenRequestCard from '@/components/profileHub/TokenRequestCard';
import TokenActivityCard from '@/components/profileHub/TokenActivityCard';

const state = vi.hoisted(() => ({
  po: {}, power: vi.fn(), treasury: vi.fn(), history: vi.fn(), client: {},
  requestTokens: vi.fn(), emit: vi.fn(), waitForBlock: vi.fn(), accountAddress: '',
  cancelRequest: vi.fn(),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('next/link', () => ({ default: props => <a {...props} /> }));
vi.mock('@/components/TaskManager/EstTimePicker', () => ({ default: () => null }));
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => state.po }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({
  isAuthHydrated: true, isAuthenticated: true, accountAddress: state.accountAddress,
}) }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({}) }));
vi.mock('@/hooks/useVotingPower', () => ({ useVotingPower: state.power }));
vi.mock('@/hooks/useTreasuryShare', () => ({ useTreasuryShare: state.treasury }));
vi.mock('@/hooks/useWeb3Services', async () => {
  const { useTransactionWithNotification } = await import('@/hooks/useTransactionWithNotification');
  return {
    useWeb3Services: () => ({ isReady: true, tokenRequest: { requestTokens: state.requestTokens } }),
    useWeb3: () => ({ isReady: true, tokenRequest: { cancelRequest: state.cancelRequest }, ...useTransactionWithNotification() }),
  };
});
vi.mock('@/context/NotificationContext', () => ({ useNotification: () => ({
  addNotification: () => 1, updateNotification: () => {},
}) }));
vi.mock('@/context/RefreshContext', () => ({
  RefreshEvent: { TOKEN_REQUEST_CREATED: 'created', TOKEN_REQUEST_CANCELLED: 'cancelled' },
  useRefreshEmit: () => ({ emit: state.emit }), useRefreshSubscription: () => {},
}));
vi.mock('@/util/waitForSubgraph', () => ({ waitForSubgraphBlock: state.waitForBlock }));
vi.mock('@/util/queries', () => ({ FETCH_USER_TOKEN_REQUESTS: 'history' }));
vi.mock('@/util/apolloClient', () => ({ useSubgraphClient: () => state.client }));
vi.mock('@apollo/client', () => ({ useQuery: state.history }));

let host;
const first = tag => host.nodes().find(n => n.tagName === tag);
const request = label => host.button(`Request ${label}`);
const render = () => host.render(
  <TokenActivityCard ptBalance={12} tasksCompleted={3} totalVotes={2}>
    <TokenRequestCard hasMemberRole embedded />
  </TokenActivityCard>
);

beforeEach(() => {
  host = createParityHost();
  vi.clearAllMocks();
  state.accountAddress = '0xAa';
  state.po = { orgChainId: 100, participationTokenAddress: '0x123', paymentManagerAddress: '0x456', subgraphUrl: 'mock://org' };
  state.history.mockReturnValue({ data: { tokenRequests: [
    { id: 'req', status: 'Pending', amount: '7000000000000000000', requestId: '1' },
  ] } });
  state.power.mockReturnValue({ status: 'ready', breakdownStatus: 'ready', isHybrid: true, totalSharePct: 11.5 });
  state.treasury.mockReturnValue({ treasuryShare: 0.005 });
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

it('expands only held roles and preserves the scoped team link', async () => {
  const roles = Array.from({ length: 6 }, (_, i) => ({ hatId: String(i), name: `Role ${i}` }));
  await host.render(<UserRolesCard roles={roles} userHatIds={[1, 2, 3, 4, 5]} userDAO="A & B" />);
  expect(host.props(first('A')).href).toBe('/team/?org=A+%26+B');
  expect(host.container.textContent).not.toContain('Role 5');
  await host.click(host.button('Show 1 more role'));
  expect(host.container.textContent).toContain('Role 5');
  expect(host.container.textContent).not.toContain('Role 0');
  await host.click(host.button('Show fewer roles'));
  expect(host.container.textContent).not.toContain('Role 5');
});

it.each([
  [undefined, 'Shares'],
  [{ useTokenSymbol: false, symbol: 'MiXeD' }, 'Shares'],
  [{ useTokenSymbol: true, symbol: 'MiXeD' }, 'MiXeD'],
  [{ useTokenSymbol: true, symbol: ' ' }, 'Shares'],
  [{ useTokenSymbol: true }, 'Shares'],
])('uses the resolved label across the balance, form and scoped history %j', async (config, label) => {
  if (config) state.po.tokenLabel = resolveTokenLabel(config);
  await render();
  expect(host.container.textContent).toContain(`${label} balance`);
  expect(state.history).not.toHaveBeenCalled();
  await host.click(request(label));
  expect(host.container.textContent).toContain(`Amount to request${label}`);
  await host.click(host.button('Cancel'));
  await host.click(host.button('Request history'));
  expect(state.history).toHaveBeenCalledWith('history', expect.objectContaining({
    client: state.client, variables: { tokenAddress: '0x123', userAddress: '0xaa' },
  }));
  expect(host.container.textContent).toContain(`7 ${label}`);
  await host.click(host.button('Request history'));
  expect(host.props(host.button('Request history'))['aria-expanded']).toBe(false);
});

it.each([true, false])('waits for details to open and respects hidden treasury %s', async hideTreasury => {
  state.po.hideTreasury = hideTreasury;
  await render();
  expect(state.power).not.toHaveBeenCalled();
  expect(state.treasury).not.toHaveBeenCalled();
  await act(() => host.props(first('DETAILS')).onToggle({ currentTarget: { open: true } }));
  expect(host.container.textContent).toContain('11.5%');
  if (hideTreasury) expect(state.treasury).not.toHaveBeenCalled();
  else expect(host.container.textContent).toContain('<$0.01');
});

it('cannot cancel a cached pending request before checking its current status', async () => {
  state.history.mockReturnValue({ loading: true, data: { tokenRequests: [
    { id: 'req', status: 'Pending', amount: '7000000000000000000', requestId: '1' },
  ] } });
  await render();
  await host.click(host.button('Request history'));
  expect(host.button('Cancel').disabled).toBe(true);
});

it('preserves exact fractional amounts in history and ignores stale cancellation controls', async () => {
  state.history.mockReturnValue({ data: { tokenRequests: [
    { id: 'req', status: 'Pending', amount: '1', requestId: '1' },
  ] } });
  await render();
  await host.click(host.button('Request history'));
  expect(host.container.textContent).toContain('0.000000000000000001 Shares');
  const cancel = host.props(host.button('Cancel')).onClick;
  state.history.mockReturnValue({ data: { tokenRequests: [] } });
  await render();
  await act(cancel);
  expect(state.cancelRequest).not.toHaveBeenCalled();
});

it('blocks a retained cancellation callback after changing accounts', async () => {
  await render();
  await host.click(host.button('Request history'));
  const cancel = host.props(host.button('Cancel')).onClick;
  state.accountAddress = '0xBb';
  await render();
  await act(cancel);
  expect(state.cancelRequest).not.toHaveBeenCalled();
});

it('keeps a confirmed cancellation through history collapse while indexing', async () => {
  let finish;
  state.waitForBlock.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  state.cancelRequest.mockResolvedValueOnce({ success: true, blockNumber: 110 });
  await render();
  await host.click(host.button('Request history'));
  const cancel = host.props(host.button('Cancel')).onClick;
  await act(cancel);
  await host.click(host.button('Request history'));
  await host.click(host.button('Request history'));
  expect(host.container.textContent).toContain('Cancelled');
  await act(cancel);
  expect(state.cancelRequest).toHaveBeenCalledExactlyOnceWith('0x123', '1');
  expect(state.emit).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(state.emit).toHaveBeenCalledWith('cancelled', expect.objectContaining({ requestId: '1' }));
});

it.each(['1e3', '0x20', '2.0000000000000001'])('does not reinterpret a direct amount of %s', async amount => {
  await render();
  await host.click(request('Shares'));
  await host.change(first('TEXTAREA'), 'Organized the workshop');
  await host.change(first('INPUT'), amount);
  expect(host.button('Send for review').disabled).toBe(true);
  const form = host.nodes().find(n => host.props(n)?.onSubmit);
  await act(() => host.props(form).onSubmit({ preventDefault() {} }));
  expect(state.requestTokens).not.toHaveBeenCalled();
});

it('keeps a replacement draft open when an earlier account’s submission finishes', async () => {
  let finish;
  state.requestTokens.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await render();
  await host.click(request('Shares'));
  await host.change(first('TEXTAREA'), 'Organized the workshop');
  await host.change(first('INPUT'), '7');
  const submit = host.props(host.nodes().find(n => host.props(n)?.onSubmit)).onSubmit;
  let pending;
  await act(async () => { pending = submit({ preventDefault() {} }); });
  state.accountAddress = '0xBb';
  await render();
  await host.change(first('TEXTAREA'), 'A different contribution');
  await act(async () => { finish({ success: true }); await pending; });
  expect(host.props(first('TEXTAREA')).value).toBe('A different contribution');
  await act(() => submit({ preventDefault() {} }));
  expect(state.requestTokens).toHaveBeenCalledOnce();
});

it('still emits the indexed refresh when the contribution form has already closed', async () => {
  let finish;
  state.waitForBlock.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  state.requestTokens.mockResolvedValue({ success: true, blockNumber: 100 });
  await render();
  await host.click(request('Shares'));
  await host.change(first('TEXTAREA'), 'Organized the workshop');
  await host.change(first('INPUT'), '7');
  const form = host.nodes().find(n => host.props(n)?.onSubmit);
  await act(() => host.props(form).onSubmit({ preventDefault() {} }));
  expect(first('TEXTAREA')).toBeUndefined();
  expect(state.waitForBlock).toHaveBeenCalledWith('mock://org', 100);
  expect(state.emit).not.toHaveBeenCalled();
  await act(async () => finish());
  expect(state.emit).toHaveBeenCalledWith('created', expect.objectContaining({ amount: '7' }));
});
