import { beforeEach, describe, it, expect, vi } from 'vitest';
import { deployerReducer, initialState, ACTION_TYPES } from '@/features/deployer/context/deployerReducer';
import { TEMPLATE_IDS, getTemplateDefaults } from '@/features/deployer/templates/templateDefinitions';
import { TaskPermission } from '@/util/permissions';
import { applyVariationSettings, findBestVariation, getRichTemplateById } from '@/features/deployer/templates';
import { sliderToVotingConfig } from '@/features/deployer/utils/philosophyMapper';
import { validateDeploymentConfig, createDeploymentConfig } from '@/features/deployer/utils/deploymentMapper';
import { validateDeployerState } from '@/features/deployer/validation/schemas';
import { validateOrgDeployConfig } from '@poa-box/core/tx/org';
import { toCoreDeployConfig } from '@/lib/deployment/coreDeployment';

const founder = '0x1111111111111111111111111111111111111111';
const registry = '0x2222222222222222222222222222222222222222';
const identity = state => ({ ...state, organization: { ...state.organization,
  name: 'Together', description: 'Work together with care and shared ownership', username: 'founder' } });
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); })); });

describe('maintained native presets use the actual wizard defaults', () => {
  it.each(Object.values(TEMPLATE_IDS))('%s validates and assembles without role repairs', id => {
    const defaults = getTemplateDefaults(id);
    const state = identity(deployerReducer(structuredClone(initialState), { type: ACTION_TYPES.APPLY_TEMPLATE, payload: defaults }));
    expect(validateDeployerState(state).isValid).toBe(true);
    expect(validateDeploymentConfig(state)).toEqual({ isValid: true, errors: [] });
    const config = toCoreDeployConfig(state, founder);
    expect(() => validateOrgDeployConfig(config)).not.toThrow();
    const { params } = createDeploymentConfig(state, founder, { registryAddress: registry });
    params.roles.forEach((role, index) => {
      expect(role.vouching.quorum).toBe(defaults.roles[index].vouching.quorum);
      expect(role.vouching.voucherRoleIndex.toString()).toBe(String(defaults.roles[index].vouching.voucherRoleIndex));
      if (role.vouching.enabled) {
        expect(role.vouching.quorum).toBe(1);
        expect(defaults.roles[Number(role.vouching.voucherRoleIndex)].distribution.mintToDeployer).toBe(true);
      }
      expect(role).not.toHaveProperty('hierarchy');
      expect(role).not.toHaveProperty('defaults');
      expect(role).not.toHaveProperty('hatConfig');
    });
    expect(params.ddInitialTargets).toEqual([]);
    if (id === TEMPLATE_IDS.CUSTOM) {
      expect(params.roleAssignments.quickJoinRolesBitmap.toString()).toBe('1');
      expect(params.roles.map(role => role.open)).toEqual([true, false]);
    } else {
      expect(params.roleAssignments.quickJoinRolesBitmap.toString()).toBe('0');
      expect(params.roles.every(role => role.vouching.enabled && !role.open)).toBe(true);
    }
    const masks = params.taskManagerPerms;
    const grants = new Map(masks.roleIndices.map((index, i) => [Number(index), masks.masks[i]]));
    defaults.roles.forEach((role, i) => {
      const create = defaults.permissions.taskCreatorRoles.includes(i) ? TaskPermission.CREATE : 0;
      const claim = id === TEMPLATE_IDS.CUSTOM ? 0 : TaskPermission.CLAIM;
      const review = claim && (i === 1 || id === TEMPLATE_IDS.CREATIVE_COLLECTIVE) ? TaskPermission.REVIEW : 0;
      expect(grants.get(i), role.name).toBe(create | claim | review);
    });
    const rich = getRichTemplateById(id);
    expect(rich.defaults.roles.map(role => [role.name, role.open, role.maxMembers, role.vouching.quorum]))
      .toEqual(defaults.roles.map(role => [role.name, role.open, role.maxMembers, role.vouching.quorum]));
    const combinations = rich.discoveryQuestions.reduce((answers, question) =>
      answers.flatMap(previous => question.options.map(option => ({ ...previous, [question.id]: option.value }))), [{}]);
    if (rich.variations) {
      const reached = new Set(combinations.map(answers => findBestVariation(rich, answers).variationKey));
      expect(reached).toEqual(new Set(Object.keys(rich.variations)));
    }
    for (const [key, variation] of Object.entries(rich.variations || {})) {
      const next = deployerReducer(state, { type: ACTION_TYPES.APPLY_VARIATION, payload: { variation, template: rich } });
      const preview = applyVariationSettings(rich, key);
      expect(toCoreDeployConfig(identity(preview), founder)).toEqual(toCoreDeployConfig(next, founder));
      expect(preview.voting.democracyWeight).toBeGreaterThanOrEqual(preview.voting.hybridQuorum);
      expect(preview.voting.participationWeight).toBe(variation.settings.participationWeight);
      expect(validateDeploymentConfig(next).errors, `${id} variation`).toEqual([]);
      expect(() => createDeploymentConfig(next, founder, { registryAddress: registry })).not.toThrow();
      // Continuing past Simple governance must not replace the accepted
      // thresholds with the slider's generic defaults.
      const continued = deployerReducer(next, { type: ACTION_TYPES.APPLY_PHILOSOPHY,
        payload: { voting: sliderToVotingConfig(next.philosophy.slider), permissions: next.permissions } });
      const launch = toCoreDeployConfig(continued, founder);
      expect(launch.hybridVoting.thresholdPct).toBe(variation.settings.quorum);
      expect(launch.directDemocracy.thresholdPct).toBe(variation.settings.quorum);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
