import React from 'react';
import { resolveTokenLabel } from '@/util/tokenLabel';
import VotingEducationHeader, { VotingEducationContent } from '@/components/voting/VotingEducationHeader';
import OrgConstitution from '@/components/voting/OrgConstitution';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const live = vi.hoisted(() => ({ estimate: vi.fn() }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/mockChakra')).mockChakra());
vi.mock('@chakra-ui/icons', () => ({ ChevronRightIcon: () => null, ChevronDownIcon: () => null,
  ChevronUpIcon: () => null, CheckIcon: () => null, CloseIcon: () => null }));
vi.mock('@/hooks/useVotingPower', () => ({ useVotingPower: live.estimate }));
vi.mock('@/hooks/useRoleNames', () => ({ useRoleNames: () => ({
  getRoleNames: () => ['Stewards'],
  getRoleNamesString: ids => ids.map(id => id === '8' ? 'Editors' : 'Stewards').join(', '),
}) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ hasMemberRole: true, isAccountReady: true, userData: { hatIds: ['7'] } }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ poMembers: 11, participationTokenAddress: '0xAbC', tokenLabel: live.tokenLabel }) }));
vi.mock('@/features/tour', () => ({ useTour: () => ({}) }));
vi.mock('@/hooks/useVotingIntro', () => ({ useVotingIntro: () => ({}) }));
vi.mock('@/components/voting/VotingIntroNudge', () => ({ VotingIntroNudge: ({ children }) => children }));
vi.mock('@/context/VotingContext', () => ({ useVotingContext: () => live.rules }));
vi.mock('@/hooks/accessV2/useOrgAuthority', () => ({ useOrgAuthority: () => ({ enabled: true }) }));
vi.mock('@/lib/voting/setterAvailability', () => ({ getAvailableTemplateById: () => true }));
import { VotePowerReceipt } from '@/components/voting/VotePowerReceipt';

beforeEach(() => {
  live.estimate.mockReset().mockImplementation(() => live.power);
  live.tokenLabel = undefined;
  live.rules = {};
  live.power = { votingType: 'Hybrid', totalSharePct: 11.5, percentOfTotal: 11.5, breakdownStatus: 'ready',
    classBreakdown: [{ classIndex: 0, strategy: 'DIRECT', slicePct: 80, contributionToTotalPct: 80 / 11,
      eligible: true, _holders: 11, roleNames: [] },
    { classIndex: 1, strategy: 'ERC20_BAL', slicePct: 20, contributionToTotalPct: 11.5 - 80 / 11,
      eligible: true, userRawPower: 5, roleNames: [], shareKnown: true }] };
});
// Read the labeled rows as text so splitting a value into a separate column
// does not change the evidence being checked.
const render = props => renderToStaticMarkup(<VotePowerReceipt variant="compact" {...props} />)
  .replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

describe('proposal-specific voting voice display', () => {
  it('shows 1 of 11 equal voices for a DD poll inside an 80/20 blended organization', () => {
    const html = render({ votingType: 'Direct Democracy', eligibleCount: 11 });
    expect(html).toContain('1 of 11 members = 9.1% if everyone votes.');
    expect(html).not.toContain('11.5%');
  });

  it('uses the poll eligible denominator for a restricted DD poll and shows no blended fallback while it is unavailable', () => {
    expect(render({ votingType: 'Direct Democracy', eligibleCount: 2, restrictedHatIds: ['7'] })).toContain('1 of 2 members = 50.0%');
    const unknown = render({ votingType: 'Direct Democracy', eligibleCount: 0 });
    expect(unknown).toContain('Every eligible member has one equal vote.');
    expect(unknown).not.toContain('11.5%'); expect(unknown).not.toContain('9.1%');
  });

  it('shows the saved 35/65 split instead of the current 80/20 estimate', () => {
    live.tokenLabel = resolveTokenLabel({ useTokenSymbol: true, symbol: 'pOa' });
    const html = render({ votingType: 'Hybrid', proposalClasses: [
      { strategy: 'DIRECT', slicePct: 35, subjectId: { state: 'known', value: '7' } },
      { strategy: 'ERC20_BAL', slicePct: 65, quadratic: true, asset: '0xabc', minBalance: '1000000000000000000' },
    ], balances: { '0xabc': { state: 'known', value: '2500000000000000000' } } });
    expect(html).toContain('35% Membership — equal votes · Stewards');
    expect(html).toContain('65% Contributions · pOa Weight is based on the square root of your balance (quadratic).');
    expect(html).toContain('Minimum · 1 pOa');
    expect(html).toContain('You have 2.5 pOa');
    expect(html).toContain('depends on who votes');
    expect(html).not.toMatch(/11.5%|80%|20%|of this decision/);
  });

  it('keeps restricted and distinct classes without assuming every balance uses Shares', () => {
    const html = render({ votingType: 'Hybrid', restrictedHatIds: ['9'], proposalClasses: [
      { strategy: 'DIRECT', slicePct: 20 },
      { strategy: 'DIRECT', slicePct: 30, hatIds: ['7'], subjectId: { state: 'known', value: '0' } },
      { strategy: 'ERC20_BAL', slicePct: 50, asset: '0xdef' },
    ] });
    expect(html).toContain('Restricted to Stewards');
    expect(html).toContain('20% Membership');
    expect(html).toContain('30% Membership — equal votes · Stewards');
    expect(html).toContain('50% Contributions');
    expect(html).not.toMatch(/Shares|11.5%/);
  });

  it.each([undefined, { state: 'unknown' }])('keeps weights without inferring roles from unverified bindings (%j)', subjectId => {
    const html = render({ votingType: 'Hybrid', proposalClasses: [
      { strategy: 'ERC20_BAL', slicePct: 100, asset: '0xabc', hatIds: ['7'], subjectId },
    ] });
    expect(html).toContain('100% Contributions · Shares Weight is proportional to your balance.');
    expect(html).toContain('Eligible roles are unconfirmed');
    expect(html).not.toContain('Stewards');
  });

  it('uses the saved role in place of the older role list when the binding is nonzero', () => {
    const html = render({ votingType: 'Hybrid', proposalClasses: [
      { strategy: 'DIRECT', slicePct: 100, hatIds: ['7'], subjectId: { state: 'known', value: '8' } },
    ] });
    expect(html).toContain('Membership — equal votes · Editors');
    expect(html).not.toMatch(/Stewards|unconfirmed/);
  });

  it('reports missing proposal weights without an organization fallback', () => {
    const html = render({ votingType: 'Hybrid', eligibleCount: 11 });
    expect(html).toContain('unavailable');
    expect(html).not.toContain('%');
  });

  it('skips organization estimates for both types of proposal', () => {
    render({ votingType: 'Direct Democracy', eligibleCount: 11 });
    render({ votingType: 'Hybrid', proposalClasses: [] });
    expect(live.estimate).not.toHaveBeenCalled();
  });

  it('preserves approximate counts in the expanded calculation', () => {
    live.power.classBreakdown[0].approximate = true;
    expect(render({})).toContain('80% ÷ about 11 equal votes, or about 7.3% each.');
  });

  it('retains organization-level receipt estimates', () => {
    expect(render({})).toContain('11.5%');
    live.power.votingType = 'Direct Democracy';
    expect(render({})).toContain('1 of 11 members = 9.1%');
  });

  it('does not substitute the organization population when a proposal denominator is missing', () => {
    for (const eligibleCount of [undefined, null]) {
      const html = render({ votingType: 'Direct Democracy', eligibleCount, restrictedHatIds: ['7'] });
      expect(html).toContain('Every eligible member has one equal vote.');
      expect(html).not.toContain('9.1%'); expect(html).not.toContain('11.5%');
    }
  });

  it('preserves an approximate electorate label instead of presenting an estimate as exact', () => {
    expect(render({ votingType: 'Direct Democracy', eligibleCount: 11, approximate: true })).toContain('1 of about 11 members = ~9.1%');
  });
});

