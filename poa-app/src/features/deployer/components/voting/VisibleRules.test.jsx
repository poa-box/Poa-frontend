import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { initialState, UI_MODES } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
import GovernanceStep from '@/features/deployer/steps/GovernanceStep';
import { createParityHost } from '@/test/parityHost';
import { classConfig } from './votingWeights';

const fixture = vi.hoisted(() => ({ state: null, actions: {} }));
vi.mock('@/features/deployer/context/DeployerContext', async () => ({
  ...await import('@/features/deployer/context/deployerReducer'),
  useDeployer: () => fixture,
}));
vi.mock('@/features/deployer/components/common', () => ({
  NavigationButtons: ({ nextDisabled }) => <button disabled={nextDisabled}>Continue</button>,
}));

const render = () => renderToStaticMarkup(<GovernanceStep />);
beforeEach(() => {
  fixture.state = { ...structuredClone(initialState), ...getTemplateDefaults('student-org') };
});

it('shows the launch constraint, the two parts of one ballot, and both sets of voter rules', () => {
  fixture.state.ui.selectedTemplate = 'student-org';
  const html = render();
  expect(html).toContain('Everyone voting must agree');
  expect(html).toContain('Buy a new studio mic?');
  expect(html).toContain('After members earn Shares');
  expect(html).toContain('>Shares</th>');
  expect(html).toMatch(/Alex.*100 Shares.*16.67%.*33.33%.*50%.*Yes/);
  expect(html).toContain('Tie. Neither side wins.');
  expect(html).not.toContain('Rounded total');
  expect(html).toContain('Can create proposals');
  expect(html).toContain('Can create polls');
  expect(html).toContain('50% of votes cast');
  expect(html).toContain('50% of voting power');
  expect(html).toContain('Equal voice weight');
  expect(html).not.toContain('Add class');
});

it('shows all custom limits, weights and methods even after leaving Advanced', () => {
  const { state } = fixture;
  const [equal, contribution] = state.voting.classes;
  Object.assign(state.organization, { useTokenSymbol: true, tokenSymbol: 'rAdIo' });
  Object.assign(state.voting, classConfig([
    { ...equal, slicePct: 60, locked: true },
    { ...contribution, slicePct: 30, quadratic: true, minBalance: '1.000000000000000001' },
    { ...contribution, id: 'another', slicePct: 10, minBalance: '35' },
  ]));
  const before = structuredClone(state.voting.classes);
  for (const mode of [UI_MODES.ADVANCED, UI_MODES.SIMPLE]) {
    state.ui.mode = mode;
    const html = render();
    expect(html).toContain('Minimum 1.000000000000000001 rAdIo');
    expect(html).toContain('Minimum 35 rAdIo');
    expect(html).toContain('Full balance');
    expect(html).toContain('Square root');
    expect(html).toContain('60% · Locked');
    expect(html).toContain('30%');
    expect(html).toContain('10%');
    expect(html).toContain('40%');
    expect(html).not.toContain('Equal voice weight');
    expect(html.includes('Add class')).toBe(mode === UI_MODES.ADVANCED);
    expect(state.voting.classes).toEqual(before);
  }
});

it('keeps proposal examples visible while an invalid poll field is being corrected', () => {
  fixture.state.voting.ddQuorum = '';
  const html = render();
  expect(html).toContain('Enter a whole percentage from 1 to 100');
  expect(html).toContain('aria-invalid="true" aria-describedby="ddQuorum-help"');
  expect(html).toContain('Example vote');
  expect(html).toContain('<button disabled');
});

it('avoids suggesting that balances affect a one-person-one-vote template', () => {
  Object.assign(fixture.state, getTemplateDefaults('worker-coop'));
  const html = render();
  expect(html).toContain('Every eligible voter has the same say');
  expect(html).not.toContain('After members earn');
  expect(html).not.toContain('>Shares</th>');
  expect(html).not.toContain('Everyone voting must agree');
});
it('repairs a 49% split explicitly without offering to overwrite custom weights', () => {
  const host = createParityHost();
  const { voting } = fixture.state;
  voting.classes[0].slicePct = 49;
  voting.classes[1].slicePct = 51;
  fixture.actions = { setPhilosophySlider: vi.fn(), updateVoting: vi.fn() };
  try {
    host.render(<GovernanceStep />);
    expect(host.container.textContent).toContain('only 49% support is possible');
    expect(host.container.textContent).toContain('No ≈49.67%');
    expect(host.container.textContent).toContain('Yes wins');
    expect(fixture.actions.updateVoting).not.toHaveBeenCalled();
    host.click(host.button('Set equal voice to 50%'));
    expect(host.props(document.activeElement)['aria-label']).toBe('Equal voice weight');
    expect(fixture.actions.setPhilosophySlider).toHaveBeenCalledWith(50);
    expect(fixture.actions.updateVoting.mock.calls[0][0].classes.map(row => row.slicePct)).toEqual([50, 50]);
    voting.classes[1].locked = true;
    host.render(<GovernanceStep />);
    expect(host.button('Set equal voice to 50%')).toBeUndefined();
    expect(host.container.textContent).toContain('lower the support required');
  } finally {
    host.unmount();
    vi.unstubAllGlobals();
  }
});
