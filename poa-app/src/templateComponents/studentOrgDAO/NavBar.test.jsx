import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import Notifications from '@/components/Notifications';

const state = vi.hoisted(() => ({ pathname: '/home', notifications: [], admin: false }));
vi.mock('next/router', () => ({ useRouter: () => state }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('next/link', () => ({ default: ({ children, ...props }) => <a {...props}>{children}</a> }));
vi.mock('@/context/NotificationContext', () => ({ useNotificationContext: () => state }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthHydrated: state.admin, isAuthenticated: state.admin }) }));
vi.mock('@/context/WalletContext', () => ({ useWalletUI: () => ({}) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ hasMemberRole: state.admin }) }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/features/tour/TourContext', () => ({ useTour: () => ({ isActive: state.tourActive, startTour: vi.fn() }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({
  orgId: 'org', hideTreasury: !state.admin, educationHubEnabled: !state.admin, zkEmailInvitesEnabled: state.admin,
}) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useIsOrgAdmin', () => ({ useIsOrgAdmin: () => ({ isAdmin: state.admin }) }));
vi.mock('@/hooks/useTaskDrafts', () => ({ useTaskDrafts: () => ({ count: state.admin ? 3 : 0, projectsWithDrafts: 2 }) }));
vi.mock('@/hooks/useVoteLanes', () => ({ useVoteLanes: () => ({ lanes: { needsVote: [{}] } }) }));

it.each([['/votes', 'Vote archive'], ['/leaderboard', 'Leaderboard'], ['/home', 'About us'],
  ['/tasks', 'Tasks'], ['/powered-by-poa', 'Powered by Poa'], ['/dashboard', 'Dashboard']])(
  'identifies %s in the picker with consistent Poa and organization links', (path, title) => {
    state.pathname = path;
    state.admin = false;
    state.tourActive = false;
    const html = renderToStaticMarkup(<Navbar />).replace(/<style[^>]*>.*?<\/style>/gs, '');
    expect(html).toMatch(new RegExp(`<option[^>]*selected[^>]*>${title}</option>`));
    expect(html).toMatch(/<a[^>]*href="\/powered-by-poa\/\?org=Test6"[^>]*aria-label="Powered by Poa"/);
    expect(html).toMatch(/<a[^>]*href="\/home\/\?org=Test6"[^>]*aria-label="About Test6"/);
    expect(html).toContain('/account/?org=Test6');
    expect(html).toContain('aria-label="Tour org"');
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).not.toMatch(/aria-label="Home"|Join or sign in|Treasury|Settings|Claim by Email|Open task drafts/);
    expect(html).toContain('Learn &amp; Earn');
    expect(html).not.toContain('1 vote needs you');
    expect(html).not.toContain('>Account</button>');
    if (path === '/tasks') expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>Tasks<\/a>/);
  }
);

it('retains privileged and optional navigation, draft counts and the organization tour', () => {
  state.admin = true;
  state.tourActive = false;
  state.pathname = '/dashboard';
  const html = renderToStaticMarkup(<Navbar />);
  expect(html).toContain('aria-label="Tour org"');
  expect(html).toContain('Open task drafts, 3 drafts in 2 projects');
  expect(html).toContain('Claim by Email');
  expect(html).toContain('1 vote needs you');
  expect(html).toContain('/settings/?org=Test6');
  expect(html).toContain('Treasury');
  expect(html).not.toContain('Learn &amp; Earn');
  state.tourActive = true;
  expect(renderToStaticMarkup(<Navbar />)).not.toContain('Tour org');
});

it.each([
  ['/settings/?org=Test6&section=rewards', '/settings/?org=Test6&section=rewards'],
  ['/treasury/?org=Other', '/home/?org=Test6'],
])('preserves a valid Account return link when reselecting Account from %s', (returnTo, expected) => {
  state.pathname = '/account';
  state.query = { org: 'Test6', returnTo };
  state.asPath = '/account/?' + new URLSearchParams(state.query);
  const html = renderToStaticMarkup(<Navbar />);
  const path = '/account/?org=Test6&amp;returnTo=' + encodeURIComponent(expected);
  expect(html).toContain('href="' + path + '" aria-current="page" aria-label="Account"');
  expect(html).toContain('value="' + path + '" selected="">Account</option>');
});

it('renders only actual notifications and distinguishes urgent errors', () => {
  expect(renderToStaticMarkup(<Notifications />)).toBe('');
  state.notifications = ['loading', 'success', 'error'].map(status => ({ id: status, status, message: status }));
  const html = renderToStaticMarkup(<Notifications />);
  expect(html.match(/role="status"/g)).toHaveLength(2);
  expect(html).toContain('role="alert"');
  expect(html).toContain('aria-label="Dismiss notification"');
});
