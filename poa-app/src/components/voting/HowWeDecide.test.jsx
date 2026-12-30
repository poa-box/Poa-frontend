import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { computeClassWeightedScores } from '@poa-box/core/reads/vote';
import HowWeDecide from '@/components/voting/HowWeDecide';
import VotingEducationHeader from '@/components/voting/VotingEducationHeader';
import { VotingBoard } from '@/components/voting/VotingBoard';
import OngoingPolls from '@/components/userPage/OngoingPolls';
import { BINDING_BADGE, POLL_BADGE } from '@/config/votingVocabularyCore';
import { resolveTokenLabel } from '@/util/tokenLabel';

const state = vi.hoisted(() => ({}));
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: state.query }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'School & Community' }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => state.org }));
vi.mock('@/context/VotingContext', () => ({ useVotingContext: () => state.rules }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => state.user }));
vi.mock('@/features/tour', () => ({ useTour: () => state.tour }));
vi.mock('@/hooks/useVoteCreateGate', () => ({ useVoteCreateGate: () => state.gate }));
vi.mock('@/hooks/useRoleNames', () => ({ useRoleNames: () => ({ getRoleNames: ids => ids.map(id => 'Team ' + id) }) }));
vi.mock('@/hooks/useVotingIntro', () => ({ useVotingIntro: () => ({}) }));
vi.mock('@/hooks/useVotingPower', () => ({ useVotingPower: () => ({ totalSharePct: 11.5 }) }));
vi.mock('@/components/voting/VotePowerReceipt', () => ({ VotePowerReceipt: () => 'Personal receipt' }));
vi.mock('@/components/voting/ProposalCard', () => ({ ProposalCard: ({ proposal }) => proposal.title }));

beforeEach(() => {
  state.org = { hybridVotingContractAddress: 'binding', directDemocracyVotingContractAddress: 'polls' };
  state.rules = { votingType: 'Hybrid', votingClasses: [
    { strategy: 'DIRECT', slicePct: 70 },
    { strategy: 'ERC20_BAL', slicePct: 30, quadratic: true },
  ] };
  state.user = { isAccountReady: true, hasMemberRole: false };
  state.gate = {};
  state.tour = {};
  state.query = {};
});
const dashboard = () => renderToStaticMarkup(<HowWeDecide />);
const guide = () => renderToStaticMarkup(<VotingEducationHeader selectedTab={0} PTVoteType={state.rules.votingType} />);

describe('Current voting rules', () => {
  it('offers the full voting guide and past results without requiring open proposals', () => {
    const html = renderToStaticMarkup(<><HowWeDecide /><OngoingPolls /></>);
    expect(html).toContain('href="/voting/?org=School+%26+Community"');
    expect(html).toContain('href="/votes/?org=School+%26+Community"');
    expect(html).toContain('70%');
    expect(html).toContain('30%');
    expect(html).toContain('each eligible member has one vote');
    expect(html).not.toContain('Your estimated weight');
  });

  it('never displays a fabricated split for incomplete classes, failures, or poll-only groups', () => {
    state.rules = { votingClasses: [{ strategy: 'DIRECT', slicePct: 70 }], loading: true };
    expect(dashboard()).toContain('Loading voting weights');
    expect(dashboard()).not.toContain('70%');
    state.rules.error = true;
    expect(dashboard()).toContain('weights are unavailable');
    state.org.hybridVotingContractAddress = '';
    state.rules = { votingType: 'Direct Democracy', votingClasses: [] };
    expect(guide()).toContain('Each eligible member has one vote.');
    expect(guide()).not.toContain('Binding decisions');
  });

  it('keeps the guide short until expanded and distinguishes personal estimates from a voting example', () => {
    state.user = { hasMemberRole: true, isAccountReady: false };
    expect(guide()).not.toContain('11.5%');
    state.user.isAccountReady = true;
    expect(guide()).toContain('11.5%');
    expect(guide()).not.toContain('Personal receipt');
    expect(guide()).not.toContain('Suppose five people');
    state.tour = { currentStepDef: { id: 'voting-hybrid-detail' }, isActive: true };
    const html = guide();
    expect(html).toContain('Personal receipt');
    // Five equal membership votes. Ana has 10% of the contribution power
    // actually cast and puts all her weight on the first choice.
    const seats = [10, 20, 20, 20, 30].map((power, index) => ({
      classRawPowers: [100n, BigInt(power)], weights: index === 0 ? [100, 0] : [0, 100],
    }));
    const [ana] = computeClassWeightedScores(seats, [70, 30], 2);
    expect(ana).toBe(17);
    expect(html).toContain(ana.toFixed(1) + '%');
    expect(html.match(/square root/g)).toHaveLength(1);
    expect(html.match(/count equally/g)).toHaveLength(1);
    expect(html).toContain('Quorum');
    expect(html).toContain('data-tour="voting-hybrid-detail"');
  });

  it.each([
    [undefined, 'sHr', 'Shares'], [false, 'sHr', 'Shares'], [true, 'sHr', 'sHr'],
    [true, ' ', 'Shares'], [true, undefined, 'Shares'],
  ])('uses configured balance units for contributions (%s, %s)', (useTokenSymbol, symbol, label) => {
    state.org.tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
    expect(guide()).toContain(label + ' balance');
  });

  it('keeps multiple membership groups visible without describing a two-part model', () => {
    state.rules.votingClasses = [
      { strategy: 'DIRECT', slicePct: 25, hatIds: ['A'] }, { strategy: 'DIRECT', slicePct: 25, hatIds: ['B'] },
      { strategy: 'ERC20_BAL', slicePct: 50 }, { strategy: 'ERC20_BAL', slicePct: 0 },
    ];
    state.tour = { currentStepDef: { id: 'voting-hybrid-detail' }, isActive: true };
    const html = guide();
    expect(html).toContain('membership 1');
    expect(html).toContain('membership 2');
    expect(html).toContain('Team A');
    expect(html).toContain('Team B');
    expect(html).not.toContain('Suppose five people');
    expect(html.match(/<li/g)).toHaveLength(3);
  });
});

