import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { NETWORKS } from '@/config/networks';
import { initialState, STEPS } from '@/features/deployer/context/deployerReducer';
import { createDeploymentConfig } from '@/features/deployer/utils/deploymentMapper';
import ReviewStep from '@/features/deployer/steps/ReviewStep';
import DeploymentPreviewModal from '@/features/deployer/components/DeploymentPreviewModal';

const fixture = vi.hoisted(() => ({ goToStep: vi.fn(), updatePaymaster: vi.fn(), find: vi.fn(), taken: vi.fn() }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}) }));
vi.mock('@/context/authState', () => ({ useAuth: () => fixture.auth }));
vi.mock('@/util/crossChainUsername', () => ({
  findUsernameAcrossChains: fixture.find, isUsernameTakenGlobally: fixture.taken,
}));
vi.mock('@/hooks/useIpfsImage', () => ({ useIpfsImage: () => null }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: ({ isOpen }) => isOpen && 'Sign in options' }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: ({ isOpen, variant }) => isOpen && 'New account options for ' + variant }));
vi.mock('@/features/deployer/components/common/NavigationButtons', () => ({ default: () => null }));
vi.mock('@/features/deployer/context/DeployerContext', async () => ({
  STEPS: (await import('@/features/deployer/context/deployerReducer')).STEPS,
  useDeployer: () => ({
    state: fixture.state, actions: { goToStep: fixture.goToStep, updatePaymaster: fixture.updatePaymaster },
    selectors: { getSelectedChainId: () => fixture.state.selectedChainId },
  }),
}));

const founder = '0x1111111111111111111111111111111111111111';
const registryAddress = '0x2222222222222222222222222222222222222222';
let host;
const text = () => host.container.textContent;
const render = async props => {
  await host.render(<ReviewStep isWalletConnected {...props} />);
  await act(async () => {});
};
beforeEach(() => {
  host = createParityHost();
  fixture.auth = { accountAddress: founder, isPasskeyUser: true };
  fixture.state = structuredClone(initialState);
  fixture.state.currentStep = STEPS.LAUNCH;
  Object.assign(fixture.state.organization, { name: 'Prairie Radio', description: 'Broadcasting local news.' });
  fixture.find.mockResolvedValue({ username: 'founder' });
});
afterEach(async () => {
  await host.unmount();
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('waits for account restoration and allows all edits and both entry points when signed out', async () => {
  await render({ isAuthHydrated: false });
  expect(text()).toContain('Checking your account');
  expect(host.button('Sign in')).toBeUndefined();
  expect(fixture.find).not.toHaveBeenCalled();
  await render({ isWalletConnected: false });
  for (const [section, destination] of [['Details', STEPS.IDENTITY], ['Roles', STEPS.TEAM], ['Voting', STEPS.GOVERNANCE], ['Tools', STEPS.SETTINGS]]) {
    await host.click(host.nodes().find(node => node.attributes['aria-label'] === 'Edit ' + section));
    expect(fixture.goToStep).toHaveBeenLastCalledWith(destination);
  }
  await host.click(host.button('Sign in'));
  expect(text()).toContain('Sign in options');
  await host.click(host.button('Create account'));
  expect(text()).toContain('New account options for founder');
});

it('keeps the member deposit unless the passkey founder chooses to fund later', async () => {
  fixture.state.selectedChainId = NETWORKS.gnosis.chainId;
  fixture.auth.passkeyState = { accountAddress: founder };
  Object.assign(fixture.state.paymaster, { enabled: true, fundingAmountEth: '0.003' });
  await render({});
  expect(text()).toContain('Depositing 0.003 xDAI');
  expect(fixture.updatePaymaster).not.toHaveBeenCalled();
  await host.click(host.button('Fund later'));
  expect(fixture.updatePaymaster).toHaveBeenCalledWith({ fundingAmountEth: '0' });
});

it('copies only the current launch address and shows it for manual copying when unavailable', async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('unavailable'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  await render({});
  await host.click(host.button('Copy address'));
  expect(writeText).toHaveBeenCalledWith(founder);
  expect(text()).toContain('Address copied');
  fixture.auth = { accountAddress: registryAddress };
  await render({});
  await host.click(host.button('Copy address'));
  expect(writeText).toHaveBeenLastCalledWith(registryAddress);
  expect(text()).toContain(registryAddress);
  expect(text()).not.toContain(founder);
});

it('uses the restored passkey username, blocks invalid edits and drops stale readiness after switching wallets', async () => {
  const onDeploy = vi.fn();
  await render({ onDeploy });
  expect(text()).toContain('Passkey');
  expect(host.button('Preview launch').disabled).toBe(false);
  await host.click(host.button('Preview launch'));
  expect(onDeploy).toHaveBeenCalledWith({ deployerUsername: 'founder' });
  fixture.state.organization.description = '';
  await render({ onDeploy, deploymentStatus: 'error', launchMessage: 'Choose another name' });
  expect(text()).toContain('Choose another name');
  expect(host.button('Preview launch').disabled).toBe(true);
  fixture.state.organization.description = 'Restored description';
  fixture.auth = { accountAddress: registryAddress, isPasskeyUser: false };
  fixture.find.mockResolvedValueOnce({ username: null });
  await render({ onDeploy });
  expect(text()).toContain('Wallet');
  expect(text()).not.toContain('@founder');
  expect(host.button('Preview launch').disabled).toBe(true);
  vi.useFakeTimers();
  fixture.taken.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ taken: false });
  await host.change(host.nodes().find(n => n.tagName === 'INPUT'), 'Radio');
  await act(() => vi.advanceTimersByTimeAsync(500));
  expect(host.button('Preview launch').disabled).toBe(true);
  await host.click(host.button('Try again'));
  await act(() => vi.advanceTimersByTimeAsync(500));
  await host.click(host.button('Preview launch'));
  expect(onDeploy).toHaveBeenLastCalledWith({ deployerUsername: 'radio' });
});

