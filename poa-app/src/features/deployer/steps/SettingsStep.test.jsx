import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { initialState, UI_MODES } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
import { NETWORKS } from '@/config/networks';
import SettingsStep from '@/features/deployer/steps/SettingsStep';

const draft = vi.hoisted(() => ({ state: null, actions: {} }));
vi.mock('@/features/deployer/context/DeployerContext', async () => ({
  ...await import('@/features/deployer/context/deployerReducer'),
  useDeployer: () => draft,
}));
vi.mock('@/features/deployer/components/common', () => ({ NavigationButtons: () => null }));
vi.mock('@/features/deployer/components/common/AddressListInput', () => ({ AddressListInput: () => null }));

beforeEach(() => {
  draft.state = structuredClone({ ...initialState, ...getTemplateDefaults('student-org') });
  draft.state.selectedChainId = NETWORKS.gnosis.chainId;
});

const render = () => renderToStaticMarkup(<SettingsStep />);
const visible = () => render().replace(/<details[^>]*>[\s\S]*?<\/details>/g, '').replace(/<[^>]*>/g, '');

it('shows active tools, sponsorship rules, operator and budget period before opening any editor', () => {
  const { paymaster, features } = draft.state;
  paymaster.operatorRoleIndex = 1;
  paymaster.maxCallGas = '1091223';
  features.zkEmailInvitesEnabled = true;
  const summary = visible();
  expect(summary).toContain('rename roles and groups without a vote');
  expect(summary).toContain('Email joining budget' + paymaster.budgetCapEth + ' xDAI every week');
  expect(summary).toContain('Fee managerExecutive');
  expect(summary).toContain('Awaiting funding');
  paymaster.fundingAmountEth = '1';
  expect(visible()).not.toContain('Awaiting funding');
  expect(visible()).toContain('You’ll add 1 xDAI at launch');
  expect(summary).toContain('Standard actions like joining');
  expect(summary).toContain('Action units1091223');
  expect(summary).toContain('No starting work');
  expect(render()).not.toContain('Advanced fee limits');
  draft.state.ui.mode = UI_MODES.ADVANCED;
  expect(render()).toContain('Advanced fee limits');
});

it('shows how profile access and a network switch affect the setup', () => {
  draft.state.metadataAdminRoleIndex = null;
  expect(visible()).toContain('role and group names takes a vote');
  expect(visible()).toContain('Switching resets the deposit and role spending cap');
  expect(render()).toContain('aria-label="Sponsor network fees"');
});

it('keeps the treasury switch positive and points out missing coverage for email invitations', () => {
  draft.state.features.zkEmailInvitesEnabled = true;
  draft.state.paymaster.enabled = false;
  expect(visible()).toContain('For email invites, turn on sponsorship');
  expect(visible()).toContain('Members cover their own network fees.');
  expect(render()).toMatch(/aria-label="Treasury link"[^>]+checked/);
  draft.state.features.hideTreasury = true;
  expect(render()).not.toMatch(/aria-label="Treasury link"[^>]+checked/);
  expect(visible()).toContain('Hidden from navigation');
});

it.each([[undefined, 'AbC', 'Shares'], [false, 'AbC', 'Shares'], [true, 'AbC', 'AbC'], [true, ' ', 'Shares']])(
  'summarizes projects and paid tasks using the configured label (%s, %s)', (useTokenSymbol, tokenSymbol, label) => {
    Object.assign(draft.state.organization, { useTokenSymbol, tokenSymbol });
    expect(visible()).toContain('Starting tasks need ' + label + ' rewards');
    expect(render()).toContain('aria-label="Enable ' + label + ' rewards at launch"');
    draft.state.features.rewardLimits = { epochCap: '100', delegatedAwardCap: '50' };
    expect(visible()).toContain('Members can earn ' + label + ' from day one');
    draft.state.bootstrap = {
      projects: [{ title: 'Broadcast', cap: '50' }],
      tasks: [{ projectIndex: 0, title: 'Choose a station name', payout: '3', requiresApplication: true }],
    };
    expect(visible()).toContain('Broadcast · 50 ' + label + ' cap');
    expect(visible()).toContain('Choose a station name · 3 ' + label + ' · Application required');
  },
);
