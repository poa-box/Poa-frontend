import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { resolveTokenLabel } from '@/util/tokenLabel';
import HomePage from '@/features/application/pages/HomePage';
import PoweredByPoaPage from '@/features/application/pages/PoweredByPoaPage';

const state = vi.hoisted(() => ({}));
vi.mock('next/link', () => ({ default: ({ href, children }) => <a href={href}>{children}</a> }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => state.gate }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Local Club' }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => state.org }));
vi.mock('@/context/authState', () => ({ useAuth: () => state.auth }));

let host;
beforeEach(() => {
  state.org = { poMembers: 12, completedTaskAmount: 0, activeTaskAmount: 4 };
  state.auth = { isAuthHydrated: false };
  state.gate = null;
});
afterEach(async () => {
  await host?.unmount();
  host = null;
  vi.unstubAllGlobals();
});

it('opens the public overview before identity settles, then offers the right next step', async () => {
  host = createParityHost();
  const urls = () => host.nodes().filter(node => node.tagName === 'A').map(node => host.props(node).href);
  await host.render(<HomePage />);
  expect(host.container.textContent).toContain('Local Club');
  expect(urls()).toContain('/dashboard/?org=Local+Club');
  expect(urls()).not.toContain('/join/?org=Local+Club');
  state.auth.isAuthHydrated = true;
  await host.render(<HomePage />);
  expect(urls()).toContain('/join/?org=Local+Club');
  expect(host.container.textContent).toContain('Join or sign in');
  state.auth.isAuthenticated = true;
  await host.render(<HomePage />);
  expect(host.container.textContent).not.toContain('Join or sign in');
  expect(urls()).toContain('/join/?org=Local+Club&view=roles');
  expect(urls()).toContain('/profile/?org=Local+Club');
});

it('uses the actual description, available sections, counts and safe public links', () => {
  state.org.poDescription = 'A student group';
  state.org.educationHubEnabled = true;
  state.org.poLinks = [{ name: 'Resources', url: 'https://example.org' }, { name: 'Invalid', url: 'javascript:alert(1)' }];
  const html = renderToStaticMarkup(<HomePage />);
  expect(html).toContain('A student group');
  expect(html).toContain('href="https://example.org"');
  expect(html).toContain('/learn/?org=Local+Club');
  expect(html).toContain('/powered-by-poa/?org=Local+Club');
  expect(html).toContain('0</dd>');
  expect(html).not.toMatch(/javascript:|Unavailable|Task totals are unavailable/);
});

it('handles missing artwork and description, disabled education and incomplete activity', async () => {
  state.org.poDescription = 'Organization description loading from IPFS...';
  state.org.activeTaskAmount = null;
  state.org.taskCountsRead = { error: 'Unavailable', canRetry: true, refetch: vi.fn() };
  const html = renderToStaticMarkup(<HomePage />);
  expect(html).not.toMatch(/IPFS|Learn &amp; Earn|<img/);
  expect(html).toContain('>L</span>');
  expect(html).toContain('Task totals are unavailable');
  host = createParityHost();
  await host.render(<HomePage />);
  await host.click(host.button('Try again'));
  expect(state.org.taskCountsRead.refetch).toHaveBeenCalledOnce();
});

it.each([
  [undefined, undefined, 'Shares'],
  [false, 'abc', 'Shares'],
  [true, 'AbC', 'AbC'],
  [true, ' ', 'Shares'],
])('explains participation in this organization’s terms and keeps links scoped (%s, %s)', (useTokenSymbol, symbol, expected) => {
  state.org.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
  const html = renderToStaticMarkup(<PoweredByPoaPage />);
  expect(html).toContain('Local Club is powered by Poa');
  expect(html).toContain(`Approved tasks can earn ${expected}`);
  expect(html).toContain('/rules/?org=Local+Club');
  expect(html).toContain('/home/?org=Local+Club');
  expect(html).toContain('/tasks/?org=Local+Club');
  expect(html).toContain('https://github.com/poa-box');
});

it('does not fabricate a page for an unavailable organization', () => {
  state.gate = <span>Organization not found</span>;
  for (const Page of [HomePage, PoweredByPoaPage]) {
    expect(renderToStaticMarkup(<Page />)).toBe('<span>Organization not found</span>');
  }
});
