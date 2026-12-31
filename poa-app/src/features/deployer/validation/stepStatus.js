import { STEPS, VOTING_STRATEGY } from '@/features/deployer/context/deployerReducer';
import { validateOrganizationStep, validateRolesStep, validateVotingStep } from '@/features/deployer/validation/schemas';
import { sponsorshipIssue } from '@/features/deployer/validation/sponsorship';
import { validateRewardLimits } from '@/features/deployer/utils/rewardLimits';
import { validateStartingWork } from '@/features/deployer/utils/startingWork';

// Use the same checks on the progress rail and on the corresponding Continue button.
export function votingStatus({ voting, roles, permissions }) {
  const equal = voting.classes.filter(row => row.strategy === VOTING_STRATEGY.DIRECT)
    .reduce((sum, row) => sum + row.slicePct, 0);
  const { errors, isValid } = validateVotingStep(voting);
  const invalidClasses = voting.classes.some(row => row.slicePct <= 0)
    || Object.keys(errors).some(key => key.startsWith('classes'));
  const missingRoles = !roles.some(role => role.canVote)
    || !roles.some((_, i) => permissions.hybridProposalCreatorRoles.includes(i));
  const unreachable = !errors.hybridQuorum && equal < voting.hybridQuorum;
  return {
    equal, errors, invalidClasses, missingRoles, unreachable,
    isValid: isValid && !invalidClasses && !missingRoles && !unreachable,
  };
}

export function toolsIssue(state) {
  return sponsorshipIssue(state) || validateRewardLimits(state)[0] || validateStartingWork(state)[0];
}

export function stepStatus(state, step) {
  switch (step) {
    case STEPS.TEMPLATE:
      return { isValid: !!state.ui.selectedTemplate };
    case STEPS.IDENTITY:
      return validateOrganizationStep(state.organization);
    case STEPS.TEAM:
      return validateRolesStep(state.roles);
    case STEPS.GOVERNANCE:
      return votingStatus(state);
    case STEPS.SETTINGS:
      return { isValid: !toolsIssue(state) };
    default:
      return { isValid: true };
  }
}
