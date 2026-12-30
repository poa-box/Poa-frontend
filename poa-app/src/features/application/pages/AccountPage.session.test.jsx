import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { NETWORKS } from '@/config/networks';
import AccountPage from '@/features/application/pages/AccountPage';

const state = vi.hoisted(() => ({ auth: {}, holdings: {}, submit: vi.fn(), toast: vi.fn() }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra(state.toast));
vi.mock('next/link', () => ({ default: ({ children }) => <a>{children}</a> }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: {} }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => state.auth }));
vi.mock('@/hooks/useGlobalAccount', () => ({ useGlobalAccount: () => ({ globalUsername: 'alice', hasAccount: true }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => null }));
vi.mock('@/hooks/useTokenBalances', () => ({ useTokenBalances: () => state.holdings }));
vi.mock('@/util/crossChainUsername', () => ({ findUserProfileByUsername: vi.fn(), findUserOrgsAcrossChains: vi.fn() }));
vi.mock('@/features/application/pages/publicProfileReads', async original => ({
  ...await original(), useProfileMemberships: () => ({ organizations: [], isComplete: true }),
}));
vi.mock('@/components/account/ProfileEditor', () => ({ default: ({ isOpen }) => isOpen ? 'Editing profile' : null }));
vi.mock('@/context/WalletContext', () => ({
  useAccount: () => ({ chain: { id: chainId } }), useConfig: () => ({}), useSwitchChain: () => ({}),
  getConnectorClient: async () => ({}), clientToSigner: () => ({}),
}));
vi.mock('@/hooks/useTransactionWithNotification', () => ({
  useTransactionWithNotification: () => ({ executeWithNotification: run => run() }),
}));
vi.mock('@/services/web3/domain/CashOutService', async () => ({
  ARBITRUM_CHAIN_ID: (await import('@/config/networks')).NETWORKS.arbitrum.chainId,
  USDC_ARBITRUM: '0x456', PAYMENT_PLATFORMS: { venmo: { label: 'Venmo' } }, DEFAULT_CONVERSION_RATE: '1',
  prepareCashOut: async () => ({ submit: state.submit }),
}));
vi.mock('@/services/web3/domain/AccountTransferService', () => ({
  createAccountTransferService: async () => ({
    transferERC20: state.submit, approveIfNeeded: async () => ({ success: true }), signCashout: async () => 'mock',
  }),
}));
vi.mock('@/components/common/AccountControl', () => ({ default: () => null }));
vi.mock('@/components/common/AccountLoadingState', () => ({ default: () => null }));
vi.mock('@/components/profile/CopyAddressButton', () => ({ default: () => null }));
vi.mock('@/components/account/PendingCashouts', () => ({ default: () => null }));
vi.mock('@/components/common/OrgLogo', () => ({ default: () => null }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));

const { chainId } = NETWORKS.arbitrum;
const token = { chainId, address: '0x456', symbol: 'USDC', decimals: 6, balance: '1000000' };
let host;
const render = () => host.render(<AccountPage />);
const inputs = () => host.nodes().filter(node => node.tagName === 'INPUT');
async function fillForm(button) {
  await host.click(host.button(button));
  await host.change(inputs()[0], button === 'Send' ? '0x' + 'a'.repeat(40) : 'alice');
  await host.change(inputs()[1], '1');
  const label = button === 'Send' ? 'Send USDC' : 'Cash Out';
  const submit = host.nodes().findLast(node => node.tagName === 'BUTTON' && node.textContent === label);
  expect(submit.disabled).toBe(false);
  return host.props(submit).onClick;
}

async function stopWaiting(button) {
  const deferred = Promise.withResolvers();
  state.submit.mockReturnValueOnce(deferred.promise);
  const submit = await fillForm(button);
  let pending;
  await act(async () => {
    pending = submit();
    await vi.waitFor(() => expect(state.submit).toHaveBeenCalledOnce());
  });
  await host.click(host.button('Stop waiting'));
  return () => act(async () => { deferred.resolve({ success: true }); await pending; });
}

beforeEach(() => {
  host = createParityHost();
  state.toast.mockClear();
  state.submit.mockReset().mockResolvedValue({ success: true });
  state.auth = { accountAddress: '0xabc', isAuthenticated: true, isAuthHydrated: true, sessionGeneration: 1 };
  state.holdings = { balances: [token], nativeBalances: { [chainId]: '1' }, coverage: 'complete', refetch: vi.fn() };
});
afterEach(async () => { await host.unmount(); vi.unstubAllGlobals(); });

describe('mounted account dialogs', () => {
  it('explains a zero network fee balance and allows a refresh without leaving the page', async () => {
    state.holdings.balances = [{ ...token, nativeCurrency: { symbol: 'ETH' } }];
    state.holdings.nativeBalances[chainId] = '0';
    await render();
    expect(host.container.textContent).toContain('add ETH for network fees');
    expect(host.button('Send').disabled).toBe(true);
    expect(host.button('Cash Out').disabled).toBe(true);
    await host.click(host.button('Refresh balances'));
    expect(state.holdings.refetch).toHaveBeenCalledOnce();
    state.holdings.nativeBalances[chainId] = '1';
    await render();
    expect(host.button('Send').disabled).toBe(false);
    expect(host.button('Cash Out').disabled).toBe(false);
  });

  it.each([['Edit profile', 'Editing profile'], ['Send', 'Recipient address'], ['Cash Out', 'Payment method']])(
    'discards %s on switching away and back or reconnecting the same address', async (button, label) => {
      await render();
      await host.click(host.button(button));
      expect(host.container.textContent).toContain(label);
      state.auth.accountAddress = '0xdef';
      await render();
      expect(host.container.textContent).not.toContain(label);
      state.auth.accountAddress = '0xabc';
      await render();
      expect(host.container.textContent).not.toContain(label);
      await host.click(host.button(button));
      expect(host.container.textContent).toContain(label);
      state.auth.sessionGeneration++;
      await render();
      expect(host.container.textContent).not.toContain(label);
    });

  it.each(['Send', 'Cash Out'])('keeps the %s confirmation visible during a post-success refresh', async button => {
    await render();
    await act(await fillForm(button));
    expect(state.holdings.refetch).toHaveBeenCalledOnce();
    Object.assign(state.holdings, { balances: [], nativeBalances: {}, coverage: 'loading', isLoading: true });
    await render();
    expect(host.button('Done')).toBeDefined();
    Object.assign(state.holdings, { coverage: 'complete', isLoading: false });
    await render();
    await host.click(host.button('Done'));
    expect(host.button('Done')).toBeUndefined();
  });

  it.each(['Send', 'Cash Out'])('dismisses an unfinished %s form only if its balance becomes unavailable', async button => {
    await render();
    await host.click(host.button(button));
    Object.assign(state.holdings, { coverage: 'incomplete', errors: [{ chainId: NETWORKS.gnosis.chainId }] });
    await render();
    expect(host.button('Cancel')).toBeDefined();
    state.holdings.nativeBalances[chainId] = null;
    await render();
    expect(host.button('Cancel')).toBeUndefined();
    state.holdings.nativeBalances[chainId] = '1';
    await render();
    expect(host.button('Cancel')).toBeUndefined();
  });

  it.each(['Send', 'Cash Out'])('refreshes once when %s settles after stopping the wait', async button => {
    await render();
    const finish = await stopWaiting(button);
    expect(state.holdings.refetch).not.toHaveBeenCalled();
    await finish();
    expect(state.holdings.refetch).toHaveBeenCalledOnce();
    expect(host.button('Done')).toBeUndefined();
    if (button === 'Cash Out') expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Cashout submitted' }));
  });

  it.each(['Send', 'Cash Out'])('defers a late %s refresh until the replacement draft closes', async button => {
    await render();
    const finish = await stopWaiting(button);
    await host.click(host.button(button));
    await host.change(inputs()[1], '0.75');
    await finish();
    expect(state.holdings.refetch).not.toHaveBeenCalled();
    expect(host.props(inputs()[1]).value).toBe('0.75');
    await host.click(host.button('Cancel'));
    expect(state.holdings.refetch).toHaveBeenCalledOnce();
  });

  it.each(['Send', 'Cash Out'])('ignores late %s outcomes after a new session starts', async button => {
    await render();
    const finish = await stopWaiting(button);
    state.auth = { ...state.auth, sessionGeneration: 2 };
    await render();
    await finish();
    expect(state.holdings.refetch).not.toHaveBeenCalled();
    expect(state.toast).not.toHaveBeenCalled();
  });
});