const rules = () => renderToStaticMarkup(<OrgConstitution defaultOpen voteGate={{ hasBinding: true, hasPolls: true }} />);

describe('organization voting rules', () => {
  it('does not infer equal votes, eligible roles or thresholds from unresolved rules', () => {
    live.rules.loading = true;
    expect(rules()).toContain('Loading voting weights');
    expect(rules()).not.toMatch(/Every member|simple majority|No roles can vote/);
    live.rules = { error: true, ddVotingHats: [] };
    expect(rules()).toContain('Binding vote weights are unavailable');
    for (const ddVotingHats of [[], ['7'], null]) {
      live.rules = { ddVotingHats, hybridThresholdPct: 60, hybridQuorum: 4, ddThresholdPct: 0, ddQuorum: 2 };
      const html = rules();
      expect(html).toContain('Each eligible member has one vote. Check each poll for eligibility.');
      expect(html).not.toMatch(/No roles can vote|Eligible roles include|quorum [24] of 11/);
      expect(html).toContain('quorum 4');
      expect(html).toContain('quorum 2');
    }
  });

  it.each([
    [undefined, 'pOa', 'Shares'], [false, 'pOa', 'Shares'], [true, 'pOa', 'pOa'],
    [true, ' ', 'Shares'], [true, undefined, 'Shares'],
  ])('uses the configured unit for rules and receipts (%s, %s)', (useTokenSymbol, symbol, label) => {
    live.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
    const entry = live.power.classBreakdown[1];
    live.rules.votingClasses = [entry];
    for (const [minBalance, amount] of [['1', '0.000000000000000001'], ['1250000000000000000', '1.25'], ['10000000000000000000', '10']]) {
      entry.minBalance = minBalance;
      expect(rules()).toContain('Minimum balance: ' + amount + ' ' + label);
    }
    expect(rules()).toContain('Contributors — ' + label);
    live.rules.votingClasses = live.power.classBreakdown;
    const education = renderToStaticMarkup(<VotingEducationContent selectedTab={0} PTVoteType="Hybrid" />);
    expect(education).toContain('proportional to your ' + label + ' balance');
    expect(render({ variant: 'full' })).toContain('Contributors — ' + label);
    expect(render({ variant: 'full' })).toContain('5 ' + label);
    Object.assign(entry, { eligible: false, ineligibleReason: 'below_min_balance' });
    expect(render({ variant: 'full' })).toContain('10 ' + label + ' minimum');
  });
});

it('shows the binding estimate without deriving poll eligibility from member count', () => {
  const html = renderToStaticMarkup(<VotingEducationHeader selectedTab={0} PTVoteType="Hybrid" />);
  expect(html).toContain('11.5%');
  expect(html).not.toContain('9.1%');
});

it('describes equal voting without claiming that contributions affect the result', () => {
  live.rules.votingClasses = [{ strategy: 'DIRECT', slicePct: 100 }, { strategy: 'ERC20_BAL', slicePct: 0 }];
  live.power.classBreakdown = [live.power.classBreakdown[0]];
  const html = renderToStaticMarkup(<VotingEducationContent selectedTab={0} PTVoteType="Hybrid" />);
  expect(html).toContain('Each eligible voter has equal weight.');
  expect(html).not.toMatch(/membership \+ contributions|blended weights|Ana also has/i);
});
