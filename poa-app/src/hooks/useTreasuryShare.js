/** Fiat estimates are host display policy; raw units stay exact until final display conversion. */
import { useState, useEffect, useCallback, useRef } from 'react';
import { useQuery } from '@apollo/client';
import { requireRawUint, sumRawAssetAmounts } from '@poa-box/core/amounts';
import { ERC20Abi } from '@poa-box/core/abis/ERC20';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useAuth } from '@/context/authState';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';
import { buildUserScope } from '@/lib/user/userScope';
import { getBountyTokenOptions } from '@/util/tokens';
import { formatTokenAmount } from '@/util/formatToken';
import { useSubgraphClient } from '@/util/apolloClient';
import { FETCH_TREASURY_DATA, FETCH_USER_DATA_NEW } from '@/util/queries';
import { createPublicClientForChain } from '@/services/web3/utils/publicChainClient';

function stableTotalRaw(balances) {
  return sumRawAssetAmounts(balances).reduce((sum, total) =>
    sum + BigInt(total.rawAmount) * 10n ** BigInt(18 - total.asset.decimals), 0n);
}

function estimate(stableRaw, userBalanceRaw, totalSupplyRaw) {
  const user = BigInt(requireRawUint(userBalanceRaw)), supply = BigInt(requireRawUint(totalSupplyRaw));
  if (user > supply) throw new Error('Participation snapshot inconsistent');
  const ratioRaw = supply > 0n ? user * 10n ** 18n / supply : 0n;
  const shareRaw = supply > 0n ? stableRaw * user / supply : 0n;
  return { treasuryShareRaw: shareRaw.toString(), treasuryShare: Number(shareRaw) / 1e18,
    userSharePct: Number(ratioRaw) / 1e18, userPtBalance: formatTokenAmount(user.toString(), 18), totalPtSupply: formatTokenAmount(supply.toString(), 18) };
}

function publicBalance(stableRaw) {
  return { stableTotalRaw: stableRaw.toString(), stableTotal: Number(stableRaw) / 1e18 };
}

export function calculateTreasuryShare({ balances, userBalanceRaw, totalSupplyRaw }) {
  const stableRaw = stableTotalRaw(balances);
  return { ...publicBalance(stableRaw), ...estimate(stableRaw, userBalanceRaw, totalSupplyRaw) };
}

// Match every configured asset, including explicit zeroes. A missing read or
// duplicate must never make a partial balance look like the full treasury.
function stableAmounts(rows, chainId) {
  const expected = getBountyTokenOptions(chainId).filter(token => token.isStable);
  const stable = rows.filter(row => row.isStable);
  if (!expected.length || stable.length !== expected.length) throw new Error('Incomplete treasury balances');
  return expected.map(({ address, decimals }) => {
    const row = stable.find(entry => entry.address.toLowerCase() === address.toLowerCase());
    if (row?.decimals !== decimals || row.balance == null) throw new Error('Treasury balance unavailable');
    return { asset: { chainId, address: address.toLowerCase(), decimals }, rawAmount: row.balance };
  });
}

export function useTreasuryShare({ ledgerBalances, ledgerLoading = false } = {}) {
  const { orgId, subgraphUrl, paymentManagerAddress, orgChainId, hideTreasury } = usePOContext();
  const { isAccountReady } = useUserContext();
  const { accountAddress, isAuthHydrated } = useAuth();
  const client = useSubgraphClient(subgraphUrl);
  // Match UserContext's cache key. Its display projection substitutes zero for
  // missing balances, so use the unmodified query result for this estimate.
  const orgUserID = buildUserScope(orgId, accountAddress);
  const accountPending = isAuthHydrated === false || isAccountReady === false;
  const skip = hideTreasury || !subgraphUrl || !orgUserID || accountPending;
  const supply = useQuery(FETCH_TREASURY_DATA, { client, variables: { orgId }, skip, fetchPolicy: 'cache-first' });
  const member = useQuery(FETCH_USER_DATA_NEW, { client, variables: { orgUserID, userAddress: accountAddress?.toLowerCase() },
    skip, fetchPolicy: 'cache-first' });

  // Treasury already reads all holdings at a single block. Only the profile
  // view, which has no ledger, needs to fetch and refresh these balances here.
  const fromLedger = ledgerBalances !== undefined;
  const [state, setState] = useState({ scope: null, balances: null, loading: false, error: null });
  const generation = useRef(0);
  const scopeKey = [orgId, subgraphUrl, orgChainId, paymentManagerAddress, hideTreasury, fromLedger].join(':');
  const scopeRef = useRef(scopeKey);
  scopeRef.current = scopeKey;
  const fetchBalances = useCallback(async () => {
    const request = ++generation.current;
    if (fromLedger || hideTreasury || !paymentManagerAddress || !orgChainId) return;
    const current = () => generation.current === request && scopeRef.current === scopeKey;
    setState({ scope: scopeKey, balances: null, loading: true, error: null });
    try {
      const tokens = getBountyTokenOptions(orgChainId).filter(t => t.isStable);
      const rpc = createPublicClientForChain(orgChainId);
      if (!rpc) throw new Error('Treasury balances unavailable');
      const blockNumber = await rpc.getBlockNumber();
      const balances = await Promise.all(tokens.map(async token => ({
        ...token,
        balance: String(await rpc.readContract({ address: token.address.toLowerCase(), abi: ERC20Abi,
          functionName: 'balanceOf', args: [paymentManagerAddress.toLowerCase()], blockNumber })),
      })));
      if (current()) setState({ scope: scopeKey, balances, loading: false, error: null });
    } catch (error) { if (current()) setState({ scope: scopeKey, balances: null, loading: false, error }); }
  }, [fromLedger, hideTreasury, orgChainId, paymentManagerAddress, scopeKey]);
  useEffect(() => { const sequence = generation; fetchBalances(); return () => { sequence.current++; }; }, [fetchBalances]);
  useRefreshSubscription(RefreshEvent.TREASURY_DEPOSITED, fetchBalances, [fetchBalances]);

  const empty = { treasuryShare: null, stableTotal: null, userSharePct: null, userPtBalance: null,
    totalPtSupply: null, isLoading: false, shareLoading: false, isHidden: !!hideTreasury };
  if (hideTreasury) return empty;
  if (!fromLedger && (!paymentManagerAddress || !orgChainId)) return empty;
  const loading = fromLedger ? ledgerLoading : state.scope !== scopeKey || state.loading;
  if (loading) return { ...empty, isLoading: true, shareLoading: true };
  if (!fromLedger && state.error) return { ...empty, error: state.error };

  let stableRaw;
  try {
    stableRaw = stableTotalRaw(stableAmounts(fromLedger ? ledgerBalances : state.balances, orgChainId));
  } catch (error) { return { ...empty, error }; }

  // A missing membership or incomplete personal snapshot says nothing about
  // the public balance. Never infer an anonymous member's share as zero.
  const known = { ...empty, ...publicBalance(stableRaw) };
  if (accountPending || (!skip && (supply.loading || member.loading))) {
    return { ...known, shareLoading: true, isLoading: !fromLedger };
  }
  const org = supply.data?.organization, user = member.data?.user;
  if (skip || supply.error || member.error || org?.id?.toLowerCase() !== orgId.toLowerCase()
    || user?.id?.toLowerCase() !== orgUserID.toLowerCase() || user?.address?.toLowerCase() !== accountAddress.toLowerCase()) return known;
  try {
    return { ...known, ...estimate(stableRaw, user.participationTokenBalance, org.participationToken?.totalSupply) };
  } catch { return known; }
}
export default useTreasuryShare;
