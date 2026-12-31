import { describe, expect, it } from 'vitest';
import { NETWORKS } from '@/config/networks';
import {
  ACTION_TYPES, STEPS, UI_MODES, deployerReducer, initialState,
} from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';

const change = (state, type, payload) => deployerReducer(state, { type, payload });
const next = state => change(state, ACTION_TYPES.NEXT_STEP);
const back = state => change(state, ACTION_TYPES.PREV_STEP);
const goTo = (state, step) => change(state, ACTION_TYPES.SET_STEP, step);

function details() {
  const selected = change(initialState, ACTION_TYPES.SELECT_TEMPLATE, 'student-org');
  const applied = change(selected, ACTION_TYPES.APPLY_TEMPLATE, getTemplateDefaults('student-org'));
  return change(next(applied), ACTION_TYPES.UPDATE_ORGANIZATION, { name: 'Campus Radio' });
}

describe('organization setup navigation', () => {
  const reviewDraft = () => next(next(next(next(details()))));

  it.each([UI_MODES.SIMPLE, UI_MODES.ADVANCED])('keeps the same route forward and back in %s', mode => {
    let state = change(details(), ACTION_TYPES.SET_UI_MODE, mode);
    const route = [STEPS.TEMPLATE, STEPS.IDENTITY, STEPS.TEAM, STEPS.GOVERNANCE, STEPS.SETTINGS, STEPS.LAUNCH];
    for (const step of route.slice(2)) {
      state = next(state);
      expect(state.currentStep).toBe(step);
    }
    for (const step of route.slice(0, -1).reverse()) {
      state = back(state);
      expect(state.currentStep).toBe(step);
      expect(state.organization.name).toBe('Campus Radio');
    }
  });

  it('preserves the next step when changing the detail level', () => {
    const voting = next(next(details()));
    const advanced = change(voting, ACTION_TYPES.SET_UI_MODE, UI_MODES.ADVANCED);
    const tools = next(advanced);
    expect(tools.currentStep).toBe(STEPS.SETTINGS);
    expect(back(change(tools, ACTION_TYPES.SET_UI_MODE, UI_MODES.SIMPLE)).currentStep).toBe(STEPS.GOVERNANCE);
  });

  it('returns to review after editing multiple sections without walking through other steps', () => {
    const review = reviewDraft();
    const roles = goTo(review, STEPS.TEAM);
    expect(roles.returnToReview).toBe(true);
    const voting = goTo(roles, STEPS.GOVERNANCE);
    const updated = change(voting, ACTION_TYPES.UPDATE_VOTING, { hybridQuorum: 35 });
    const returned = next(updated);
    expect(returned.currentStep).toBe(STEPS.LAUNCH);
    expect(returned.returnToReview).toBe(false);
    expect(returned.voting.hybridQuorum).toBe(35);
    expect(back(returned).currentStep).toBe(STEPS.SETTINGS);
  });

  it('returns to Tools with Back after editing Details from review', () => {
    const roles = goTo(details(), STEPS.TEAM);
    const tools = next(next(roles));
    expect(tools.currentStep).toBe(STEPS.SETTINGS);
    const editing = goTo(next(tools), STEPS.IDENTITY);
    const returned = next(change(editing, ACTION_TYPES.UPDATE_ORGANIZATION, { name: 'Prairie Radio' }));
    expect(returned.currentStep).toBe(STEPS.LAUNCH);
    expect(returned.organization.name).toBe('Prairie Radio');
    expect(back(returned).currentStep).toBe(STEPS.SETTINGS);
  });

  it('leaves edit mode when returning to the template picker', () => {
    const editing = goTo(reviewDraft(), STEPS.SETTINGS);
    const picker = goTo(editing, STEPS.TEMPLATE);
    expect(picker.returnToReview).toBe(false);
    expect(next(picker).currentStep).toBe(STEPS.IDENTITY);
  });
});

describe('network-specific launch spending', () => {
  it('starts with no deposit and never carries a deposit or role budget across currencies', () => {
    const draft = details();
    expect(draft.paymaster.fundingAmountEth).toBe('0');
    const funded = change({ ...draft, selectedChainId: NETWORKS.gnosis.chainId }, ACTION_TYPES.UPDATE_PAYMASTER, {
      fundingAmountEth: '2.25', budgetCapEth: '0.15',
    });
    expect(funded.customFees).toBe(true);
    expect(change(funded, ACTION_TYPES.SET_SELECTED_CHAIN_ID, NETWORKS.gnosis.chainId)).toBe(funded);
    const switched = change(funded, ACTION_TYPES.SET_SELECTED_CHAIN_ID, NETWORKS.arbitrum.chainId);
    expect(switched.networkChosen).toBe(true);
    expect(switched.paymaster).toMatchObject({ fundingAmountEth: '0', budgetCapEth: NETWORKS.arbitrum.defaultBudgetCap });
    const restored = change(switched, ACTION_TYPES.SET_SELECTED_CHAIN_ID, NETWORKS.gnosis.chainId);
    expect(restored.paymaster).toMatchObject({ fundingAmountEth: '0', budgetCapEth: NETWORKS.gnosis.defaultBudgetCap });
  });

  it('distinguishes a passkey suggestion from a network a founder explicitly selected', () => {
    const draft = { ...details(), selectedChainId: NETWORKS.gnosis.chainId };
    const suggested = deployerReducer(draft, {
      type: ACTION_TYPES.SET_SELECTED_CHAIN_ID, payload: NETWORKS.arbitrum.chainId, suggested: true,
    });
    expect(suggested.networkChosen).toBe(false);
    expect(suggested.selectedChainId).toBe(NETWORKS.arbitrum.chainId);
    expect(change(suggested, ACTION_TYPES.SET_SELECTED_CHAIN_ID, NETWORKS.gnosis.chainId).networkChosen).toBe(true);
  });
});

it('keeps group membership on the same roles through reordering and removal', () => {
  const draft = details();
  const grouped = { ...draft, groups: [{ name: 'Officers', memberRoleIndices: [1] }] };
  const reordered = change(grouped, ACTION_TYPES.REORDER_ROLES, [...draft.roles].reverse());
  expect(reordered.groups[0].memberRoleIndices).toEqual([0]);
  expect(change(grouped, ACTION_TYPES.REMOVE_ROLE, 0).groups[0].memberRoleIndices).toEqual([0]);
  expect(change(grouped, ACTION_TYPES.REMOVE_ROLE, 1).groups[0].memberRoleIndices).toEqual([]);
});