it('uses real progress, checks an unresolved launch without resending and enters only on click', async () => {
  const request = Promise.withResolvers();
  const props = { onDeploy: vi.fn(), onCheckStatus: vi.fn(() => request.promise), onDeploySuccess: vi.fn(),
    deploymentResult: { orgName: 'Saved name', hash: 'request-123', kind: 'passkey' } };
  await render({ ...props, deploymentStatus: 'deploying', launchMessage: 'Waiting for your passkey' });
  expect(text()).toContain('Waiting for your passkey');
  await render({ ...props, deploymentStatus: 'pending', launchMessage: 'Still waiting' });
  expect(text()).toContain('Still waiting');
  expect(text()).toContain('request-123');
  expect(host.button('Preview launch')).toBeUndefined();
  await act(() => { host.button('Check status').click(); });
  expect(host.button('Checking…').disabled).toBe(true);
  await act(async () => request.resolve());
  expect(props.onCheckStatus).toHaveBeenCalledOnce();
  expect(props.onDeploy).not.toHaveBeenCalled();
  await render({ ...props, deploymentStatus: 'success' });
  expect(text()).toContain('Saved name is live');
  expect(props.onDeploySuccess).not.toHaveBeenCalled();
  await host.click(host.button('Go to your organization'));
  expect(props.onDeploySuccess).toHaveBeenCalledOnce();
});

it('combines matching rules and keeps distinct voter minimums and advanced weights visible', async () => {
  await render({});
  expect(text()).toContain('100% Equal voice0% From Shares');
  expect(text()).toContain('Voters for bothMember, Executive');
  expect(text()).toContain('Proposals & polls50% support, no voter minimum');

  const { voting } = fixture.state;
  voting.ddVoterQuorum = 1;
  voting.classes = [
    { ...voting.classes[0], slicePct: 50 },
    { ...voting.classes[0], id: 'work', strategy: 1, slicePct: 50, quadratic: true, minBalance: '1.000000000000000001' },
  ];
  await render({});
  expect(text()).toContain('Proposals50% support, no voter minimum');
  expect(text()).toContain('Polls50% support, at least 1 voter');
  expect(text()).toContain('Voting power follows Shares (quadratic weighting)');
  expect(text()).toContain('Class 2 minimum1.000000000000000001 Shares');
});

it.each([
  [undefined, 'rAdIo', 'Shares'], [false, 'rAdIo', 'Shares'], [true, 'rAdIo', 'rAdIo'], [true, '', 'Shares'],
])('keeps task amounts, currency and application rules on Review (%s, %s)', async (useTokenSymbol, tokenSymbol, label) => {
  const { state } = fixture;
  state.selectedChainId = NETWORKS.gnosis.chainId;
  const token = NETWORKS.gnosis.bountyTokens.USDC;
  Object.assign(state.organization, { useTokenSymbol, tokenSymbol });
  state.features.rewardLimits = { epochCap: '100', delegatedAwardCap: '10' };
  state.bootstrap = {
    projects: [{ title: 'Shows', bounties: [{ token, cap: '5' }] }],
    tasks: [
      { projectIndex: 0, title: 'Host', payout: '3', bountyToken: token, bountyPayout: '1.000001', requiresApplication: true },
      { projectIndex: 0, title: 'Record', payout: '2' },
    ],
  };
  await render({ onDeploy: vi.fn() });
  expect(text()).toContain(`Host · 3 ${label} + 1.000001 USDC · Application required`);
  expect(text()).toContain(`Record · 2 ${label}`);
  expect(text().match(/Application required/g)).toHaveLength(1);
  expect(host.button('Preview launch').disabled).toBe(false);
});

