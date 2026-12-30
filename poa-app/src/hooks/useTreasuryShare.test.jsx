import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { useTreasuryShare } from '@/hooks/useTreasuryShare';
import { readTreasuryBalances } from '@/services/web3/domain/treasuryBalances';
import { useTreasuryWarmup } from '@/hooks/useTreasuryReadQueries';

const fixture = vi.hoisted(() => ({
  client: { query: vi.fn() }, useQuery: vi.fn(), rpc: vi.fn(), auth: {}, po: {},
}));
vi.mock('@apollo/client', async original => ({ ...await original(), useQuery: fixture.useQuery }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => fixture.po }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ isAccountReady: fixture.auth.isAuthHydrated }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => fixture.auth }));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: {}, useRefreshSubscription: (_, action) => { fixture.refresh = action; } }));
vi.mock('@/util/queries', () => ({ FETCH_TREASURY_DATA: 'treasury', FETCH_USER_DATA_NEW: 'user' }));
vi.mock('@/util/passkeyQueries', () => ({ FETCH_GAS_POOL_DATA: 'fees' }));
vi.mock('@/util/apolloClient', () => ({ useSubgraphClient: () => fixture.client }));
vi.mock('@/services/web3/utils/publicChainClient', () => ({ createPublicClientForChain: fixture.rpc }));
vi.mock('@/util/tokens', () => ({ getBountyTokenOptions: () => fixture.tokens }));

const ORG = '0x' + '1'.repeat(64), ADDRESS = '0x' + 'A'.repeat(40), MANAGER = '0x' + '2'.repeat(40);
const EXECUTOR = '0x' + 'b'.repeat(40);
const USER_ID = ORG + '-' + ADDRESS.toLowerCase();
const tokens = [
  { address: '0x' + '3'.repeat(40), isStable: true, decimals: 18 },
  { address: '0x' + '4'.repeat(40), isStable: true, decimals: 6 },
  { address: '0x' + '5'.repeat(40), isStable: false, decimals: 18 },
];
const rows = [
  { ...tokens[0], balance: '70000000000000000' },
  { ...tokens[1], balance: '0' },
  { address: '0x' + '0'.repeat(40), isStable: true, decimals: 18, balance: '0' },
  { ...tokens[2], balance: '1000000000000000000' },
];
let host, result;
function Reader(props) {
  const value = useTreasuryShare(props);
  React.useEffect(() => { result = value; }, [value]);
  return null;
}
function Warmup() {
  useTreasuryWarmup(fixture.po);
  return null;
}

beforeEach(() => {
  vi.clearAllMocks();
  host = createParityHost();
  fixture.po = { orgId: ORG, subgraphUrl: 'https://index.invalid', orgChainId: 100, executorContractAddress: EXECUTOR, paymentManagerAddress: MANAGER };
  fixture.auth = { accountAddress: ADDRESS, isAuthHydrated: true };
  fixture.tokens = tokens;
  fixture.org = { id: ORG, participationToken: { totalSupply: '50000000000000000000' } };
  fixture.member = { data: { user: { id: USER_ID, address: ADDRESS.toLowerCase(), participationTokenBalance: '13000000000000000000' } } };
  fixture.useQuery.mockImplementation((document, options) => {
    if (options.skip) return {};
    return document === 'user' ? fixture.member : { data: { organization: fixture.org } };
  });
});
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

