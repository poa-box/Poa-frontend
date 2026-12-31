import { describe, expect, it } from 'vitest';
import { initialState } from '@/features/deployer/context/deployerReducer';
import {
  mapStateToAccessV2DeploymentParams,
  validateAccessV2Representability,
} from '@/features/deployer/utils/deploymentMapperV2';
import {
  encodeOrgDeploymentCalldata, getOrgDeployerInterface, ORG_DEPLOYER_SCHEMA,
} from '@/features/deployer/utils/orgDeployerBoundary';
import { validateRewardLimits } from '@/features/deployer/utils/rewardLimits';
import { formatExactAmount } from '@/util/formatToken';

const founder = '0x1111111111111111111111111111111111111111';
const registryAddress = '0x2222222222222222222222222222222222222222';
const schema = ORG_DEPLOYER_SCHEMA.ACCESS_V2;
function draft() {
  const state = structuredClone(initialState);
  state.organization.name = 'Together';
  state.organization.description = 'Work together with care';
  state.features.educationHubEnabled = true;
  state.features.rewardLimits = { epochCap: '100', delegatedAwardCap: '50', creatorRewardCap: '20' };
  return state;
}

describe('reward limits for a new organization', () => {
  it.each([
    ['epochCap', '0'], ['epochCap', ''], ['epochCap', '1e8'], ['epochCap', ' 100'],
    ['delegatedAwardCap', 20], ['delegatedAwardCap', '0'], ['delegatedAwardCap', '-1'],
    ['creatorRewardCap', '0.0000000000000000001'], ['creatorRewardCap', '1.2.3'],
  ])('rejects %s = %j before any upload or encoding', (field, value) => {
    const state = draft();
    state.features.rewardLimits[field] = value;
    expect(validateRewardLimits(state).length).toBeGreaterThan(0);
    expect(validateAccessV2Representability(state, founder).isValid).toBe(false);
    expect(() => mapStateToAccessV2DeploymentParams(state, founder, { registryAddress })).toThrow();
  });

  it('enforces uint256 / uint128 and compares exact values at full precision', () => {
    const state = draft();
    const max = formatExactAmount((1n << 256n) - 1n);
    const maxLesson = formatExactAmount((1n << 128n) - 1n);
    const limits = state.features.rewardLimits = {
      epochCap: max, delegatedAwardCap: max, creatorRewardCap: maxLesson,
    };
    expect(validateRewardLimits(state)).toEqual([]);
    limits.creatorRewardCap = '340282366920938463463.374607431768211456';
    expect(validateRewardLimits(state)[0]).toMatch(/lesson reward limit/);
    limits.creatorRewardCap = '0';
    limits.epochCap = '9'.repeat(61);
    expect(validateRewardLimits(state)[0]).toMatch(/seven-day limit/);
    limits.epochCap = '10';
    limits.delegatedAwardCap = '10.000000000000000001';
    expect(validateRewardLimits(state)[0]).toMatch(/cannot exceed the seven-day/);
    limits.delegatedAwardCap = '10';
    limits.creatorRewardCap = '10.000000000000000001';
    expect(validateRewardLimits(state)[0]).toMatch(/cannot exceed the per-reward/);
    limits.creatorRewardCap = '10';
    expect(validateRewardLimits(state)).toEqual([]);
  });

  it('rejects a positive lesson limit when learning is off', () => {
    const state = draft();
    state.features.educationHubEnabled = false;
    expect(validateRewardLimits(state)[0]).toMatch(/enable learning/i);
    state.features.rewardLimits.creatorRewardCap = '';
    expect(validateRewardLimits(state)).toEqual([]);
    state.features.rewardLimits = null;
    expect(validateRewardLimits(state)).toEqual([]);
  });

  it.each([
    [undefined, undefined, 'Shares'], [false, 'MiXeD', 'Shares'],
    [true, 'MiXeD', 'MiXeD'], [true, '', 'Shares'],
  ])('checks starting tasks in the chosen unit (%s, %s)', (useTokenSymbol, tokenSymbol, label) => {
    const state = draft();
    Object.assign(state.organization, { useTokenSymbol, tokenSymbol });
    state.bootstrap.tasks = [{ title: 'Organize', payout: '50.000000000000000001', projectIndex: 0 }];
    state.bootstrap.projects = [{ title: 'Opening' }];
    expect(validateRewardLimits(state)[0]).toContain(`50.000000000000000001 ${label}`);
    delete state.features.rewardLimits;
    expect(validateRewardLimits(state)[0]).toContain(`Enable ${label} rewards`);
  });

  it('reserves project budgets at creation and applies weekly limits only on completion', () => {
    const state = draft();
    state.features.rewardLimits.epochCap = '60';
    state.bootstrap = {
      projects: [{ title: 'Opening', cap: '99.999999999999999999' }],
      tasks: ['Plan', 'Invite'].map(title => ({ title, projectIndex: 0, payout: '50' })),
    };
    expect(validateRewardLimits(state)[0]).toMatch(/Opening.*100 Shares.*project cap/);
    state.bootstrap.projects[0].cap = '100';
    expect(validateRewardLimits(state)).toEqual([]);
    const params = mapStateToAccessV2DeploymentParams(state, founder, { registryAddress });
    const encode = rewardLimits => encodeOrgDeploymentCalldata({ schema, params, rewardLimits });
    const method = 'deployFullOrgWithIssuanceLimits';
    const [sent, , policy] = getOrgDeployerInterface(schema).decodeFunctionData(method, encode(state.features.rewardLimits));
    expect(sent.bootstrap.tasks[0].payout.eq(policy.delegatedAwardCap)).toBe(true);
    expect(() => encode({ ...state.features.rewardLimits, delegatedAwardCap: '49' })).toThrow(/starting task/);
  });
});
