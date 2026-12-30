import React from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { useTreasuryShare } from '@/hooks/useTreasuryShare';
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
const USER_ID = ORG + '-' + ADDRESS.toLowerCase();
const tokens = [
  { address: '0x' + '3'.repeat(40), isStable: true, decimals: 18 },
  { address: '0x' + '4'.repeat(40), isStable: true, decimals: 6 },
  { address: '0x' + '5'.repeat(40), isStable: false, decimals: 18 },
];
const rows = [
  { ...tokens[0], balance: '70000000000000000' },
  { ...tokens[1], balance: '0' },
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
  fixture.po = { orgId: ORG, subgraphUrl: 'https://index.invalid', orgChainId: 100, paymentManagerAddress: MANAGER };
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
    for (const ledgerBalances of [[], [rows[0]], [rows[0], rows[0]], [rows[0], { ...rows[1], balance: null }],
      [rows[0], { ...rows[1], decimals: 18 }]]) {
      await host.render(<Reader ledgerBalances={ledgerBalances} />);
      expect(result).toMatchObject({ stableTotal: null, treasuryShare: null, isLoading: false });
      expect(result.error).toBeTruthy();
    }
    expect(fixture.rpc).not.toHaveBeenCalled();
  });

  it('still reads profile balances at one pinned block, except for hidden treasuries', async () => {
    const rpc = { getBlockNumber: vi.fn(async () => 42n), readContract: vi.fn(async ({ address }) =>
      BigInt(rows.find(row => row.address === address).balance)) };
    fixture.rpc.mockReturnValue(rpc);
    fixture.po.hideTreasury = true;
    await host.render(<Reader />);
    expect(result).toMatchObject({ isHidden: true, stableTotal: null });
    expect(fixture.rpc).not.toHaveBeenCalled();
    fixture.po.hideTreasury = false;
    await host.render(<Reader />);
    expect(rpc.getBlockNumber).toHaveBeenCalledOnce();
    expect(rpc.readContract).toHaveBeenCalledTimes(2);
    rpc.readContract.mock.calls.forEach(([call]) => expect(call).toMatchObject({ blockNumber: 42n, args: [MANAGER] }));
    expect(result).toMatchObject({ stableTotal: 0.07, treasuryShareRaw: '18200000000000000', isLoading: false });
  });

  it('warms both cache entries without starting a second set of pinned history reads', async () => {
    await host.render(<Warmup />);
    for (const query of ['treasury', 'fees']) {
      expect(fixture.useQuery).toHaveBeenCalledWith(query, { client: fixture.client, variables: { orgId: ORG }, skip: false, fetchPolicy: 'cache-first' });
    }
    expect(fixture.client.query).not.toHaveBeenCalled();
  });
});
