import React, { act } from 'react';
import { createParityHost } from '@/test/parityHost';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ directory: {}, retry: vi.fn(), startTour: vi.fn(), buttons: [] }));
vi.mock('@/hooks/useTransactionWithNotification', () => ({ useTransactionWithNotification: () => ({ executeWithNotification: vi.fn() }) }));
vi.mock('@chakra-ui/react', async () => {
  const { mockChakra } = await import('@/test/mockChakra');
  const chakra = mockChakra(fixture.buttons);
  chakra.useDisclosure = () => ({ onOpen: fixture.open, onClose: vi.fn(), isOpen: fixture.dialog });
  chakra.Modal = function Modal({ isOpen, children }) { return isOpen ? children : null; };
  return chakra;
});
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: 'a' }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({ isConnected: fixture.connected }), useConnectModal: () => ({ openConnectModal: vi.fn() }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthHydrated: true }) }));
vi.mock('@/hooks/useGlobalAccount', () => ({ useGlobalAccount: () => ({ ...fixture.account }) }));
vi.mock('@/context/profileHubContext', () => ({ useProfileHubContext: () => fixture.directory }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({}) }));
vi.mock('@/features/tour', () => ({ useTour: () => ({ startTour: fixture.startTour }) }));
vi.mock('@/components/marketing/primitives', () => ({ MarketingRoot: ({ children }) => children }));
vi.mock('@/components/marketing/chrome/MarketingFooter', () => ({ default: () => null }));
vi.mock('@/hooks/useLandingInflows', () => ({ default: enabled => enabled ? fixture.inflows : { isLoading: true } }));
vi.mock('@/components/marketing/chrome/MarketingNav', () => ({ default: ({ accountMenuItem }) => { fixture.action = accountMenuItem; return null; } }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
import ExplorePage from '@/components/explore/ExplorePage';
const org = { id: 'Known Community', orgId: 'community', chainId: 100, taskCounts: null, totalMembers: null, aboutInfo: { description: 'Together' } };
function render() { fixture.buttons.length = 0; return renderToStaticMarkup(<ExplorePage />); }
beforeEach(() => {
  fixture.buttons.length = 0;
  fixture.dialog = false; fixture.open = vi.fn(() => { fixture.dialog = true; }); fixture.connected = false; fixture.account = { hasAccount: false };
  vi.clearAllMocks(); fixture.directory = { perpetualOrganizations: [], isLoading: false, isComplete: false, unavailableChains: [100], refetch: fixture.retry };
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); }));
});
afterEach(() => vi.unstubAllGlobals());
describe('explore directory coverage', () => {
  it.each([0, 1, 105])('renders a verified current member total %s rather than historical rows', count => {
    fixture.directory.perpetualOrganizations = [{ ...org, totalMembers: count }];
    const html = render();
    expect(html).toContain(`>${count} member${count === 1 ? '' : 's'}</div>`);
  });
  it('renders a failed empty source as unavailable with a working retry, never a known empty directory', async () => {
    const html = render(); expect(html).toContain('Organizations unavailable'); expect(html).toContain('Gnosis');
    expect(html).not.toContain('No organizations yet');
    await fixture.buttons.find(button => button.children === 'Try again').onClick(); expect(fixture.retry).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
  });
  it('preserves known cards and honest partial count while an unavailable chain retries', () => {
    fixture.directory.perpetualOrganizations = [org]; let html = render();
    expect(html).toContain('Known Community'); expect(html).toContain('1 available'); expect(html).toContain('Some organizations are unavailable');
    expect(html).toContain('Members —');
    fixture.directory.isLoading = true; html = render();
    expect(html).toContain('Known Community'); expect(html).toContain('Together');
  });
  it('shows the empty message only after complete enumeration and clears the outage notice on recovery', () => {
    fixture.directory.isComplete = true; fixture.directory.unavailableChains = [];
    let html = render(); expect(html).toContain('No organizations yet'); expect(html).not.toContain('Some organizations are unavailable');
    fixture.directory.perpetualOrganizations = [org]; html = render();
    expect(html).toContain('Known Community'); expect(html).not.toContain('1 available'); expect(html).not.toContain('No organizations yet');
  });
});