describe('Treasury public balance and personal estimate', () => {
  it('adds only configured dollar rewards to the headline and isolates failed reads from both estimates', async () => {
    fixture.po.taskManagerContractAddress = ADDRESS;
    const rpc = { getBlockNumber: async () => 42n,
      getBalance: async ({ address }) => address === EXECUTOR ? 20n * 10n ** 18n : 0n,
      readContract: async ({ address, args }) => {
        if (address === tokens[2].address) return 100n * 10n ** 18n;
        return address === tokens[1].address && args[0] === ADDRESS.toLowerCase() ? 15000000n : 0n;
      } };
    fixture.rpc.mockReturnValue(rpc);
    const { balances, pool } = await readTreasuryBalances({ chainId: fixture.po.orgChainId,
      executor: EXECUTOR, payments: MANAGER, taskManager: ADDRESS });
    await host.render(<Reader ledgerBalances={balances} ledgerPool={[...pool, { ...pool[1], address: MANAGER }]} />);
    expect(result).toMatchObject({ combinedTotal: 35, stableTotal: 20, treasuryShare: 5.2 });
    for (const ledgerPool of [[], [pool[0], { ...pool[1], balance: null }], [...pool, pool[1]]]) {
      await host.render(<Reader ledgerBalances={balances} ledgerPool={ledgerPool} />);
      expect(result).toMatchObject({ combinedTotal: null, stableTotal: 20, treasuryShare: 5.2 });
      expect(result.error).toBeUndefined();
    }
    await host.render(<Reader />);
    expect(result).toMatchObject({ stableTotal: 20, treasuryShare: 5.2 });
  });

  it('uses the real membership query key and reuses the ledger, including after refresh', async () => {
    await host.render(<Reader ledgerBalances={rows} />);
    expect(fixture.useQuery).toHaveBeenCalledWith('user', {
      variables: { orgUserID: USER_ID, userAddress: ADDRESS.toLowerCase() }, client: fixture.client, skip: false, fetchPolicy: 'cache-first',
    });
    expect(result).toMatchObject({ stableTotal: 0.07, userSharePct: 0.26, userPtBalance: '13',
      totalPtSupply: '50', treasuryShareRaw: '18200000000000000', isLoading: false });
    await fixture.refresh();
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it('keeps a known balance public during hydration, sign-out and account changes', async () => {
    fixture.auth.isAuthHydrated = false;
    await host.render(<Reader ledgerBalances={rows} />);
    expect(result).toMatchObject({ stableTotal: 0.07, treasuryShare: null, shareLoading: true, isLoading: false });
    fixture.auth = { isAuthHydrated: true, accountAddress: null };
    await host.render(<Reader ledgerBalances={rows} />);
    expect(result).toMatchObject({ stableTotal: 0.07, treasuryShare: null, shareLoading: false });
    fixture.auth.accountAddress = '0x' + 'b'.repeat(40);
    await host.render(<Reader ledgerBalances={rows} />);
    expect(result).toMatchObject({ stableTotal: 0.07, treasuryShare: null, userPtBalance: null });
  });

  it.each(['unavailable', 'missing', 'malformed', 'stale', 'inconsistent'])('withholds only the estimate for %s membership data', async problem => {
    if (problem === 'unavailable') fixture.member.error = new Error('Unavailable');
    if (problem === 'missing') fixture.member.data.user = null;
    if (problem === 'malformed') fixture.member.data.user.participationTokenBalance = null;
    if (problem === 'stale') fixture.member.data.user.id = 'another-org';
    if (problem === 'inconsistent') fixture.org.participationToken.totalSupply = '1';
    await host.render(<Reader ledgerBalances={rows} />);
    expect(result).toMatchObject({ stableTotal: 0.07, treasuryShare: null, userSharePct: null, isLoading: false });
    expect(result.error).toBeUndefined();
  });

  it('never reports a partial, duplicate or unverified stablecoin read as a total', async () => {
    await host.render(<Reader ledgerBalances={[]} ledgerLoading />);
    expect(result).toMatchObject({ stableTotal: null, isLoading: true });
    for (const ledgerBalances of [[], rows.slice(0, 2), [rows[0], rows[0], rows[2]],
      [rows[0], { ...rows[1], balance: null }, rows[2]], [rows[0], { ...rows[1], decimals: 18 }, rows[2]]]) {
      await host.render(<Reader ledgerBalances={ledgerBalances} />);
      expect(result).toMatchObject({ stableTotal: null, treasuryShare: null, isLoading: false });
      expect(result.error).toBeTruthy();
    }
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it('still reads profile balances at one pinned block, except for hidden treasuries', async () => {
    const rpc = { getBlockNumber: vi.fn(async () => 42n),
      getBalance: vi.fn(async ({ address }) => address === EXECUTOR ? 32001000000000000000n : 0n),
      readContract: vi.fn(async ({ address, args }) =>
        address === tokens[0].address && args[0] === EXECUTOR ? 9000000000000000000n : 0n) };
    fixture.rpc.mockReturnValue(rpc);
    fixture.po.hideTreasury = true;
    await host.render(<Reader />);
    expect(result).toMatchObject({ isHidden: true, stableTotal: null });
    expect(fixture.rpc).not.toHaveBeenCalled();
    fixture.po.hideTreasury = false;
    await host.render(<Reader />);
    expect(rpc.getBlockNumber).toHaveBeenCalledOnce();
    expect(rpc.readContract).toHaveBeenCalledTimes(6);
    expect(rpc.getBalance).toHaveBeenCalledTimes(2);
    for (const address of [EXECUTOR, MANAGER]) {
      expect(rpc.getBalance).toHaveBeenCalledWith({ blockNumber: 42n, address });
      for (const token of tokens) expect(rpc.readContract).toHaveBeenCalledWith(
        expect.objectContaining({ address: token.address, blockNumber: 42n, args: [address] }));
    }
    expect(result).toMatchObject({ stableTotal: 41.001, treasuryShareRaw: '10660260000000000000', isLoading: false });
  });

  it('sums both accounts, keeps task funds separate and excludes ETH from dollars', async () => {
    const rpc = { getBlockNumber: async () => 7n, getBalance: async () => 10n ** 18n,
      readContract: vi.fn(async ({ args }) => args[0] === MANAGER ? 3n : args[0] === EXECUTOR ? 2n : 99n) };
    fixture.rpc.mockReturnValue(rpc);
    fixture.po.orgChainId = 42161;
    const { balances, pool } = await readTreasuryBalances({ chainId: 42161, executor: EXECUTOR,
      payments: MANAGER, taskManager: ADDRESS });
    expect(balances[0]).toMatchObject({ symbol: 'ETH', balance: '2000000000000000000', isStable: false });
    expect(balances[1].balance).toBe('5');
    expect(pool.map(t => t.balance)).toEqual(['99', '99', '99']);
    await host.render(<Reader ledgerBalances={balances} />);
    expect(result.stableTotalRaw).toBe('5000000000005');
  });

  it('deduplicates accounts and rejects late reads from a previous executor', async () => {
    let resolve;
    const pending = new Promise(done => { resolve = done; });
    const rpc = { getBlockNumber: async () => 7n, getBalance: vi.fn(async ({ address }) =>
      address === EXECUTOR ? pending : 1n), readContract: vi.fn(async () => 0n) };
    fixture.rpc.mockReturnValue(rpc);
    await host.render(<Reader />);
    expect(result.isLoading).toBe(true);
    fixture.po.executorContractAddress = ADDRESS;
    fixture.po.paymentManagerAddress = ADDRESS.toLowerCase();
    await host.render(<Reader />);
    expect(rpc.getBalance).toHaveBeenCalledTimes(3);
    expect(result.stableTotalRaw).toBe('1');
    await React.act(async () => resolve(10n));
    expect(result.stableTotalRaw).toBe('1');
  });

  it('keeps other currencies visible but withholds incomplete stable totals', async () => {
    fixture.rpc.mockReturnValue({ getBlockNumber: async () => 7n, readContract: async () => 2n,
      getBalance: async ({ address }) => {
        if (address === MANAGER) throw new Error('Unavailable');
        return 3n;
      } });
    const { balances } = await readTreasuryBalances({ chainId: 100, executor: EXECUTOR, payments: MANAGER });
    expect(balances[0].balance).toBeNull();
    expect(balances[1].balance).toBe('4');
    await host.render(<Reader ledgerBalances={balances} />);
    expect(result).toMatchObject({ stableTotal: null, treasuryShare: null });
  });

  it('warms both cache entries without starting a second set of pinned history reads', async () => {
    await host.render(<Warmup />);
    for (const query of ['treasury', 'fees']) {
      expect(fixture.useQuery).toHaveBeenCalledWith(query, { client: fixture.client, variables: { orgId: ORG }, skip: false, fetchPolicy: 'cache-first' });
    }
    expect(fixture.client.query).not.toHaveBeenCalled();
  });
});
