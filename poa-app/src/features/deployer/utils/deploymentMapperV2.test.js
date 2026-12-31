import { describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';

import { buildDeployCalldata, deployWithCalldata } from '../../../../scripts/newDeployment';
import { toCoreDeployConfig } from '@/lib/deployment/coreDeployment';
import { TaskPermission } from '@/util/permissions';
import { validateRolesStep } from '@/features/deployer/validation/schemas';
import { createDefaultRole, initialState } from '../context/deployerReducer';
import {
  mapStateToAccessV2DeploymentParams,
  validateAccessV2Representability,
} from './deploymentMapperV2';
import {
  ORG_DEPLOYER_SCHEMA,
  ORG_DEPLOYER_SELECTORS,
  getOrgDeployerInterface,
} from './orgDeployerBoundary';

const DEPLOYER = '0x1111111111111111111111111111111111111111';
const REGISTRY = '0x2222222222222222222222222222222222222222';
const ORG_DEPLOYER = '0x3333333333333333333333333333333333333333';
const ALICE = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const EVENT_ADDRESSES = Array.from({ length: 9 }, (_, index) =>
  ethers.utils.getAddress(`0x${(index + 10).toString(16).padStart(40, '0')}`)
);

const clone = (value) => JSON.parse(JSON.stringify(value));

function flatState() {
  const state = clone(initialState);
  state.organization.name = 'Kyoto Test';
  state.organization.description = 'Access v2 mapper fixture';
  state.roles = [
    {
      ...createDefaultRole(0, 'Member'),
      maxMembers: 500,
    },
    {
      ...createDefaultRole(1, 'Steward'),
      open: false,
      maxMembers: 12,
    },
  ];
  state.permissions = {
    ...state.permissions,
    quickJoinRoles: [0],
    taskCreatorRoles: [0],
  };
  state.taskManagerPerms = { 1: TaskPermission.REVIEW };
  state.groups = [{ name: 'Leadership', memberRoleIndices: [1] }];
  return state;
}

function productionBuildArgs(state) {
  return { config: toCoreDeployConfig(state, DEPLOYER), deployerAddress: DEPLOYER,
    orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2,
    infrastructureAddresses: { orgDeployerAddress: ORG_DEPLOYER, registryAddress: REGISTRY } };
}

describe('voting readiness at launch', () => {
  const review = state => validateAccessV2Representability(state, DEPLOYER);
  const encode = state => mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
  const split = (memberWeight, threshold) => ({
    democracyWeight: memberWeight, hybridQuorum: threshold, ddQuorum: 90,
    classes: [
      { strategy: 0, slicePct: memberWeight },
      { strategy: 1, slicePct: 100 - memberWeight },
    ],
  });

  it('catches the 30/70 split that reverted with InvalidElectorate and allows the exact approval boundary', () => {
    const state = flatState();
    state.voting = split(30, 40);
    expect(review(state).errors).toEqual([expect.stringMatching(/only 30%.*at least 40%/i)]);
    expect(() => encode(state)).toThrow(/only 30%/);
    state.voting = split(40, 40);
    expect(encode(state).hybridThresholdPct).toBe(40);
  });

  it.each([
    [undefined, 'MiXeD', 'Shares'], [false, 'MiXeD', 'Shares'],
    [true, 'MiXeD', 'MiXeD'], [true, '', 'Shares'],
  ])('explains the first vote with the configured reward label (%s, %s)', (useTokenSymbol, tokenSymbol, expected) => {
    const state = flatState();
    Object.assign(state.organization, { useTokenSymbol, tokenSymbol });
    state.voting = split(30, 40);
    expect(review(state).errors[0]).toContain(`earned ${expected} at launch`);
  });

  it('uses the effective classes from core, sums multiple direct classes and excludes an empty balance', () => {
    const state = flatState();
    state.voting = split(40, 50);
    state.voting.democracyWeight = 50;
    expect(review(state).isValid).toBe(true);
    state.voting.classes = [
      { strategy: 'DIRECT', slicePct: 12 }, { strategy: 0, slicePct: 38 },
      { strategy: 'ERC20_BAL', slicePct: 50, quadratic: true },
    ];
    expect(encode(state).hybridClasses.map(row => row.slicePct)).toEqual([12, 38, 50]);
    state.voting.classes = [{ strategy: 1, slicePct: 100 }];
    expect(review(state).errors[0]).toMatch(/only 0%.*at least 50%/);
    expect(review(state).errors[0]).not.toMatch(/lower/i);
  });

  it('rejects an external voting asset but permits the default organization reward', () => {
    const state = flatState();
    state.voting = split(60, 50);
    state.voting.classes[1].asset = ALICE;
    expect(() => encode(state)).toThrow(/custom voting asset/);
    state.voting.classes[1].asset = ethers.constants.AddressZero;
    expect(review(state).isValid).toBe(true);
  });

  it('counts voters by person across roles and ignores the separate poll minimum', () => {
    const state = flatState();
    state.voting.hybridVoterQuorum = 2;
    state.voting.ddVoterQuorum = 10;
    expect(review(state).errors).toEqual([expect.stringMatching(/1 starting member can vote/)]);
    state.roles[0].distribution.additionalWearers = [DEPLOYER, ALICE];
    state.roles[1].distribution.additionalWearers = [ethers.utils.getAddress(ALICE)];
    expect(encode(state).hybridQuorum).toBe(2);
    state.voting.hybridVoterQuorum = 3;
    expect(review(state).errors).toEqual([expect.stringMatching(/2 starting members can vote/)]);
  });

  it('requires a founding proposer and voter, who may be different people', () => {
    const state = flatState();
    state.permissions.hybridProposalCreatorRoles = [1];
    state.roles[1].canVote = false;
    state.roles[1].distribution.mintToDeployer = false;
    expect(review(state).errors).toEqual([expect.stringMatching(/create proposals/)]);
    state.roles[1].distribution.additionalWearers = [ALICE];
    expect(encode(state).hybridQuorum).toBe(0);
    state.roles[0].distribution.mintToDeployer = false;
    expect(review(state).errors).toEqual([expect.stringMatching(/vote on proposals/)]);
    state.permissions.hybridProposalCreatorRoles = [];
    expect(review(state).errors).toHaveLength(2);
  });

  it('allows picked and pending members at review then counts only the resolved addresses before launch', () => {
    const state = flatState();
    state.roles[1].distribution.mintToDeployer = false;
    state.permissions.hybridProposalCreatorRoles = [1];
    state.roles[0].distribution.additionalMembers = [{ address: ALICE }, ethers.utils.getAddress(ALICE)];
    state.roles[1].distribution.additionalWearerUsernames = ['Pat', 'pat'];
    state.voting.hybridVoterQuorum = 3;
    expect(review(state).isValid).toBe(true);
    expect(() => encode(state)).toThrow(/create proposals/);
    state.roles[0].distribution.additionalWearers = [ALICE];
    state.roles[1].distribution.additionalWearers = [DEPLOYER];
    const resolved = validateAccessV2Representability(state, DEPLOYER, { membersResolved: true });
    expect(resolved.errors).toEqual([expect.stringMatching(/2 starting members can vote/)]);
    expect(() => encode(state)).toThrow(/2 starting members can vote/);
    state.roles[1].distribution.additionalWearers = [REGISTRY];
    expect(encode(state).hybridQuorum).toBe(3);
  });
});

describe('Kyoto DeploymentParams mapper', () => {
  it.each([
    ['   ', 'Role name is required'],
    ['  stEWard ', 'Role names must be unique'],
  ])('blocks a stale role name of "%s" in the wizard, review and launch', (name, issue) => {
    const state = flatState();
    state.roles[0].name = name;
    expect(validateRolesStep(state.roles).errors['0.name']).toContain(issue);
    expect(validateAccessV2Representability(state, DEPLOYER).errors).toContain(issue);
    expect(() => mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY })).toThrow(issue);
  });

  it('maps flat roles to open/maxMembers and preserves explicit groups', () => {
    const state = flatState();
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });

    expect(params.roles[0]).toMatchObject({ name: 'Member', open: true, maxMembers: 500 });
    expect(params.roles[1]).toMatchObject({ name: 'Steward', open: false, maxMembers: 12 });
    params.roles.forEach((role) => {
      expect(role).not.toHaveProperty('defaults');
      expect(role).not.toHaveProperty('hierarchy');
      expect(role).not.toHaveProperty('hatConfig');
      expect(role.vouching).not.toHaveProperty('combineWithHierarchy');
    });
    expect(params.groups[0].name).toBe('Leadership');
    expect(params.groups[0].memberRoleIndices[0].toNumber()).toBe(1);

    // Kyoto reads task permissions directly from authority TM_PERMS rows. Member
    // therefore keeps an explicit CREATE-only row, while non-creator Steward's
    // REVIEW row must not accidentally acquire CREATE.
    const taskMasks = Object.fromEntries(params.taskManagerPerms.roleIndices.map((index, position) => [
      index.toNumber(),
      params.taskManagerPerms.masks[position],
    ]));
    expect(taskMasks).toEqual({
      0: TaskPermission.CREATE,
      1: TaskPermission.REVIEW,
    });
  });

  it('uses the same explicit openness for validation and encoding', () => {
    const state = flatState();
    state.roles[0].open = false;
    expect(validateAccessV2Representability(state).errors.join(' ')).toMatch(/Quick Join.*not open/i);

    state.permissions.quickJoinRoles = [];
    expect(mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY }).roles[0].open)
      .toBe(false);

    state.roles[0].open = true;
    state.permissions.quickJoinRoles = [0];
    expect(validateAccessV2Representability(state).isValid).toBe(true);
    expect(mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY }).roles[0].open)
      .toBe(true);

    state.roles[0].open = false;
    state.roles[0].vouching.enabled = true;
    state.roles[0].vouching.quorum = 1;
    state.permissions.quickJoinRoles = [];
    expect(mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY }).roles[0].open)
      .toBe(false);
  });

  it('round-trips the production builder through Kyoto\'s exact ABI', () => {
    const state = flatState();
    state.organization.autoUpgrade = false;
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    const { calldata } = buildDeployCalldata(productionBuildArgs(state, params));

    expect(calldata.slice(0, 10)).toBe(ORG_DEPLOYER_SELECTORS[ORG_DEPLOYER_SCHEMA.ACCESS_V2].deployFullOrg);
    const [sent] = getOrgDeployerInterface(ORG_DEPLOYER_SCHEMA.ACCESS_V2)
      .decodeFunctionData('deployFullOrg', calldata);
    expect(sent.roles.map((role) => [role.name, role.open, role.maxMembers])).toEqual([
      ['Member', true, 500],
      ['Steward', false, 12],
    ]);
    expect(sent.groups[0].name).toBe('Leadership');
    expect(sent.groups[0].memberRoleIndices.map((index) => index.toNumber())).toEqual([1]);
    expect(sent.taskManagerPerms.roleIndices.map((index) => index.toNumber())).toEqual([0, 1]);
    expect(sent.taskManagerPerms.masks).toEqual([TaskPermission.CREATE, TaskPermission.REVIEW]);
    expect(sent.autoUpgrade).toBe(false);
  });

  it('requires reviewed canonical config for native encoding', () => {
    const state = flatState();
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    const args = productionBuildArgs(state, params);
    delete args.config;
    expect(() => buildDeployCalldata(args)).toThrow(/reviewed native deployment config/i);
  });

  it('preserves explicit task bits while adding each selected creator’s CREATE grant', () => {
    const state = flatState(); state.taskManagerPerms = { 0: TaskPermission.REVIEW };
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    expect(params.taskManagerPerms.roleIndices.map(index => index.toNumber())).toEqual([0]);
    expect(params.taskManagerPerms.masks).toEqual([TaskPermission.CREATE | TaskPermission.REVIEW]);
  });

  it('refuses to send when VERSION resolves to the other ABI major', async () => {
    const state = flatState();
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    const { calldata } = buildDeployCalldata(productionBuildArgs(state, params));
    const versionIface = getOrgDeployerInterface(ORG_DEPLOYER_SCHEMA.ACCESS_V2);
    const wallet = {
      getChainId: vi.fn(async () => 100),
      provider: {
        call: vi.fn(async () => versionIface.encodeFunctionResult('VERSION', ['1.0.1'])),
      },
      estimateGas: vi.fn(),
      sendTransaction: vi.fn(),
    };

    await expect(deployWithCalldata({
      wallet,
      to: ORG_DEPLOYER,
      calldata,
      orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2,
      expectedChainId: 100,
    })).rejects.toThrow(/unsupported ABI major 1/i);
    expect(wallet.estimateGas).not.toHaveBeenCalled();
    expect(wallet.sendTransaction).not.toHaveBeenCalled();
  });

  it('sends the exact v2 bytes and parses the v2 receipt after matching VERSION', async () => {
    const state = flatState();
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    const { calldata } = buildDeployCalldata(productionBuildArgs(state, params));
    const iface = getOrgDeployerInterface(ORG_DEPLOYER_SCHEMA.ACCESS_V2);
    const encodedEvent = iface.encodeEventLog(iface.getEvent('OrgDeployed'), [
      params.orgId,
      ...EVENT_ADDRESSES,
      101,
      [102, 103],
    ]);
    const receipt = {
      transactionHash: ethers.utils.id('deployment-transaction'),
      logs: [{ topics: encodedEvent.topics, data: encodedEvent.data }],
    };
    const sendTransaction = vi.fn(async () => ({
      hash: receipt.transactionHash,
      wait: vi.fn(async () => receipt),
    }));
    const wallet = {
      getChainId: vi.fn(async () => 100),
      provider: {
        call: vi.fn(async () => iface.encodeFunctionResult('VERSION', ['2.0.0'])),
        getBlock: vi.fn(async () => ({ gasLimit: ethers.BigNumber.from(17000000) })),
      },
      estimateGas: vi.fn(async () => ethers.BigNumber.from(100000)),
      sendTransaction,
    };

    const result = await deployWithCalldata({
      wallet,
      to: ORG_DEPLOYER,
      calldata,
      orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2,
      expectedChainId: 100,
    });

    expect(sendTransaction).toHaveBeenCalledWith(expect.objectContaining({
      to: ORG_DEPLOYER,
      data: calldata,
      gasLimit: ethers.BigNumber.from(120000),
    }));
    expect(result.deployment.membershipAuthority).toBe(EVENT_ADDRESSES[8]);
    expect(result.deployment.roleSubjectIds.map((id) => id.toNumber())).toEqual([102, 103]);
  });

  it('refuses to send if the wallet changed away from the selected deployment chain', async () => {
    const state = flatState();
    const params = mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY });
    const { calldata } = buildDeployCalldata(productionBuildArgs(state, params));
    const provider = { call: vi.fn() };
    const wallet = {
      getChainId: vi.fn(async () => 1),
      provider,
      estimateGas: vi.fn(),
      sendTransaction: vi.fn(),
    };

    await expect(deployWithCalldata({
      wallet,
      to: ORG_DEPLOYER,
      calldata,
      orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2,
      expectedChainId: 100,
    })).rejects.toThrow(/connected to chain 1.*targets chain 100.*Refusing to send/i);
    expect(provider.call).not.toHaveBeenCalled();
    expect(wallet.estimateGas).not.toHaveBeenCalled();
    expect(wallet.sendTransaction).not.toHaveBeenCalled();
  });

  it('rejects an initial distribution above maxMembers', () => {
    const state = flatState();
    state.roles[0].maxMembers = 1;
    state.roles[0].distribution.additionalWearers = [ALICE];
    expect(() => mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY }))
      .toThrow(/maxMembers.*genesis membership count/i);
  });
});

