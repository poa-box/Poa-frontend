import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { resolveTokenLabel } from '@/util/tokenLabel';
import AccountMembership from '@/components/account/AccountMembership';

vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('@/components/common/OrgLogo', () => ({ default: () => null }));

const render = overrides => renderToStaticMarkup(<AccountMembership membership={{
  organization: { name: 'Art & Code' },
  participationTokenBalance: '13000000000000000000',
  ...overrides,
}} />);

it.each([
  [undefined, 'xyz', 'Shares'],
  [false, 'xyz', 'Shares'],
  [true, '', 'Shares'],
  [true, undefined, 'Shares'],
  [true, 'ArtPoints', 'ArtPoints'],
])('preserves each organization’s reward label (%s, %s)', (useTokenSymbol, symbol, label) => {
  const tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
  expect(render({ tokenLabel })).toContain(`13 ${label}`);
});

it('retains the organization and member destinations, without turning missing data into zero', () => {
  const html = render({ participationTokenBalance: null, totalVotes: 0 });
  expect(html).toContain('/home/?org=Art+%26+Code');
  expect(html).toContain('/profile/?org=Art+%26+Code');
  expect(html).toContain('— Shares');
  expect(html).toContain('<dt>Tasks completed</dt><dd>—</dd>');
  expect(html).toContain('<dt>Votes cast</dt><dd>0</dd>');
});
