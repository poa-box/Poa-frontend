import { expect, it } from 'vitest';
import { initialState, STEPS } from '@/features/deployer/context/deployerReducer';
import { getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
import { stepStatus } from '@/features/deployer/validation/stepStatus';

it('flags previously visited steps when a return edit makes their settings invalid', () => {
  const draft = structuredClone({ ...initialState, ...getTemplateDefaults('student-org') });
  Object.assign(draft.organization, { name: 'Prairie Radio', description: 'We run a radio station.' });
  const valid = step => stepStatus(draft, step).isValid;
  const sections = [STEPS.IDENTITY, STEPS.TEAM, STEPS.GOVERNANCE, STEPS.SETTINGS];
  expect(sections.map(valid)).toEqual([true, true, true, true]);

  draft.organization.description = 'Short';
  draft.roles[1].name = draft.roles[0].name;
  draft.permissions.hybridProposalCreatorRoles = [];
  draft.paymaster.fundingAmountEth = '-1';
  expect(sections.map(valid)).toEqual([false, false, false, false]);

  draft.permissions.hybridProposalCreatorRoles = [0];
  draft.voting.hybridQuorum = 51;
  expect(valid(STEPS.GOVERNANCE)).toBe(false);
  draft.voting.hybridQuorum = 50;
  expect(valid(STEPS.GOVERNANCE)).toBe(true);
  draft.features.rewardLimits = { epochCap: '100', delegatedAwardCap: '101' };
  draft.paymaster.fundingAmountEth = '0';
  expect(valid(STEPS.SETTINGS)).toBe(false);
});
