import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ethers } from 'ethers';
import { USER_OPERATION_EVENTS } from '@poa-box/core/execute/outcome';
import { deriveOrgId } from '@poa-box/core/tx/org';
import { ENTRY_POINT_ADDRESS } from '@/config/passkey';
import { getSubgraphUrl } from '@/config/networks';
import { getOrgDeployerInterface, ORG_DEPLOYER_SCHEMA } from '@/features/deployer/utils/orgDeployerBoundary';
import { getClient } from '@/util/apolloClient';
import { createChainClients } from '@/services/web3/utils/chainClients';
import { checkLaunch, clearLaunch, loadLaunch, saveLaunch } from '@/services/web3/domain/orgLaunchReceipt';

vi.mock('@/util/apolloClient', () => ({ getClient: vi.fn() }));
vi.mock('@/services/web3/utils/chainClients', () => ({ createChainClients: vi.fn() }));

const account = '0x' + '11'.repeat(20);
const proxy = '0x' + '22'.repeat(20);
const authority = '0x' + '33'.repeat(20);
const orgName = 'Town & Country';
const { orgId } = deriveOrgId(orgName);
const txHash = ethers.utils.id('transaction');
const opHash = ethers.utils.id('operation');
const wallet = { chainId: 100, hash: txHash, kind: 'wallet', deployerAddress: account, proxyAddress: proxy, orgName, orgId };
const passkey = { ...wallet, hash: opHash, kind: 'passkey' };
const iface = getOrgDeployerInterface(ORG_DEPLOYER_SCHEMA.ACCESS_V2);
const launch = { address: proxy, ...iface.encodeEventLog(iface.getEvent('OrgDeployed'), [
  orgId, ...Array(8).fill(proxy), authority, 101, [102],
]) };
const operation = (success, hash = opHash, sender = account) => ({
  address: ENTRY_POINT_ADDRESS, ...USER_OPERATION_EVENTS.encodeEventLog(USER_OPERATION_EVENTS.getEvent('UserOperationEvent'), [
    hash, sender, ethers.constants.AddressZero, 0, success, 1, 1,
  ]),
});
const receipt = { transactionHash: txHash, from: account, to: proxy, logs: [launch], status: 1 };
const bundle = { transactionHash: txHash, logs: [launch, operation(true)], status: 'success' };
const org = { id: orgId, name: orgName, transactionHash: txHash,
  membershipAuthority: { id: authority, isRouterBound: true, cutoverAt: '3' } };
const query = vi.fn();
const publicClient = { getChainId: vi.fn(), getTransactionReceipt: vi.fn() };
const bundlerClient = { getUserOperationReceipt: vi.fn() };

beforeEach(() => {
  vi.resetAllMocks();
  query.mockResolvedValue({ data: { organization: org } });
  getClient.mockReturnValue({ query });
  createChainClients.mockReturnValue({ publicClient, bundlerClient });
  publicClient.getChainId.mockResolvedValue(100);
});