describe('honest Access v2 compatibility failures', () => {
  it.each([
    ['parent hierarchy', (state) => { state.roles[0].hierarchy = { adminRoleIndex: 1 }; }, /parent-role hierarchy/i],
    ['hierarchy vouching', (state) => {
      state.roles[0].vouching = { enabled: true, quorum: 1, voucherRoleIndex: 0, combineWithHierarchy: true };
      state.roles[0].open = false;
    }, /hierarchy admins vouch/i],
    ['standing default', (state) => { state.roles[0].defaults = { eligible: true, standing: false }; }, /standing default/i],
    ['immutable role', (state) => { state.roles[0].hatConfig = { maxSupply: 500, mutableHat: false }; }, /immutable/i],
    ['closed quick join', (state) => { state.roles[0].open = false; }, /Quick Join.*not open/i],
  ])('does not silently drop %s semantics', (_name, mutate, message) => {
    const state = flatState();
    mutate(state);
    const result = validateAccessV2Representability(state);
    expect(result.isValid).toBe(false);
    expect(result.errors.join(' ')).toMatch(message);
  });

  it('does not derive groups from a legacy parent relationship', () => {
    const state = flatState();
    state.roles[0].hierarchy = { adminRoleIndex: 1 };
    state.groups = [];
    expect(() => mapStateToAccessV2DeploymentParams(state, DEPLOYER, { registryAddress: REGISTRY }))
      .toThrow(/Choose a current template or reset the draft/i);
  });

  it('enforces Kyoto role/group structural limits', () => {
    const tooManyRoles = flatState();
    tooManyRoles.roles = Array.from({ length: 17 }, (_, index) => ({
      ...createDefaultRole(index, `Role ${index}`),
    }));
    expect(validateAccessV2Representability(tooManyRoles).errors.join(' ')).toMatch(/at most 16 roles/i);

    const duplicateGroup = flatState();
    duplicateGroup.groups = [{ name: 'Leaders', memberRoleIndices: [1, 1] }];
    expect(validateAccessV2Representability(duplicateGroup).errors.join(' ')).toMatch(/same role more than once/i);
  });
});

