import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { NETWORKS } from '@/config/networks';
import DepositModal from '@/components/treasury/DepositModal';
import GasPoolDepositModal from '@/components/treasury/GasPoolDepositModal';

const state = vi.hoisted(() => ({
  client: { readContract: vi.fn(), getBalance: vi.fn() },
  treasury: { depositERC20: vi.fn(), approveToken: vi.fn(), transferERC20: vi.fn(), depositToGasPool: vi.fn() },
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: 'member', isPasskeyUser: true }) }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ orgChainId: NETWORKS.gnosis.chainId, orgId: 'org' }) }));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: {} }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3Services: () => ({ isReady: true, treasury: state.treasury }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useVoteCreateGate', () => ({ useVoteCreateGate: () => ({ canCreateProposal: false }) }));
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));
vi.mock('@/services/web3/utils/publicChainClient', () => ({ createPublicClientForChain: () => state.client }));
vi.mock('@/util/tokens', () => ({ getBountyTokenOptions: () => [
  { address: 'a', symbol: 'A', decimals: 18 }, { address: 'b', symbol: 'B', decimals: 6 },
] }));

let host;
const close = vi.fn();
const props = { isOpen: true, onClose: close, executeWithNotification: send => send() };
const render = overrides => host.render(<DepositModal {...props} orgChainId={NETWORKS.gnosis.chainId}
  paymentManagerAddress="treasury" taskManagerAddress="tasks" {...overrides} />);
const choice = title => host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.startsWith(title));
const input = () => host.nodes().find(node => node.tagName === 'INPUT');
const select = asset => host.change(host.nodes().find(node => node.tagName === 'SELECT'), asset);
const disabled = () => host.props(host.button('Deposit')).disabled;

beforeEach(() => {
  host = createParityHost();
  vi.resetAllMocks();
  Object.values(state.treasury).forEach(fn => fn.mockResolvedValue({ success: true }));
  state.client.readContract.mockImplementation(async ({ functionName }) => functionName === 'allowance' ? 0n : 1000001n);
});
afterEach(async () => {
  await host.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does not misreport a failed read as zero, retries, and approves exactly the displayed amount', async () => {
  state.client.readContract.mockRejectedValueOnce(new Error('offline'));
  await render();
  await host.click(choice('Treasury funds'));
  expect(state.client.readContract).not.toHaveBeenCalled();
  await select('b');
  await host.change(input(), '1');
  expect(disabled()).toBe(true);
  expect(host.container.textContent).not.toContain('exceeds');
  await host.click(host.button('Try again'));
  expect(host.container.textContent).toContain('Balance: 1.000001');
  for (const invalid of ['1e-1', '-1', '1.0000001', '0', '1.000002']) {
    await host.change(input(), invalid);
    expect(disabled()).toBe(true);
  }
  await host.click(host.button('Max'));
  expect(host.props(input()).value).toBe('1.000001');
  expect(disabled()).toBe(false);
  await host.click(host.button('Deposit'));
  expect(state.treasury.approveToken).toHaveBeenCalledWith('b', 'treasury', '1000001');
  expect(state.treasury.depositERC20).toHaveBeenCalledWith('treasury', 'b', '1000001');
  expect(state.client.readContract).toHaveBeenCalledTimes(4);
});

it('ignores a late response to a different asset and skips approval for direct task funding', async () => {
  let finish;
  state.client.readContract.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  await render();
  await host.click(choice('Task rewards'));
  await select('b');
  await select('a');
  await act(async () => finish(0n));
  await host.click(host.button('Max'));
  expect(host.props(input()).value).toBe('0.000000000001000001');
  await host.click(host.button('Deposit'));
  expect(state.client.readContract).toHaveBeenCalledTimes(2);
  expect(state.treasury.approveToken).not.toHaveBeenCalled();
  expect(state.treasury.transferERC20).toHaveBeenCalledWith('a', 'tasks', '1000001');
});

it('keeps the native fee reserve and never closes a new dialog from an earlier success', async () => {
  vi.useFakeTimers();
  state.client.getBalance.mockResolvedValue(1000000000000001n);
  const renderFees = key => host.render(<GasPoolDepositModal {...props} key={key} paymasterHubAddress="hub" />);
  await renderFees('first');
  await host.click(host.button('Max'));
  expect(host.props(input()).value).toBe('0.000000000000000001');
  await host.click(host.button('Deposit'));
  expect(state.treasury.depositToGasPool).toHaveBeenCalledWith('hub', 'org', '1');
  expect(host.container.textContent).toContain('Deposit complete');
  await renderFees('second');
  await act(async () => vi.advanceTimersByTime(2000));
  expect(close).not.toHaveBeenCalled();
  expect(host.props(input()).value).toBe('');
});

it('starts only one approval and stops before sending if the destination changes', async () => {
  let approve;
  state.treasury.approveToken.mockImplementation(() => new Promise(resolve => { approve = resolve; }));
  await render({ key: 'first' });
  await host.click(choice('Treasury funds'));
  await select('b');
  await host.change(input(), '1');
  const submit = host.props(host.button('Deposit')).onClick;
  let pending;
  await act(async () => {
    pending = submit();
    await submit();
  });
  expect(state.treasury.approveToken).toHaveBeenCalledTimes(1);
  await render({ key: 'second', paymentManagerAddress: 'other' });
  await act(async () => {
    approve({ success: true });
    await pending;
  });
  expect(state.treasury.depositERC20).not.toHaveBeenCalled();
  expect(input()).toBeUndefined();
  await host.click(choice('Treasury funds'));
  expect(host.props(input()).value).toBe('');
  expect(disabled()).toBe(true);
});

it('requires an explicit choice, resets the form on Back and uses the new destination', async () => {
  await render();
  expect(host.container.textContent).toContain('Where should the money go?');
  expect(input()).toBeUndefined();
  await host.click(choice('Treasury funds'));
  await select('b');
  await host.change(input(), '1');
  await host.click(host.button('Back'));
  await host.click(choice('Task rewards'));
  expect(host.container.textContent).toContain('Deposit to Task rewards');
  expect(host.container.textContent).toContain('your own funds');
  expect(host.props(input()).value).toBe('');
  expect(host.props(host.nodes().find(node => node.tagName === 'SELECT')).value).toBe('');
  expect(disabled()).toBe(true);
  await select('b');
  await host.change(input(), '1');
  await host.click(host.button('Deposit'));
  expect(state.treasury.transferERC20).toHaveBeenCalledWith('b', 'tasks', '1000000');
  expect(state.treasury.depositERC20).not.toHaveBeenCalled();
  expect(state.treasury.approveToken).not.toHaveBeenCalled();
});

it('offers only available destinations without choosing for the member', async () => {
  await render({ paymentManagerAddress: null });
  expect(choice('Treasury funds')).toBeUndefined();
  expect(choice('Task rewards')).toBeTruthy();
  expect(input()).toBeUndefined();
  await host.click(host.button('Cancel'));
  expect(close).toHaveBeenCalledOnce();
});
