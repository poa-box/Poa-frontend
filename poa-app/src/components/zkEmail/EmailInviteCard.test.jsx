import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { describe, expect, it, vi } from 'vitest';
import EmailInviteCard from '@/components/zkEmail/EmailInviteCard';

vi.mock('next/router', () => ({ useRouter: () => ({}) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Community' }));
vi.mock('@/hooks/useZkEmailInviteSummary', () => ({
  useZkEmailInviteSummary: () => { throw new Error('Join already fetched this invite list'); },
}));

const render = (overrides = {}, variant = 'join') => {
  const summary = {
    status: 'active', emailCount: 0,
    domains: [{ domain: 'example.org', roleNames: ['Member'] }],
    roleNames: ['Member'],
    ...overrides,
  };
  return renderToStaticMarkup(<ChakraProvider>
    <EmailInviteCard summary={summary} variant={variant} />
  </ChakraProvider>);
};

describe('verified email options on the join page', () => {
  it('puts the one eligible domain beside the action and preserves role details', () => {
    const html = render();
    expect(html).toContain('Do you use @example.org?');
    expect(html).toContain('Member');
    expect(html.match(/Continue with email/g)).toHaveLength(1);
    expect(render({}, 'join-details')).not.toContain('Continue with email');
  });

  it('does not imply a domain is required when personal invitations are also valid', () => {
    const html = render({ emailCount: 1 });
    expect(html).toContain('Have an email invitation?');
    expect(html).toContain('personal invitation');
  });

  it.each(['unknown', 'dormant', 'absent', 'loading', 'degraded'])('never advertises unverified domains for %s', status => {
    const html = render({ status });
    expect(html).not.toContain('example.org');
    expect(html.includes('Continue with email')).toBe(status === 'degraded');
  });
});
