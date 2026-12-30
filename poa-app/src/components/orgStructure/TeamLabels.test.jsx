import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import SubjectDetailPanel from '@/components/accessV2/SubjectDetailPanel';
import { PERM_KEYS } from '@/lib/accessV2/permKeys';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { MemberCard } from '@/components/orgStructure/MembersSection';
import { GovernanceConfigSection } from '@/components/orgStructure/GovernanceConfigSection';

const context = vi.hoisted(() => ({}));
vi.mock('@/context/POContext', () => ({ usePOContext: () => context }));
vi.mock('@/components/common/UserIdentity', () => ({ default: () => null }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/mockChakra')).mockChakra());

vi.mock('@/hooks/accessV2', () => ({
  useAuthorityMemberships: () => ({ membersOf: () => [] }),
  usePendingActions: () => ({ forSubject: () => [] }),
  useAuthorityActions: () => ({}),
  useVouchCandidates: () => ({ candidatesFor: () => [] }),
}));
vi.mock('@/components/accessV2/SubjectVouchPanel', () => ({ default: () => null }));

it.each([
  [undefined, 'MiXeD', 'Shares'],
  [false, 'MiXeD', 'Shares'],
  [true, 'MiXeD', 'MiXeD'],
  [true, '', 'Shares'],
  [true, undefined, 'Shares'],
])('shows balances and total supply with the configured label (%s, %s)', (useTokenSymbol, symbol, label) => {
  context.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
  const details = renderToStaticMarkup(<SubjectDetailPanel isOpen subject={{
    name: 'Member', permEffective: key => key === PERM_KEYS.PT_APPROVE ? 1n : 0n,
  }} />);
  expect(details).toContain(`Approve ${label} requests`);
  const card = renderToStaticMarkup(<MemberCard member={{ participationTokenBalance: '14', totalTasksCompleted: 1, totalVotes: 1 }} />);
  expect(card).toContain(`14 ${label}`);
  const panel = renderToStaticMarkup(<GovernanceConfigSection
    governance={{ hybridVoting: { quorum: 25 }, directDemocracyVoting: { quorumPercentage: 50 } }}
    tokenInfo={{ name: 'Common', totalSupply: '50', symbol }} />);
  expect(panel).toContain(`50 ${label}`);
  if (label === 'Shares') expect(panel).not.toContain('MiXeD');
});

it.each([
  [null, 'Unavailable'],
  [undefined, 'Unavailable'],
  ['', 'Unavailable'],
  [0, 'Simple majority'],
  ['0', 'Simple majority'],
  ['25', 'Over 25%'],
  [50, 'Over 50%'],
])('shows the support rule for both vote types when the threshold is %s', (threshold, expected) => {
  const html = renderToStaticMarkup(<GovernanceConfigSection
    governance={{ hybridVoting: { quorum: threshold }, directDemocracyVoting: { quorumPercentage: threshold } }}
  />);
  expect(html.split(expected)).toHaveLength(3);
});

it('combines matching weights without treating all contributions as quadratic', () => {
  const html = renderToStaticMarkup(<GovernanceConfigSection
    governance={{ hybridVoting: { quorum: 25 } }}
    votingClasses={[
      { strategy: 'DIRECT', slicePct: '40' },
      { strategy: 'DIRECT', slicePct: 20 },
      { strategy: 'ERC20_BAL', slicePct: 15, quadratic: true },
      { strategy: 'ERC20_BAL', slicePct: 10 },
      { strategy: 'ERC20_BAL', slicePct: 15 },
      { strategy: 'UNKNOWN', slicePct: 0 },
    ]}
  />);
  expect(html).toMatch(/Membership<[^>]*><[^>]*>60%/);
  expect(html).toMatch(/Contributions \(quadratic\)<[^>]*><[^>]*>15%/);
  expect(html).toMatch(/Contributions<[^>]*><[^>]*>25%/);
  expect(html).not.toContain('Other voting methods');
});