it('retains visible results on a failed refresh and carries the selected filter into the archive', () => {
  state.query = { kind: 'polls' };
  const lanes = {
    liveVotes: [{ id: 'a', title: 'Binding proposal', typeBadge: BINDING_BADGE }],
    recentOutcomes: [{ id: 'b', title: 'Earlier poll', typeBadge: POLL_BADGE }],
  };
  const html = renderToStaticMarkup(<VotingBoard lanes={lanes} error orgName="School & Community" />);
  expect(html).toContain('Earlier poll');
  expect(html).not.toContain('Binding proposal');
  expect(html).toContain('couldn’t refresh');
  expect(html).toContain('/votes/?org=School+%26+Community&amp;kind=polls');
});

it('keeps real outcomes and the history link reachable when there is nothing to vote on', () => {
  const html = renderToStaticMarkup(<VotingBoard lanes={{}} hasMore orgName="School & Community" />);
  expect(html).toContain('No open votes in these results.');
  expect(html).toContain('View history');
  expect(html).not.toContain('Join or sign in');
});

it('shows the dashboard create link only after a successful read for a confirmed creator', () => {
  const render = props => renderToStaticMarkup(<OngoingPolls {...props} />);
  state.gate = { canCreateAny: true, creatorGateSettled: false };
  expect(render({})).not.toContain('Create vote');
  state.gate.creatorGateSettled = true;
  expect(render({ loading: true })).not.toContain('Create vote');
  expect(render({ error: true })).not.toContain('Create vote');
  expect(render({})).toContain('href="/voting/?org=School+%26+Community#create-vote"');
  expect(render({})).toContain('Past results');
  state.gate.canCreateAny = false;
  expect(render({})).not.toContain('Create vote');
});

it('puts open ballots before ended votes in the compact dashboard preview', () => {
  const ended = [1, 2, 3].map(id => ({ id, title: 'Ended ' + id, isExpired: true, isOngoing: true }));
  const upcoming = { id: 4, title: 'Open ballot', isOngoing: true, endTimestamp: Date.now() / 1000 + 5000 };
  state.gate = { canCreateAny: true, creatorGateSettled: true };
  const render = votes => renderToStaticMarkup(<OngoingPolls OngoingPolls={votes} />);
  expect(render(ended)).toContain('Awaiting count');
  expect(render(ended)).toContain('Create vote');
  const html = render([...ended, upcoming]);
  expect(html).toContain('Votes in progress');
  expect(html).toContain('Open ballot');
  expect(html).not.toContain('Ended 3');
  expect(html).not.toContain('Create vote');
  expect(html).toContain('View all 4');
});

it('does not treat every balance-based group as using the organization’s Shares', () => {
  state.org.participationTokenAddress = 'assetA';
  state.rules.votingClasses[1].asset = 'assetB';
  state.tour = { currentStepDef: { id: 'voting-hybrid-detail' }, isActive: true };
  const html = guide();
  expect(html).toContain('qualifying balance');
  expect(html).not.toContain('Shares');
  expect(html).not.toContain('Suppose five people');
});

it('avoids telling a visitor or a pending account that they are eligible', () => {
  const lanes = { needsVote: [{ title: 'Member question', id: 'vote' }] };
  const render = (props) => renderToStaticMarkup(<VotingBoard lanes={lanes} {...props} />);
  expect(render({ isConnected: false })).toContain('Open votes');
  expect(render({ isMember: false })).not.toContain('Review and vote');
  state.user.isAccountReady = false;
  expect(render()).not.toContain('Review and vote');
  state.user.isAccountReady = true;
  expect(render()).toContain('Your vote is public');
});

it('keeps recent outcomes and archive navigation reachable with a long list of expired votes', () => {
  const lanes = {
    awaitingCount: Array.from({ length: 22 }, (_, i) => ({ id: i, title: 'Expired ' + i, typeBadge: BINDING_BADGE })),
    recentOutcomes: [{ id: 'recent', title: 'Last result' }],
  };
  const html = renderToStaticMarkup(<VotingBoard lanes={lanes} orgName="School" />);
  expect(html.indexOf('View history')).toBeLessThan(html.indexOf('Expired 0'));
  expect(html.match(/Expired /g)).toHaveLength(3);
  expect(html).toContain('Show all 22');
  expect(html).toContain('Last result');
  expect(html).toContain('Anyone can count');
  state.query = { kind: 'polls' };
  const filtered = renderToStaticMarkup(<VotingBoard lanes={lanes} orgName="School" />);
  expect(filtered).toContain('Show all types');
  expect(filtered).not.toContain('Recent outcomes');
});