it('offers signup only for confirmed missing accounts and preserves retry', () => {
  fixture.connected = true;
  fixture.account = { isLoading: true };
  render();
  expect(fixture.action.onClick).toBeUndefined();
  fixture.account = { hasAccount: null, refetchAccount: fixture.retry };
  render();
  fixture.action.onClick();
  expect(fixture.retry).toHaveBeenCalledOnce();
  fixture.account = { hasAccount: false };
  render();
  expect(fixture.action.text).toBe('Sign Up');
  fixture.action.onClick();
  expect(fixture.open).toHaveBeenCalledOnce();
});

it('filters visible groups by description, keeps visit links and opens a live tour preview', () => {
  fixture.directory.isComplete = true;
  fixture.directory.perpetualOrganizations = [
    org,
    { ...org, id: 'Another group', orgId: 'another', aboutInfo: null },
    { ...org, id: 'Test6', orgId: 'hidden' },
  ];
  const host = createParityHost();
  try {
    host.render(<ExplorePage />);
    const find = label => host.nodes().find(node => node.attributes['aria-label'] === label);
    expect(host.container.textContent).toContain('2 organizations');
    expect(host.container.textContent).not.toContain('Test6');
    expect(find('Visit Known Community').attributes.href).toBe('/home?org=Known%20Community');
    const search = find('Search organizations');
    host.change(search, 'missing');
    expect(host.container.textContent).toContain('No matches yet');
    search.focus = vi.fn();
    host.click(find('Clear search'));
    expect(search.focus).toHaveBeenCalledOnce();
    host.change(search, ' TOGETHER ');
    expect(host.container.textContent).toContain('1 of 2 organizations');
    expect(host.container.textContent).not.toContain('Another group');
    host.click(find('About Known Community'));
    expect(host.container.textContent).toContain('Read the joining guide');
    fixture.directory.perpetualOrganizations = [{ ...org, totalMembers: 0, taskCounts: { open: 0, total: 1 } }];
    host.render(<ExplorePage />);
    expect(host.container.textContent.match(/0 open tasks1 total task/g)).toHaveLength(2);
    fixture.buttons.findLast(button => button.children === 'Take a tour').onClick();
    expect(fixture.startTour).toHaveBeenCalledWith(org.id);
  } finally {
    host.unmount();
  }
});

it('loads inflows on disclosure, retries missing data and displays a verified zero', () => {
  fixture.inflows = { status: 'unavailable', retry: fixture.retry };
  const host = createParityHost();
  try {
    host.render(<ExplorePage />);
    expect(host.container.textContent).toContain('Total inflows across Poa · Loading…');
    const details = host.nodes().find(node => node.tagName === 'DETAILS');
    act(() => host.props(details).onToggle({ currentTarget: { open: true } }));
    expect(host.container.textContent).toContain('Total inflows across Poa · Unavailable');
    expect(host.container.textContent).toContain('We couldn’t verify every deposit');
    host.click(host.button('Retry inflows'));
    expect(fixture.retry).toHaveBeenCalledOnce();
    fixture.inflows = { status: 'ready', formattedUsd: '$0' };
    host.render(<ExplorePage />);
    expect(host.container.textContent).toContain('Total inflows across Poa · $0');
  } finally {
    host.unmount();
  }
});

it('does not infer zero from empty or incomplete counts', () => {
  fixture.directory.perpetualOrganizations = [{ ...org, totalMembers: '', taskCounts: { total: '2' } }];
  const html = render();
  expect(html).toContain('Members —');
  expect(html).toContain('Open tasks unavailable');
  expect(html).toContain('2 total tasks');
});