it('distinguishes fee prices from unit counts and flags excluded email joining fees even with a funded budget', async () => {
  fixture.state.features.zkEmailInvitesEnabled = true;
  Object.assign(fixture.state.paymaster, {
    enabled: true, autoWhitelistContracts: false, fundingAmountEth: '0.5', budgetCapEth: '0.01',
    budgetEpochValue: '1', budgetEpochUnit: 'weeks', maxFeePerGas: '1.000000001',
    maxPriorityFeePerGas: '0.01', maxCallGas: '70000', maxVerificationGas: '0',
  });
  await render({ onDeploy: vi.fn() });
  expect(text()).toContain('Maximum fee per unit1.000000001 gwei');
  expect(text()).toContain('Priority fee per unit0.01 gwei');
  expect(text()).toContain('Action units70000');
  expect(text()).not.toContain('70000 gwei');
  expect(text()).not.toContain('Verification units');
  expect(text()).toContain('Include standard actions in Tools to cover email joining fees.');
  expect(host.button('Preview launch').disabled).toBe(false);
  fixture.state.paymaster.autoWhitelistContracts = true;
  await render({});
  expect(text()).not.toContain('Include standard actions');
});

it.each([
  ['sponsored', 'Covered by Poa', false, 'MiXeD', 'Shares'],
  ['account', 'Paid from your account', true, 'MiXeD', 'MiXeD'],
  ['wallet', 'Paid from your wallet', true, '', 'Shares'],
])('shows %s fees separately from funding and decodes voting and creation grants', async (feeMode, source, useTokenSymbol, tokenSymbol, label) => {
  Object.assign(fixture.state.organization, { useTokenSymbol, tokenSymbol });
  fixture.state.voting.classes = [
    { ...fixture.state.voting.classes[0], slicePct: 50 },
    { ...fixture.state.voting.classes[0], strategy: 1, slicePct: 50 },
  ];
  fixture.state.permissions.ddVotingRoles = [1];
  fixture.state.permissions.taskCreatorRoles = [1];
  fixture.state.taskManagerPerms = { 0: 3 };
  fixture.state.voting.ddVoterQuorum = 3;
  fixture.state.voting.ddQuorum = 65;
  await render({});
  expect(text()).toContain(`Off · Set limits to award ${label}`);
  expect(text()).toContain(`50% Equal voice50% From ${label}`);
  expect(text()).toContain('Proposal votersMember, Executive');
  expect(text()).toContain('Poll votersExecutive');
  expect(text()).toContain('Polls65% support, at least 3 voters');
  expect(text()).toContain('Polls need 3 voters');
  expect(text()).toContain('Task permissionsClaim tasks');
  const { params } = createDeploymentConfig(fixture.state, founder, { registryAddress });
  const onConfirm = vi.fn();
  await host.render(<DeploymentPreviewModal data={{ params, orgName: 'Different draft', metadata: { useTokenSymbol },
    feeMode, fundingEth: '0.5', nativeSymbol: 'ETH', maxFee: feeMode === 'account' ? '0.00032 ETH' : undefined }}
    onConfirm={onConfirm} />);
  expect(text()).toContain(source);
  expect(text()).toContain('Deposit for member fees0.5 ETH');
  expect(text().includes('Maximum fee0.00032 ETH')).toBe(feeMode === 'account');
  expect(text()).toContain(`Rewards${label}`);
  expect(text()).toContain(`Voting power follows ${label}`);
  expect(text()).toContain('Proposal votersMember, Executive');
  expect(text()).toContain('Poll votersExecutive');
  expect(text()).toContain('65% support, at least 3 voters');
  expect(text()).toContain('Member tasksClaim tasks');
  expect(text()).toContain('Executive tasksCreate tasks');
  await host.click(host.button(feeMode === 'account' ? 'Pay from my account and create' : 'Create Prairie Radio'));
  expect(onConfirm).toHaveBeenCalledOnce();
});
