import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import AccountNavigationItem from '@/components/common/AccountNavigationItem';
import { accountReturnTarget } from '@/lib/navigation/accountReturn';
const state = vi.hoisted(() => ({ org: 'Test6', asPath: '/profileHub/?userDAO=Test6' }));
vi.mock('next/router', () => ({ useRouter: () => state }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => state.org }));
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('@chakra-ui/react', () => ({ MenuItem: ({ as: Component, children, href }) => <Component href={href}>{children}</Component> }));
beforeEach(() => { state.org = 'Test6'; state.pathname = '/profile'; });
it.each(['/profileHub/?userDAO=Test6', '/join/?org=Test6&subjectId=123&vouch=0xabc', '/tasks/?org=Test6&projectId=123&view=board#task'])('carries real menu entry location %s through refresh', source => {
  state.asPath = source;
  const html = renderToStaticMarkup(<AccountNavigationItem />);
  const href = html.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&');
  const query = Object.fromEntries(new URL(href, 'https://poa.invalid').searchParams);
  expect(accountReturnTarget(query)).toBe(source);
});
it('rebuilds organization context instead of carrying the old return target into another org', () => {
  state.org = 'Other'; state.asPath = '/join/?org=Test6';
  const html = renderToStaticMarkup(<AccountNavigationItem />);
  const query = Object.fromEntries(new URL(html.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'), 'https://poa.invalid').searchParams);
  expect(accountReturnTarget(query)).toBe('/home/?org=Other');
});

it('omits the self-link that would discard the account return destination', () => {
  state.pathname = '/account';
  state.asPath = '/account/?org=Test6&returnTo=%2Fprofile%2F%3Forg%3DTest6';
  expect(renderToStaticMarkup(<AccountNavigationItem />)).toBe('');
});
