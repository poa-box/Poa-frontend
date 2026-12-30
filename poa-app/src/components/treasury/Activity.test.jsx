import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import ActivityFeed from '@/components/treasury/ActivityFeed';
import HistoricalOverview from '@/components/treasury/HistoricalOverview';
import { NETWORKS } from '@/config/networks';
import { getBountyTokenOptions } from '@/util/tokens';

const router = vi.hoisted(() => ({ pathname: '/treasury', query: {}, replace: vi.fn() }));
vi.mock('next/router', () => ({ useRouter: () => router }));
vi.mock('next/dynamic', () => ({ default: () => () => <div>Daily chart</div> }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ orgChainId: NETWORKS.gnosis.chainId, orgId: 'Test6' }) }));
vi.mock('@/context/IdentityContext', () => ({ useIdentities: () => new Map() }));
vi.mock('@/components/common/UserIdentity', () => ({ default: ({ usernameHint }) => <span>{usernameHint}</span> }));

const chain = NETWORKS.gnosis;
const token = getBountyTokenOptions(chain.chainId)[0];
const native = '0x' + '0'.repeat(40);
const fees = Array.from({ length: 26 }, (_, i) => ({
  eventAt: 1775134800 - i, id: String(i), delta: '1000000000000', transactionHash: `hash-${i}`,
}));
const payment = { id: 'a', amount: '1000000000000000000', token: native, receivedAt: 1775134800, payer: '0xabc', payerUsername: 'member' };
const snapshot = data => ({
  source: { chainId: chain.chainId, endpoint: 'https://index.test', method: 'graphql', indexed: true, snapshot: 'pinned', block: { number: '100' } },
  data, coverage: { status: 'complete', receivedKeys: [], missingIds: [], failedIds: [], issues: [] },
});

let host;
beforeEach(() => {
  router.query = { org: 'Test6' };
  router.replace.mockClear();
  host = createParityHost();
});
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

describe('Treasury activity', () => {
  it('shows fees even with no deposits, preserves individual proofs and pages through all loaded entries', async () => {
    const feed = <ActivityFeed gasUsageEvents={fees} />;
    const proofs = () => host.nodes().filter(node => node.tagName === 'A');
    await host.render(feed);
    const toggle = host.nodes().find(node => host.props(node)?.['aria-expanded'] === false);
    expect(toggle.textContent).toContain('26 actions');
    await host.click(toggle);
    expect(proofs()).toHaveLength(26);
    expect(host.props(proofs()[25]).href).toBe(`${chain.blockExplorer}/tx/hash-25`);
    await host.click(toggle);
    expect(proofs()).toHaveLength(0);
    await host.click(host.button('Fees 26'));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/treasury', query: { org: 'Test6', activity: 'gas' } }, undefined, { shallow: true, scroll: false });
    router.query.activity = 'gas';
    await host.render(<ActivityFeed gasUsageEvents={fees} />);
    expect(proofs()).toHaveLength(12);
    await host.click(host.button('Show 12 more'));
    await host.click(host.button('Show 2 more'));
    expect(proofs()).toHaveLength(26);
    expect(host.container.textContent).not.toContain('Show ');
  });

  it('keeps native money apart from participation and does not call an unknown claim count zero', async () => {
    await host.render(<ActivityFeed payments={[payment]} distributions={[{
      id: 'p', createdAt: payment.receivedAt, payoutToken: native, totalAmount: '1',
    }]} />);
    expect(host.container.textContent).toContain(`+1.00 ${chain.nativeCurrency.symbol}`);
    expect(host.container.textContent).toContain('From member');
    expect(host.container.textContent).toContain('Claim count unavailable');
    expect(host.container.textContent).toContain(`<0.01 ${chain.nativeCurrency.symbol}`);
  });

  it('distinguishes loading and incomplete history from a known empty treasury', async () => {
    await host.render(<HistoricalOverview isLoading />);
    expect(host.container.textContent).toContain('Loading treasury history');
    await host.render(<HistoricalOverview />);
    expect(host.container.textContent).toContain('unavailable');
    await host.render(<HistoricalOverview financialFacts={{ payments: snapshot([]), distributions: snapshot([]) }} />);
    expect(host.container.textContent).toContain('first deposit');
  });

  it('compares a single day without loading the chart, then plots multiple days only for a single asset', async () => {
    const render = payments => host.render(<HistoricalOverview financialFacts={{ payments: snapshot(payments), distributions: snapshot([]) }} payments={payments} />);
    const tomorrow = { ...payment, receivedAt: payment.receivedAt + 86400 };
    await render([payment]);
    expect(host.container.textContent).toContain('(UTC)');
    expect(host.container.textContent).not.toContain('Daily chart');
    await render([payment, tomorrow]);
    expect(host.container.textContent).toContain('Daily chart');
    await render([payment, { ...tomorrow, token: token.address }]);
    expect(host.container.textContent).toContain(chain.nativeCurrency.symbol);
    expect(host.container.textContent).toContain(token.symbol);
    expect(host.container.textContent).not.toContain('Daily chart');
  });
});
