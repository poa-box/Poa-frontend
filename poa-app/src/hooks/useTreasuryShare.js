/** Fiat estimates are host display policy; raw units stay exact until final display conversion. */
import { useQuery } from '@apollo/client';
import { requireRawUint, sumRawAssetAmounts } from '@poa-box/core/amounts';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useAuth } from '@/context/authState';
import { buildUserScope } from '@/lib/user/userScope';
import { formatTokenAmount } from '@/util/formatToken';
import { useSubgraphClient } from '@/util/apolloClient';
import { FETCH_TREASURY_DATA, FETCH_USER_DATA_NEW } from '@/util/queries';
import { useTreasuryBalances } from '@/hooks/useTreasuryBalances';
import { treasuryAccounts, treasuryCurrencies } from '@/services/web3/domain/treasuryBalances';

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
function stableAmounts(rows, chainId, expected) {
  return expected.map(({ address, decimals }) => {
    const matches = rows.filter(entry => entry.address.toLowerCase() === address.toLowerCase());
    const [row] = matches;
    if (matches.length !== 1 || !row.isStable) throw new Error('Incomplete treasury balances');
    if (row.decimals !== decimals || row.balance == null) throw new Error('Treasury balance unavailable');
    return { asset: { chainId, address: address.toLowerCase(), decimals }, rawAmount: row.balance };
  });
}

export function useTreasuryShare({ ledgerBalances, ledgerPool = [], ledgerLoading = false } = {}) {
  const { orgId, subgraphUrl, orgChainId, hideTreasury, taskManagerContractAddress, executorContractAddress, paymentManagerAddress } = usePOContext();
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
  const state = useTreasuryBalances({ enabled: !fromLedger });

  const empty = { treasuryShare: null, stableTotal: null, combinedTotal: null, userSharePct: null, userPtBalance: null,
    totalPtSupply: null, isLoading: false, shareLoading: false, isHidden: !!hideTreasury };
  if (hideTreasury) return empty;
  if (!fromLedger && state.unavailable) return empty;
  const loading = fromLedger ? ledgerLoading : state.loading;
  if (loading) return { ...empty, isLoading: true, shareLoading: true };
  if (!fromLedger && state.error) return { ...empty, error: state.error };

  const currencies = treasuryCurrencies(orgChainId).filter(token => token.isStable);
  let stableRaw;
  try {
    if (!currencies.length) throw new Error('No configured dollar assets');
    stableRaw = stableTotalRaw(stableAmounts(fromLedger ? ledgerBalances : state.balances, orgChainId, currencies));
  } catch (error) { return { ...empty, error }; }

  // Only the public headline includes task rewards. The pool holds configured
  // reward assets, never native currency or unconfigured historical assets.
  let combinedTotal = null;
  if (fromLedger) {
    const separatePool = taskManagerContractAddress && !treasuryAccounts(executorContractAddress, paymentManagerAddress)
      .some(account => account.address === taskManagerContractAddress.toLowerCase());
    try {
      const rewards = separatePool ? currencies.filter(token => !token.isNative) : [];
      const rewardsRaw = rewards.length ? stableTotalRaw(stableAmounts(ledgerPool, orgChainId, rewards)) : 0n;
      combinedTotal = Number(stableRaw + rewardsRaw) / 1e18;
    } catch {
      // Keep the treasury-only estimate available while the headline offers retry.
    }
  }

  // A missing membership or incomplete personal snapshot says nothing about
  // the public balance. Never infer an anonymous member's share as zero.
  const known = { ...empty, ...publicBalance(stableRaw), combinedTotal };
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
