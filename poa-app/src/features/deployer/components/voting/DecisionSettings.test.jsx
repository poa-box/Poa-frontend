import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { initialState, createDefaultVotingClass, UI_MODES } from '@/features/deployer/context/deployerReducer';
import { sliderToVotingConfig } from '@/features/deployer/utils/philosophyMapper';
import { toCoreDeployConfig } from '@/lib/deployment/coreDeployment';
import GovernanceStep from '@/features/deployer/steps/GovernanceStep';
import SettingsStep from '@/features/deployer/steps/SettingsStep';
import { sponsorshipIssue } from '@/features/deployer/validation/sponsorship';
import { VotingClassForm } from './VotingClassForm';
import { classConfig, redistribute, sampleVote, weightBounds } from './votingWeights';

const fixture = vi.hoisted(() => ({ state: null, actions: {} }));
vi.mock('@/features/deployer/context/DeployerContext', async () => ({
  ...await import('@/features/deployer/context/deployerReducer'),
  useDeployer: () => fixture,
}));
vi.mock('@/features/deployer/components/common', () => ({
  NavigationButtons: ({ nextDisabled }) => <button disabled={nextDisabled}>Continue</button>,
}));

beforeEach(() => {
  fixture.state = structuredClone(initialState);
  fixture.state.voting = { ...sliderToVotingConfig(70), hybridQuorum: 60 };
});

it('counts support and distinct voters separately, including exact boundaries and strict ties', () => {
  const { classes } = fixture.state.voting;
  const boundary = sliderToVotingConfig(90).classes;
  boundary[1].minBalance = '26';
  expect(sampleVote(boundary, 60, 3)).toMatchObject({ outcome: 'No wins', yes: 40, no: 60 });
  expect(sampleVote(boundary, 61, 3).outcome).toBe('Below the support threshold');
  expect(sampleVote(classes, 50, 4).outcome).toBe('Too few voters');
  expect(sampleVote(sliderToVotingConfig(50).classes, 40, 0).outcome).toBe('Tie');
  classes[1].quadratic = true;
  expect(sampleVote(classes, 60, 0).yes).toBe(38.3333);
  classes[1].minBalance = '100.000000000000000001';
  expect(sampleVote(classes, 50, 0).yes).toBe(23.3333);
});

it('reserves positive weights and preserves locks on add, change and remove', () => {
  const classes = [80, 15, 5].map(n => createDefaultVotingClass(n));
  classes[0].locked = true;
  expect(weightBounds(classes, 3)).toEqual([1, 18]);
  const next = redistribute([...classes, createDefaultVotingClass(18)], 3);
  expect(next.map(row => row.slicePct)).toEqual([80, 1, 1, 18]);
  expect(classes[1].slicePct).toBe(15);
  expect(redistribute(next.slice(0, 3)).map(row => row.slicePct)).toEqual([80, 10, 10]);
});

it('keeps exact advanced rules through the deployment adapter', () => {
  const classes = sliderToVotingConfig(64).classes;
  classes[1].quadratic = true;
  classes[1].minBalance = '1.123456789012345678';
  Object.assign(fixture.state.voting, classConfig(classes));
  const config = toCoreDeployConfig(fixture.state, 'founder');
  expect(config.hybridVoting.classes[1]).toMatchObject({ slicePct: 36, quadratic: true, minBalance: classes[1].minBalance });
  expect(config.hybridVoting.thresholdPct).toBe(60);
  expect(renderToStaticMarkup(<GovernanceStep />)).toContain('Your custom rules');
});

it.each([[undefined, 'pOa', 'Shares'], [false, 'pOa', 'Shares'], [true, 'pOa', 'pOa'], [true, ' ', 'Shares'], [true, undefined, 'Shares']])(
  'uses the reward preference %s and %s in examples, settings and the advanced form', (flag, symbol, label) => {
    Object.assign(fixture.state.organization, { useTokenSymbol: flag, tokenSymbol: symbol });
    const html = renderToStaticMarkup(<GovernanceStep />);
    expect(html).toContain('100 ' + label);
    expect(html).toContain('After members earn ' + label);
    expect(html).toContain('>' + label + '</th>');
    expect(html).toContain('Can vote on proposals');
    expect(html).toContain('Can vote in polls');
    expect(html).not.toContain('<button disabled');
    const form = renderToStaticMarkup(<VotingClassForm votingClass={fixture.state.voting.classes[1]} />);
    expect(form).toContain('Minimum balance (' + label + ')');
    fixture.state.bootstrap.projects = [{ id: 'p', title: 'Project' }];
    fixture.state.bootstrap.tasks = [{ id: 't', title: 'Task', payout: '1' }];
    const settings = renderToStaticMarkup(<SettingsStep />);
    expect(settings).toContain('Reward (' + label + ')');
    expect(settings).toContain('Organization network');
    expect(settings).toContain('The default is 0');
  });

it('exposes class controls and flags unreachable launch support', () => {
  fixture.state.ui.mode = UI_MODES.ADVANCED;
  fixture.state.voting.hybridQuorum = 71;
  const html = renderToStaticMarkup(<GovernanceStep />);
  expect(html).toContain('Add class');
  expect(html).toContain('only 70% support is possible');
  expect(html).toContain('<button disabled');
});

it('keeps zero deposits separate from budget periods and checks fee precision', () => {
  const state = fixture.state;
  expect(sponsorshipIssue(state)).toBe('');
  state.paymaster.maxFeePerGas = '0.0000000001';
  expect(sponsorshipIssue(state)).toContain('9 decimal places');
  state.paymaster.maxFeePerGas = '0.000000001';
  state.paymaster.budgetEpochValue = '0';
  expect(sponsorshipIssue(state)).toContain('period');
  state.paymaster.budgetCapEth = '';
  expect(sponsorshipIssue(state)).toBe('');
});
