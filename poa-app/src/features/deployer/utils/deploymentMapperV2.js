import { legacyDraftIssues, LEGACY_DRAFT_MESSAGE } from '@/lib/deployment/nativeDraft';

import { mapCoreDeploymentParams, toCoreDeployConfig } from '@/lib/deployment/coreDeployment';
import { validateOrgDeployConfig } from '@poa-box/core/tx/org';
import { validateParticipationTokenText } from '@poa-box/core/deployment/policy';
import { OrgDeployerBoundaryError } from './orgDeployerBoundary';
import { roleNameError, validatePaymasterConfig } from '@/features/deployer/validation/schemas';
import { launchElectorateErrors } from '@/features/deployer/utils/launchElectorate';
import { validateRewardLimits } from '@/features/deployer/utils/rewardLimits';
import { validateStartingWork } from '@/features/deployer/utils/startingWork';

/**
 * Report legacy wizard concepts that the authority-native deployer cannot preserve.
 * Nothing here invents groups or manager powers from a Hats parent relationship.
 */
export function validateAccessV2Representability(state, deployerAddress, options) {
  const errors = [];
  const roles = state?.roles || [];
  const retired = legacyDraftIssues(state || {});
  if (retired.length) errors.push(`${LEGACY_DRAFT_MESSAGE} ${retired.join('; ')}`);
  errors.push(...validateStartingWork(state));

  if (errors.length === 0) {
    try {
      const config = toCoreDeployConfig(state, deployerAddress);
      validateOrgDeployConfig(config);
      validateParticipationTokenText({
        ...config.token, name: config.token.name || `${config.orgName} Token`, policy: 'setter-compatible',
      });
      errors.push(...launchElectorateErrors(config, state, deployerAddress, options));
    } catch (error) {
      // Presentation adapters keep useful wizard wording while core decides validity.
      const message = error.message.replace('roles must contain 1–16 authority roles', 'Access v2 supports at most 16 roles and requires at least one role.')
        .replace(/QuickJoin role (\d+) must be open/, 'Quick Join role $1 is not open')
        .replace('duplicate group member role', 'A group lists the same role more than once.');
      errors.push(message);
    }
  }

  // Product requirements remain in the wizard: readable identity, distinct role
  // names, and the existing budget-duration UI.
  if (!state?.organization?.description) errors.push('Organization description is required');
  errors.push(...validateRewardLimits(state));
  const nameErrors = roles.map((role, i) => roleNameError(role.name, roles, i));
  errors.push(...new Set(nameErrors.filter(Boolean)));
  if (state?.paymaster?.enabled) {
    const budgetPolicy = validatePaymasterConfig(state.paymaster, roles.length);
    if (!budgetPolicy.isValid) errors.push(...Object.values(budgetPolicy.errors).flat());
  }

  return { isValid: errors.length === 0, errors };
}

/**
 * Adapt the current wizard state to Kyoto's exact authority-native DeploymentParams.
 * The host projects its form choices; core validates and assembles every field.
 * No legacy deployment serializer participates in the active authority path.
 */
export function mapStateToAccessV2DeploymentParams(state, deployerAddress, options = {}) {
  const compatibility = validateAccessV2Representability(state, deployerAddress, { membersResolved: true });
  if (!compatibility.isValid) {
    throw new OrgDeployerBoundaryError(
      `This configuration cannot be deployed with Access v2 without changing its meaning:\n• ${compatibility.errors.join('\n• ')}`
    );
  }

  try {
    return mapCoreDeploymentParams(state, deployerAddress, options);
  } catch (error) {
    throw new OrgDeployerBoundaryError(error.message);
  }
}

const deploymentMapperV2 = {
  validateAccessV2Representability,
  mapStateToAccessV2DeploymentParams,
};

export default deploymentMapperV2;