describe('wallet confirmation and discovery', () => {
  it('uses the selected endpoint and proves a launch without refetching a supplied receipt', async () => {
    expect(await checkLaunch(wallet, receipt)).toMatchObject({ status: 'success', txHash });
    expect(getClient).toHaveBeenCalledWith(getSubgraphUrl(wallet.chainId));
    expect(query).toHaveBeenCalledWith(expect.objectContaining({ variables: { id: orgId }, fetchPolicy: 'network-only' }));
    expect(createChainClients).not.toHaveBeenCalled();
  });

  it('distinguishes a matching revert from unverified receipts', async () => {
    expect(await checkLaunch(wallet, { ...receipt, status: 0 })).toMatchObject({ status: 'failed', txHash });
    for (const patch of [
      { status: undefined }, { from: authority }, { to: account }, { transactionHash: opHash, status: 0 },
      { logs: [] }, { logs: [{ ...launch, address: account }] }, { logs: [{ ...launch, removed: true }] },
      { logs: [{ ...launch, topics: [launch.topics[0], txHash, launch.topics[2]] }] },
    ]) {
      expect((await checkLaunch(wallet, { ...receipt, ...patch })).status).toBe('pending');
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('keeps a confirmed launch recoverable while the directory is delayed or inconsistent', async () => {
    for (const patch of [
      null, { id: txHash }, { name: 'Town & COUNTRY' }, { transactionHash: opHash }, { membershipAuthority: null },
      { membershipAuthority: { ...org.membershipAuthority, id: account } },
      { membershipAuthority: { ...org.membershipAuthority, cutoverAt: '0' } },
      { membershipAuthority: { ...org.membershipAuthority, isRouterBound: false } },
    ]) {
      query.mockResolvedValueOnce({ data: { organization: patch ? { ...org, ...patch } : null } });
      expect(await checkLaunch(wallet, receipt)).toMatchObject({ status: 'pending', txHash, message: expect.stringMatching(/created/) });
    }
    query.mockRejectedValueOnce(new Error('offline'));
    expect(await checkLaunch(wallet, receipt)).toMatchObject({ status: 'pending', txHash });
    expect((await checkLaunch(wallet, receipt)).status).toBe('success');
  });

  it('rechecks the exact saved wallet transaction, never a different network', async () => {
    publicClient.getChainId.mockResolvedValueOnce(42161);
    expect((await checkLaunch(wallet)).status).toBe('pending');
    expect(publicClient.getTransactionReceipt).not.toHaveBeenCalled();
    publicClient.getTransactionReceipt.mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce({ ...receipt, status: 'success' });
    expect((await checkLaunch(wallet)).status).toBe('pending');
    expect((await checkLaunch(wallet)).status).toBe('success');
    expect(publicClient.getTransactionReceipt).toHaveBeenCalledWith({ hash: txHash });
    expect(bundlerClient.getUserOperationReceipt).not.toHaveBeenCalled();
  });
});

describe('passkey confirmation and recovery', () => {
  it('requires the exact inner outcome and isolates a launch within a multi-operation bundle', async () => {
    expect((await checkLaunch(passkey, { receipt: bundle })).status).toBe('success');
    const check = logs => checkLaunch(passkey, { success: true, receipt: { ...bundle, logs } });
    expect((await check([launch, operation(false)])).status).toBe('failed');
    expect((await check([launch, operation(true, opHash, authority)])).status).toBe('pending');
    expect((await check([launch, operation(true, txHash), operation(true)])).status).toBe('pending');
    expect((await check([operation(true), launch, operation(true, txHash)])).status).toBe('pending');
    expect((await check([operation(true, txHash), launch, operation(true)])).status).toBe('success');
    expect((await check([launch, operation(true), operation(true)])).status).toBe('pending');
    expect((await check([launch])).status).toBe('pending');
  });

  it('uses the public receipt to verify a recovered bundler hash', async () => {
    bundlerClient.getUserOperationReceipt.mockResolvedValue({ receipt: { transactionHash: txHash } });
    publicClient.getTransactionReceipt.mockResolvedValue(bundle);
    expect(await checkLaunch(passkey)).toMatchObject({ status: 'success', txHash });
    expect(createChainClients).toHaveBeenCalledWith(passkey.chainId);
    expect(bundlerClient.getUserOperationReceipt).toHaveBeenCalledWith({ hash: opHash });
    expect(publicClient.getTransactionReceipt).toHaveBeenCalledWith({ hash: txHash });
  });

  it('can recover with just the indexed transaction as a hint, never as proof of inner success', async () => {
    bundlerClient.getUserOperationReceipt.mockRejectedValue(new Error('expired'));
    publicClient.getTransactionReceipt.mockResolvedValueOnce(receipt).mockResolvedValueOnce(bundle);
    expect((await checkLaunch(passkey)).status).toBe('pending');
    expect((await checkLaunch(passkey)).status).toBe('success');
    expect(query).toHaveBeenCalledTimes(2);
  });
});

describe('tab-scoped launch recovery', () => {
  const entries = new Map();
  beforeEach(() => {
    entries.clear();
    vi.stubGlobal('window', { sessionStorage: {
      getItem: key => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
      removeItem: key => entries.delete(key),
    } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('only persists identifiers and never clears a newer submission from an earlier callback', () => {
    expect(saveLaunch({ ...wallet, draft: 'private', signature: 'private', status: 'success' })).toBe(true);
    expect(JSON.parse([...entries.values()][0])).toEqual(wallet);
    expect(loadLaunch(account)).toEqual(wallet);
    expect(loadLaunch(authority)).toBeNull();
    saveLaunch(passkey);
    clearLaunch(wallet);
    expect(loadLaunch(account)).toEqual(passkey);
    clearLaunch(passkey);
    expect(loadLaunch(account)).toBeNull();
  });

  it('ignores untrusted, malformed and blocked storage', () => {
    saveLaunch(wallet);
    const [key] = entries.keys();
    for (const patch of [{ chainId: 42 }, { hash: 'bad' }, { deployerAddress: authority }, { orgName: 'Other' }]) {
      entries.set(key, JSON.stringify({ ...wallet, ...patch }));
      expect(loadLaunch(account)).toBeNull();
    }
    entries.set(key, '{');
    expect(loadLaunch(account)).toBeNull();
    vi.stubGlobal('window', { get sessionStorage() { throw new Error('No storage'); } });
    expect(saveLaunch(wallet)).toBe(false);
    expect(loadLaunch(account)).toBeNull();
    expect(() => clearLaunch(wallet)).not.toThrow();
  });
});
