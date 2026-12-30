import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import VotesPage from '@/features/application/pages/VotesPage';
import { POLL_BADGE } from '@/config/votingVocabularyCore';

const state = vi.hoisted(() => ({ actions: [] }));
vi.mock('@chakra-ui/react', async () => {
  const components = (await import('@/test/mockChakra')).mockChakra(state.actions);
  components.IconButton = components.Button;
  return components;
});
vi.mock('@chakra-ui/icons', () => ({ SearchIcon: () => null, ArrowBackIcon: () => null }));
vi.mock('next/router', () => ({ useRouter: () => state.router }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/components/shared/CommunityLoadingState', () => ({ default: () => null }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({}) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useOrgTheme', () => ({ useOrgTheme: () => ({ pageBackground: () => 'mint' }) }));
vi.mock('@/hooks/useVoteLanes', () => ({ useVoteLanes: () => state.feed }));
vi.mock('@/context/VotingContext', () => ({ useVotingContext: () => state.context }));
vi.mock('@/hooks/useVoteActions', () => ({ useVoteActions: () => ({}) }));
vi.mock('@/hooks/usePollNavigation', () => ({ usePollNavigation: () => ({ getContractAddressForVotingType: () => null }) }));
vi.mock('@/components/voting/PollDetail', () => ({ PollDetail: () => null }));
vi.mock('@/components/voting/ProposalCard', () => ({ ProposalCard: ({ proposal }) => proposal.title }));

const render = () => renderToStaticMarkup(<VotesPage />);
beforeEach(() => {
  state.actions.length = 0;
  state.router = { pathname: '/votes', query: { userDAO: 'Test6' }, replace: vi.fn(), push: vi.fn() };
  state.feed = { all: [] };
  state.context = { refetch: vi.fn(), loadMoreProposals: vi.fn().mockResolvedValue({ addedCompleted: 0 }) };
});

it('distinguishes pending, failed, empty and stale results', () => {
  state.feed.loading = true;
  expect(render()).toContain('Loading votes');
  expect(render()).not.toContain('No completed votes');
  state.feed = { all: [], error: true };
  expect(render()).toContain('Couldn’t load votes');
  state.actions.find(a => a.children === 'Retry').onClick();
  expect(state.context.refetch).toHaveBeenCalledOnce();
  state.feed.all = [{ id: 1, title: 'Existing vote' }];
  expect(render()).toContain('Existing vote');
  state.feed = { all: [] };
  expect(render()).toContain('No completed votes yet');
});

it('restores named controls and never treats unknown validity as a winner or a loss', () => {
  state.feed.all = [true, false, null, undefined].map((isValid, id) => ({
    id, title: 'Choice ' + id, isValid, typeBadge: POLL_BADGE, winningOption: 0, options: [{ name: 'Yes' }],
  }));
  Object.assign(state.router.query, { kind: 'polls', q: ' Choice ', result: 'valid', sort: 'oldest', poll: '42', page: '2' });
  const html = render();
  for (const label of ['Search votes', 'Sort votes', 'Vote result', 'Vote type']) {
    expect(html).toContain('aria-label="' + label + '"');
  }
  expect(html).toContain('Choice 0');
  expect(html).not.toMatch(/Choice [123]/);
  state.actions.find(a => a.children === 'Reset filters').onClick();
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/votes', query: { userDAO: 'Test6', poll: '42' } }, undefined, { shallow: true, scroll: false });
  state.router.query.result = 'invalid';
  expect(render()).toContain('Choice 1');
  expect(render()).not.toMatch(/Choice [023]/);
});

it('keeps older votes reachable even with no local matches', async () => {
  state.context.hasMoreProposals = true;
  expect(render()).toContain('Load older votes');
  state.router.query.q = 'budget';
  expect(render()).toContain('Search older votes');
  await state.actions.find(a => a.children === 'Search older votes').onClick();
  expect(state.context.loadMoreProposals).toHaveBeenCalledOnce();
});

it('restores the visible archive window and resets it with the filters', () => {
  state.feed.all = Array.from({ length: 28 }, (_, id) => ({ id, title: 'Decision ' + id }));
  state.router.query.page = '2';
  expect(render()).toContain('Showing 24 of 28');
  state.actions.find(a => typeof a.children === 'string' && a.children.startsWith('Show more')).onClick();
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/votes', query: { userDAO: 'Test6', page: '3' } }, undefined, { shallow: true, scroll: false });
  state.router.query.page = '-1';
  expect(render()).toContain('Showing 12 of 28');
  expect(state.context.loadMoreProposals).not.toHaveBeenCalled();
});

it('matches the outcome on the card when validity is stale or a winner is missing', () => {
  state.feed.all = [
    { id: 1, title: 'Applied', isValid: false, wasExecuted: true, winningOption: 0, options: [{ name: 'Yes' }] },
    { id: 2, title: 'Unverified', isValid: true, winningOption: null, options: [] },
  ];
  state.router.query.result = 'valid';
  expect(render()).toContain('Applied');
  expect(render()).not.toContain('Unverified');
  state.router.query.result = 'invalid';
  expect(render()).not.toMatch(/Applied|Unverified/);
});

it('retains the selected vote type when returning to the board and drops archive-only filters', () => {
  Object.assign(state.router.query, { kind: 'polls', result: 'valid', q: 'april', page: '2' });
  render();
  state.actions[0].onClick();
  expect(state.router.push).toHaveBeenCalledWith('/voting/?org=Test6&kind=polls');
});
