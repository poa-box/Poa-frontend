import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { NETWORKS } from '@/config/networks';
import { initialState, deployerReducer, ACTION_TYPES } from '@/features/deployer/context/deployerReducer';
import { BootstrapSection } from '@/features/deployer/components/bootstrap/BootstrapSection';
import { mapStateToAccessV2DeploymentParams, validateAccessV2Representability } from '@/features/deployer/utils/deploymentMapperV2';
import { projectCurrencies, startingCurrencies, validateStartingWork } from '@/features/deployer/utils/startingWork';
import { toCoreBootstrap } from '@/lib/deployment/coreDeployment';

const fixture = vi.hoisted(() => ({ state: null }));
vi.mock('@/features/deployer/context/DeployerContext', () => ({
  useDeployer: () => ({ state: fixture.state, actions: {} }),
}));
vi.mock('@/features/deployer/components/common/AddressListInput', () => ({ AddressListInput: () => null }));

const { gnosis, arbitrum } = NETWORKS;
const founder = '0x1111111111111111111111111111111111111111';
const registryAddress = '0x2222222222222222222222222222222222222222';
const encode = state => mapStateToAccessV2DeploymentParams(state, founder, { registryAddress });

function draft(network = gnosis, token = network.bountyTokens.USDC) {
  const state = structuredClone(initialState);
  state.selectedChainId = network.chainId;
  state.organization.name = 'Together';
  state.organization.description = 'Build a shared community';
  state.features.rewardLimits = { epochCap: '100', delegatedAwardCap: '50' };
  state.bootstrap = {
    projects: [{ title: 'Start here', bounties: [{ token, cap: '12.345678' }] }],
    tasks: [{ projectIndex: 0, title: 'Write welcome', payout: '10', bountyToken: token, bountyPayout: '1.000001' }],
  };
  return state;
}

describe('starting work on the chosen network', () => {
  it.each([gnosis, arbitrum])('preserves exact $name USDC units and supported address case', network => {
    const state = draft(network, network.bountyTokens.USDC.toLowerCase());
    expect(validateStartingWork(state)).toEqual([]);
    const { projects, tasks } = encode(state).bootstrap;
    expect(projects[0].bountyCaps[0].toString()).toBe('12345678');
    expect(tasks[0].bountyPayout.toString()).toBe('1000001');
    expect(tasks[0].bountyToken.toLowerCase()).toBe(network.bountyTokens.USDC.toLowerCase());
  });

  it('keeps exact 18-decimal currencies without treating foreign or unknown addresses as 18-decimal', () => {
    const state = draft(gnosis, gnosis.bountyTokens.BREAD);
    state.bootstrap.tasks[0].bountyPayout = '1.000000000000000001';
    expect(encode(state).bootstrap.tasks[0].bountyPayout.toString()).toBe('1000000000000000001');
    for (const address of [founder, arbitrum.bountyTokens.USDC]) {
      state.bootstrap.tasks[0].bountyToken = address;
      expect(validateStartingWork(state)[0]).toMatch(/Gnosis.*task 1/);
      expect(() => toCoreBootstrap(state.bootstrap, gnosis.chainId)).toThrow(/selected network/);
    }
  });

  it('blocks stale choices across a network switch without deleting the draft or substituting a same-name currency', () => {
    const state = draft();
    const switched = deployerReducer(state, { type: ACTION_TYPES.SET_SELECTED_CHAIN_ID, payload: arbitrum.chainId });
    expect(validateAccessV2Representability(switched, founder).errors[0]).toMatch(/Arbitrum.*project 1/);
    expect(() => encode(switched)).toThrow(/Arbitrum.*task 1/);
    fixture.state = switched;
    const html = renderToStaticMarkup(<BootstrapSection />);
    expect(html).toContain('Choose a new currency');
    expect(html).toContain(arbitrum.bountyTokens.USDC);
    expect(html).not.toContain(gnosis.bountyTokens.USDC);
    expect(html).not.toContain('Bounty currency address');
    const restored = deployerReducer(switched, { type: ACTION_TYPES.SET_SELECTED_CHAIN_ID, payload: gnosis.chainId });
    expect(validateStartingWork(restored)).toEqual([]);
  });

  it('offers task bounties only in the selected project’s configured currencies with a positive cap', () => {
    const { projects } = draft().bootstrap;
    projects[0].bounties.push({ token: gnosis.bountyTokens.WXDAI, cap: '0' }, { token: '', cap: '' });
    const options = startingCurrencies(gnosis.chainId);
    expect(projectCurrencies(projects[0], options).map(currency => currency.symbol)).toEqual(['USDC']);
    expect(projectCurrencies(projects[0], startingCurrencies(arbitrum.chainId))).toEqual([]);
  });

  it('checks the total per project and currency to the smallest supported unit', () => {
    const state = draft();
    const { projects, tasks } = state.bootstrap;
    tasks.push({ ...tasks[0], title: 'Introduce team', bountyPayout: '11.345677' });
    expect(validateStartingWork(state)).toEqual([]);
    tasks[1].bountyPayout = '11.345678';
    expect(validateStartingWork(state)[0]).toMatch(/USDC cap on project 1.*task 2/);
    projects.push({ ...projects[0], title: 'Next steps' });
    tasks[1].projectIndex = 1;
    expect(validateStartingWork(state)).toEqual([]);
    projects[0].bounties[0].cap = '0';
    expect(validateStartingWork(state)[0]).toMatch(/USDC cap/);
  });

  it.each([
    [work => { work.projects[0].title = ' '; }, /project 1 a title/],
    [work => { work.tasks[0].title = 'é'.repeat(129); }, /title of task 1/],
    [work => { work.projects[0].managers = ['invalid']; }, /manager addresses/],
    [work => { work.tasks[0].projectIndex = 3; }, /project for task 1/],
    [work => { work.tasks[0].bountyToken = ''; }, /currency for task 1/],
    [work => { work.tasks[0].bountyPayout = '0'; }, /positive USDC/],
    [work => { work.tasks[0].bountyPayout = '0.0000001'; }, /6 decimal places/],
    [work => { work.projects[0].bounties = []; }, /USDC cap/],
    [work => { work.projects[0].bounties.push(work.projects[0].bounties[0]); }, /duplicate currency/],
  ])('explains an invalid starting setup in the affected project or task', (change, pattern) => {
    const state = draft();
    change(state.bootstrap);
    const { errors } = validateAccessV2Representability(state, founder);
    expect(errors[0]).toMatch(pattern);
    expect(errors.join(' ')).not.toMatch(/bootstrap|projectIndex|wei/i);
  });

  it.each([[false, 'MiXeD', 'Shares'], [true, 'MiXeD', 'MiXeD'], [true, '', 'Shares']])(
    'uses the display preference in amount guidance (%s, %s)', (useTokenSymbol, tokenSymbol, label) => {
      const state = draft();
      Object.assign(state.organization, { useTokenSymbol, tokenSymbol });
      state.bootstrap.tasks[0].payout = '0';
      expect(validateStartingWork(state)[0]).toContain(`positive ${label} reward`);
    },
  );
});
