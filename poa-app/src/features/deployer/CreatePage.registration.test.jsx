import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { legacyRoot } from '@/lib/ipfs/integrity';
import { initialState, STEPS } from '@/features/deployer/context/deployerReducer';
import CreatePage from '@/features/deployer/CreatePage';

const f = vi.hoisted(() => ({
  sign: vi.fn(), connector: vi.fn(), switchChain: vi.fn(), upload: vi.fn(), broadcast: vi.fn(),
  simulation: vi.fn(), check: vi.fn(), save: vi.fn(), clear: vi.fn(), load: vi.fn(), push: vi.fn(),
  founder: '0x1111111111111111111111111111111111111111',
  proxy: '0x2222222222222222222222222222222222222222',
  tx: '0x' + 'ab'.repeat(32),
}));

vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/context/WalletContext', () => ({
  useAccount: () => ({ chainId: 42161 }), useSwitchChain: () => ({ switchChainAsync: f.switchChain }),
  useConfig: () => ({}), getConnectorClient: f.connector, useEthersSigner: () => null, clientToSigner: client => client.signer,
}));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthHydrated: true, accountAddress: f.account, sessionGeneration: f.session }) }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ addToIpfs: f.upload }) }));
vi.mock('next/router', () => ({ useRouter: () => ({ push: f.push }) }));
vi.mock('@/features/deployer', () => ({
  DeployerProvider: ({ children }) => children, useDeployer: () => ({ state: f.state, actions: {} }),
  DeployerWizard: props => { f.wizard = props; return null; },
}));
vi.mock('@/features/deployer/components/DeploymentPreviewModal', () => ({
  DeploymentPreviewModal: props => { f.preview = props; return null; },
}));
vi.mock('@/services/web3/utils/registrySigner', () => ({ signRegistration: f.sign, getSkipRegistrationDefaults: () => ({}) }));
vi.mock('@/services/web3/domain/orgLaunchAccount', async original => ({
  ...await original(), readLaunchAddresses: async () => ({ registryAddress: f.proxy, orgDeployerAddress: f.proxy }),
  checkRegistries: async ({ username }) => ({ username, register: true }),
}));
vi.mock('@/services/web3/domain/orgLaunchSimulation', () => ({ simulateDeployCalldata: f.simulation }));
vi.mock('@/services/web3/domain/orgLaunchReceipt', () => ({
  loadLaunch: f.load, saveLaunch: f.save, checkLaunch: f.check, clearLaunch: f.clear,
}));
vi.mock('@/features/deployer/utils/orgDeployerBoundary', async original => {
  const actual = await original();
  return { ...actual, detectOrgDeployerSchema: async () => ({ schema: actual.ORG_DEPLOYER_SCHEMA.ACCESS_V2 }) };
});
vi.mock('@/features/deployer/utils/usernameResolver', () => ({ resolveRoleUsernames: async roles => roles }));
vi.mock('../../../scripts/newDeployment', () => ({ deployWithCalldata: f.broadcast }));

const start = () => f.wizard.onDeployStart({ deployerUsername: 'founder' });
let host;
let signer;
let retrySigner;
beforeEach(async () => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  await legacyRoot(new TextEncoder().encode("warm"));
  f.account = f.founder;
  f.session = 1;
  f.state = structuredClone(initialState);
  f.state.currentStep = STEPS.LAUNCH;
  Object.assign(f.state.organization, { name: 'Prairie Radio', description: 'Student news and music.' });
  signer = { getChainId: async () => 100, getAddress: async () => f.founder };
  retrySigner = { ...signer };
  f.switchChain.mockResolvedValue({ id: 100 });
  f.connector.mockReset().mockResolvedValueOnce({ signer }).mockResolvedValue({ signer: retrySigner });
  f.upload.mockImplementation(async text => ({ path: await legacyRoot(new TextEncoder().encode(text)) }));
  f.sign.mockReset().mockResolvedValue({ deadline: 2000000000, nonce: 7, signature: '0x1234' });
  f.simulation.mockResolvedValue({ membershipAuthority: f.proxy, educationHub: f.proxy });
  f.load.mockReturnValue(null);
  host = createParityHost();
  await host.render(<CreatePage />);
});
afterEach(async () => {
  await host.unmount();
  vi.useRealTimers();
});