describe('exact pre-simulated deployment transport', () => {
  function prepared() {
    const state = flatState();
    const { calldata } = buildDeployCalldata(productionBuildArgs(state));
    const iface = getOrgDeployerInterface(ORG_DEPLOYER_SCHEMA.ACCESS_V2);
    const receipt = { transactionHash: ethers.utils.id('mock-receipt'), logs: [] };
    const wait = vi.fn(async () => receipt);
    const wallet = { getChainId: vi.fn(async () => 100), getAddress: vi.fn(async () => DEPLOYER),
      provider: { call: vi.fn(async () => iface.encodeFunctionResult('VERSION', ['2.0.0'])),
        getBlock: vi.fn(async () => ({ gasLimit: ethers.BigNumber.from(17000000) })) },
      estimateGas: vi.fn(async () => ethers.BigNumber.from(15000000)),
      sendTransaction: vi.fn(async () => ({ hash: receipt.transactionHash, wait })),
    };
    const valueWei = ethers.BigNumber.from('9007199254740993');
    const params = { wallet, to: ORG_DEPLOYER, calldata, valueWei, expectedAccount: DEPLOYER,
      orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2, expectedChainId: 100, onSubmitted: vi.fn() };
    return { params, wait, receipt };
  }

  it('preserves selected-chain exact calldata and native value while capping headroom at the block limit', async () => {
    const { params, wait, receipt } = prepared();
    const { wallet, valueWei, calldata, onSubmitted } = params;
    const result = await deployWithCalldata(params);
    expect(wallet.estimateGas).toHaveBeenCalledWith({ to: ORG_DEPLOYER, data: calldata, value: valueWei });
    expect(wallet.sendTransaction).toHaveBeenCalledWith({ to: ORG_DEPLOYER, data: calldata, value: valueWei,
      gasLimit: ethers.BigNumber.from(17000000) });
    expect(onSubmitted).toHaveBeenCalledWith(receipt.transactionHash);
    expect(onSubmitted).toHaveBeenCalledBefore(wait);
    expect(result).toEqual({ receipt, deployment: null });
  });

  it.each(['unavailable', 'too large', 'identity', 'chain', 'scope'])('stops before submission if %s', async reason => {
    const { params } = prepared();
    if (reason === 'unavailable') params.wallet.estimateGas.mockRejectedValue(new Error('unavailable'));
    if (reason === 'too large') params.wallet.estimateGas.mockResolvedValue(17000001);
    if (reason === 'identity') params.wallet.getAddress.mockResolvedValue(ALICE);
    if (reason === 'chain') params.wallet.getChainId.mockResolvedValueOnce(100).mockResolvedValue(42161);
    if (reason === 'scope') params.beforeSend = () => { throw new Error('Session changed'); };
    await expect(deployWithCalldata(params)).rejects.toThrow();
    expect(params.wallet.sendTransaction).not.toHaveBeenCalled();
    expect(params.onSubmitted).not.toHaveBeenCalled();
  });

  it('retains the submitted hash when waiting times out', async () => {
    vi.useFakeTimers();
    try {
      const { params, wait, receipt } = prepared();
      wait.mockReturnValue(new Promise(() => {}));
      const result = expect(deployWithCalldata(params)).rejects.toThrow(/confirmation/i);
      await vi.advanceTimersByTimeAsync(120_000);
      await result;
      expect(params.onSubmitted).toHaveBeenCalledWith(receipt.transactionHash);
      expect(params.wallet.sendTransaction).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('returns a mined revert for the original hash so recovery can distinguish failure from timeout', async () => {
    const { params, wait, receipt } = prepared();
    wait.mockRejectedValue({ receipt: { ...receipt, status: 0 } });
    expect((await deployWithCalldata(params)).receipt.status).toBe(0);
  });

  it('updates the saved hash if the same transaction was confirmed at a higher fee', async () => {
    const { params, wait, receipt } = prepared();
    const accelerated = { ...receipt, transactionHash: ethers.utils.id('speed up') };
    wait.mockRejectedValue({ code: 'TRANSACTION_REPLACED', reason: 'repriced', cancelled: false, receipt: accelerated });
    expect((await deployWithCalldata(params)).receipt).toBe(accelerated);
    expect(params.onSubmitted.mock.calls).toEqual([[receipt.transactionHash], [accelerated.transactionHash]]);
  });
  it('rejects retired named-role preparation rather than guessing membership power', () => {
    expect(() => buildDeployCalldata({ memberTypeNames: ['Member'], POname: 'Together',
      orgDeployerSchema: ORG_DEPLOYER_SCHEMA.ACCESS_V2 })).toThrow(/reviewed native deployment config/);
  });
});
