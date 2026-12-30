import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { describe, it, expect, vi } from 'vitest';
import { resolveTokenLabel } from '@/util/tokenLabel';
const state = vi.hoisted(() => ({ tokenLabel: 'Shares', address: '0x123', share: {} }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => state }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ address: state.address, userData: state.userData, isAccountReady: true, userDataLoading: false }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useTreasuryShare', () => ({ useTreasuryShare: () => ({ treasuryShare: 5, stableTotal: 10, combinedTotal: 35, userSharePct: 0.5,
  userPtBalance: 1, totalPtSupply: 2, isLoading: false, ...state.share }) }));
import { treasuryCurrencies } from '@/services/web3/domain/treasuryBalances';
import TokenBalancesGrid from '@/components/treasury/TokenBalancesGrid';
import TreasuryHeader from '@/components/treasury/TreasuryHeader';
const render = element => renderToStaticMarkup(React.createElement(ChakraProvider, null, element));

describe('treasury label and unknown display preservation', () => {
  it('shows native and configured holdings and links every account in the total', () => {
    state.orgChainId = 100;
    state.executorContractAddress = '0x' + 'a'.repeat(40);
    state.paymentManagerAddress = '0x' + 'b'.repeat(40);
    state.taskManagerContractAddress = '0x' + 'c'.repeat(40);
    try {
      const quantities = { xDAI: '32001000000000000000', BREAD: '9000000000000000000' };
      const balances = treasuryCurrencies(state.orgChainId).map(asset => ({ ...asset, balance: quantities[asset.symbol] || '0' }));
      const grid = render(React.createElement(TokenBalancesGrid, { balances }));
      expect(grid).toContain('xDAI');
      expect(grid).toContain('32.001');
      expect(grid).toContain('BREAD');
      expect(grid).toContain('9.00');
      const header = render(React.createElement(TreasuryHeader));
      expect(header).toContain('$35.00');
      expect(header).toContain('Treasury funds + task rewards');
      expect(header).toContain('Counts xDAI, BREAD');
      expect(header).toContain(`/address/${state.executorContractAddress}`);
      expect(header).toContain(`/address/${state.paymentManagerAddress}`);
      expect(header).toContain(`/address/${state.taskManagerContractAddress}`);
    } finally {
      delete state.orgChainId;
      delete state.executorContractAddress;
      delete state.paymentManagerAddress;
      delete state.taskManagerContractAddress;
    }
  });

  it('offers retry for an incomplete total without hiding the personal estimate', () => {
    state.share = { combinedTotal: null };
    try {
      const html = render(React.createElement(TreasuryHeader, { onRetry: vi.fn() }));
      expect(html).toContain('Try again');
      expect(html).toContain('$5.00');
      expect(html).not.toContain('$10.00');
      expect(html).not.toContain('$0.00');
    } finally {
      state.share = {};
    }
  });

  it('keeps Shares and configured symbol case in both holdings and personal summary', () => {
    for (const [useTokenSymbol, symbol, expected] of [[undefined, 'ALT', 'Shares'], [false, 'ALT', 'Shares'], [true, 'MiXeD', 'MiXeD'], [true, '', 'Shares']]) {
      state.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
      const holdings = render(React.createElement(TokenBalancesGrid, { totalSupply: '2000000000000000000' }));
      const personal = render(React.createElement(TreasuryHeader, { memberCount: 2 }));
      expect(holdings).toContain(expected);
      expect(personal).toContain(`of 2 ${expected}`);
      if (expected === 'MiXeD') expect(personal).not.toContain('mixed');
    }
  });
  it('only reports zero participation for a signed-in member with a confirmed zero balance', () => {
    state.share = { treasuryShare: 0, userSharePct: 0, userPtBalance: '0' };
    const header = () => render(React.createElement(TreasuryHeader));
    try {
      expect(header()).toContain('Your estimated share is unavailable');
      state.userData = { participationTokenBalanceWei: '1' };
      expect(header()).not.toContain('No Shares yet');
      state.userData = { participationTokenBalanceWei: '0' };
      expect(header()).toContain('No Shares yet');
      state.address = null;
      expect(header()).not.toContain('No Shares yet');
    } finally {
      state.address = '0x123';
      state.share = {};
      delete state.userData;
    }
  });

  it.each([0, 1])('distinguishes estimates from funded claims with %i open payouts', activeDistributionCount => {
    const html = render(React.createElement(TreasuryHeader, { activeDistributionCount, isAdmin: true }));
    expect(html).toContain('Members vote on payouts. This estimate is not guaranteed');
    expect(html).toContain('Each funded payout shows what you can claim');
    expect(html.includes('Check open payouts')).toBe(activeDistributionCount > 0);
    expect(html).toContain('Propose a payout');
    expect(render(React.createElement(TreasuryHeader))).not.toContain('Propose a payout');
  });

  it('shows missing pool balances and promises as unavailable rather than a zero or hidden row', () => {
    state.tokenLabel = 'Shares';
    const html = render(React.createElement(TokenBalancesGrid, { bountyPool: [{ address: `0x${'1'.repeat(40)}`,
      symbol: 'USDC', name: 'USD Coin', decimals: 6, isStable: true, balance: null, committed: null, shortfall: null }] }));
    expect(html).toContain('Unavailable');
    expect(html).toContain('promises unavailable');
  });
});