describe('founder confirmation and recovery', () => {
  it('can leave a recoverable launch without discarding it or sending again', async () => {
    const record = { hash: f.tx, orgName: 'Prairie Radio', deployerAddress: f.founder, chainId: 100, kind: 'passkey' };
    f.load.mockReturnValue(record);
    await act(async () => { await start(); });
    expect(f.wizard.deploymentStatus).toBe('pending');
    await act(async () => { await f.wizard.onLeavePending(); });
    expect(f.push).toHaveBeenCalledWith('/');
    expect(f.clear).not.toHaveBeenCalled();
    expect(f.broadcast).not.toHaveBeenCalled();
  });
  it('retries with the fresh target-chain signer and the same correct target-chain read transport', async () => {
    f.sign.mockRejectedValueOnce(new Error('Transient wallet error'));
    let work;
    await act(async () => { work = start(); await vi.waitFor(() => expect(f.simulation).toHaveBeenCalled(), { interval: 5 }); });
    expect(f.switchChain).toHaveBeenCalledWith({ chainId: 100 });
    expect(f.sign).toHaveBeenCalledTimes(2);
    expect(f.upload).not.toHaveBeenCalled();
    const first = f.sign.mock.calls[0][0], retry = f.sign.mock.calls[1][0];
    expect(first).toMatchObject({ chainId: 100, username: 'founder', signer });
    expect(retry).toMatchObject({ chainId: 100, username: 'founder', signer: retrySigner });
    expect(retry.readProvider).toBe(first.readProvider);
    expect(retry.readProvider.network.chainId).toBe(100);
    expect(f.preview.data.params.regNonce.toString()).toBe('7');
    expect(f.preview.data.params.regSignature).toBe('0x1234');
    expect(f.broadcast).not.toHaveBeenCalled();
    await act(async () => { f.preview.onCancel(); await work; });
    expect(f.wizard.deploymentStatus).toBe('idle');
    expect(f.broadcast).not.toHaveBeenCalled();
  });
  it('cancels a prepared launch when the same address signs in again', async () => {
    let work;
    await act(async () => { work = start(); await vi.waitFor(() => expect(f.simulation).toHaveBeenCalled(), { interval: 5 }); });
    expect(f.preview.data.feeMode).toBe('wallet');
    f.session++;
    await host.render(<CreatePage />);
    await work;
    expect(f.preview.data).toBeNull();
    expect(f.upload).not.toHaveBeenCalled();
    expect(f.broadcast).not.toHaveBeenCalled();
  });
  it('does not retry an explicitly rejected signature or publish the descriptions', async () => {
    f.sign.mockRejectedValueOnce(Object.assign(new Error('Rejected'), { code: 'ACTION_REJECTED' }));
    await act(async () => { await start(); });
    expect(f.sign).toHaveBeenCalledTimes(1);
    expect(f.upload).not.toHaveBeenCalled();
    expect(f.broadcast).not.toHaveBeenCalled();
    expect(f.wizard.deploymentStatus).toBe('idle');
  });
  it('stops before sending if verified description uploads fail after confirmation', async () => {
    f.upload.mockResolvedValueOnce({ path: '' });
    let work;
    await act(async () => { work = start(); await vi.waitFor(() => expect(f.simulation).toHaveBeenCalled(), { interval: 5 }); });
    expect(f.upload).not.toHaveBeenCalled();
    expect(f.simulation).toHaveBeenCalledOnce();
    await act(async () => { f.preview.onConfirm(); await work; });
    expect(f.wizard.deploymentStatus).toBe('error');
    expect(f.broadcast).not.toHaveBeenCalled();
  });
  it('locks against double clicks, verifies the submitted ID after a timeout and pins the dashboard', async () => {
    f.broadcast.mockImplementationOnce(async ({ onSubmitted }) => {
      onSubmitted(f.tx);
      throw new Error('timeout');
    });
    let work;
    await act(async () => { work = start(); await vi.waitFor(() => expect(f.simulation).toHaveBeenCalled(), { interval: 5 }); await start(); });
    expect(f.simulation).toHaveBeenCalledOnce();
    expect(f.preview.data).toMatchObject({ fundingEth: '0', feeMode: 'wallet' });
    await act(async () => { f.preview.onConfirm(); await work; });
    expect(f.broadcast.mock.calls[0][0].calldata).toBe(f.simulation.mock.calls[0][0].calldata);
    expect(f.save).toHaveBeenCalledOnce();
    expect(f.wizard.deploymentStatus).toBe('pending');
    await act(async () => { await start(); });
    expect(f.broadcast).toHaveBeenCalledOnce();
    const record = f.save.mock.calls[0][0];
    expect(record).toMatchObject({ hash: f.tx, orgName: 'Prairie Radio', chainId: 100, kind: 'wallet' });
    f.check.mockResolvedValueOnce({ ...record, status: 'success' });
    await act(async () => { await f.wizard.onCheckStatus(); });
    expect(f.wizard.deploymentStatus).toBe('success');
    f.push.mockResolvedValueOnce(true);
    await act(async () => { await f.wizard.onDeploySuccess(); });
    const url = new URL(f.push.mock.calls[0][0], 'https://example.org');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      org: record.orgName, orgId: record.orgId, chainId: '100', newOrg: 'true',
    });
    expect(f.clear).toHaveBeenCalledOnce();
  });
});
