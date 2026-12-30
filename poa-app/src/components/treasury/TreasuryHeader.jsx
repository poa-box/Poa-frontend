import React from 'react';
import NextLink from 'next/link';
import { Skeleton, Tooltip } from '@chakra-ui/react';
import { FiArrowDown, FiArrowDownLeft, FiExternalLink, FiInfo, FiPlus, FiUsers } from 'react-icons/fi';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useTreasuryShare } from '@/hooks/useTreasuryShare';
import { getNetworkByChainId } from '@/config/networks';
import { treasuryAccounts, treasuryCurrencies } from '@/services/web3/domain/treasuryBalances';
import { orgUrl } from '@/util/orgUrl';
import TreasuryMark from '@/components/treasury/TreasuryMark';
import styles from '@/components/treasury/Treasury.module.css';

const formatPct = fraction => {
  const pct = fraction * 100;
  if (pct > 0 && pct < .01) return '<0.01%';
  return `${Number(pct.toFixed(pct < 10 ? 2 : 1))}%`;
};

function Money({ amount }) {
  if (amount > 0 && amount < 0.01) return <span className={styles.amount}>&lt;$0.01</span>;
  return (
    <span className={styles.amount}>
      {amount > 0 && <span aria-label="Approximately">≈ </span>}
      {Number(amount).toLocaleString('en-US', { style: 'currency', currency: 'USD' })}
    </span>
  );
}

export default function TreasuryHeader({
  memberCount, activeDistributionCount, isAdmin, onCreateDistribution, onDeposit,
  onClaimScroll, otherHoldings = [], ledgerBalances, ledgerPool, ledgerLoading, onRetry,
}) {
  const { orgChainId, executorContractAddress, paymentManagerAddress, taskManagerContractAddress, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const orgName = useOrgName();
  const { address, isAccountReady, userDataLoading, userData } = useUserContext();
  const {
    treasuryShare, combinedTotal, userSharePct, userPtBalance, totalPtSupply,
    isLoading, shareLoading, error,
  } = useTreasuryShare({ ledgerBalances, ledgerPool, ledgerLoading });
  const explorer = getNetworkByChainId(orgChainId)?.blockExplorer;
  const accounts = treasuryAccounts(executorContractAddress, paymentManagerAddress);
  const rewardsAddress = taskManagerContractAddress?.toLowerCase();
  if (rewardsAddress && !accounts.some(account => account.address === rewardsAddress)) {
    accounts.push({ address: rewardsAddress, label: 'task rewards' });
  }
  const stableSymbols = treasuryCurrencies(orgChainId).filter(t => t.isStable).map(t => t.symbol).join(', ');
  const hasZeroBalance = userData?.participationTokenBalanceWei === '0' &&
    (userPtBalance === '0' || userPtBalance === 0) && userSharePct === 0;
  const knownShare = address && !error && treasuryShare != null && userPtBalance != null && totalPtSupply != null;

  return (
    <>
      <header className={styles.header}>
        <h1>Treasury</h1>
        <div className={styles.actions}>
          {onDeposit && (
            <button type="button" className={isAdmin ? styles.secondary : styles.primary} onClick={onDeposit}>
              <FiArrowDownLeft aria-hidden />Deposit
            </button>
          )}
          {isAdmin && (
            <button type="button" className={styles.primary} onClick={onCreateDistribution}>
              <FiPlus aria-hidden />Propose a payout
            </button>
          )}
        </div>
      </header>
      <div className={styles.summary}>
        <section className={styles.balance}>
          <div className={styles.balanceText}>
            <h2>Treasury funds + task rewards</h2>
            {isLoading ? <Skeleton height="56px" maxW="210px" borderRadius="md" my={2} /> :
              error || combinedTotal == null ? (
                <p role="status">Total unavailable.{' '}
                  {onRetry && <button className={styles.link} type="button" onClick={onRetry}>Try again</button>}
                </p>
              ) : <Money amount={combinedTotal} />}
            {stableSymbols && <p>Counts {stableSymbols} at about $1 each.</p>}
            {otherHoldings.length > 0 && (
              <p>We also hold {otherHoldings.map(t => `${t.amount} ${t.symbol}`).join(', ')}. Variable prices are excluded from this estimate.</p>
            )}
            <div className={styles.meta}>
              {memberCount != null && <span><FiUsers aria-hidden />{memberCount} {Number(memberCount) === 1 ? 'member' : 'members'}</span>}
              {explorer && accounts.length > 0 && (
                <details className={styles.accounts}>
                  <summary>Verify balances</summary>
                  {accounts.map(({ address, label }) => (
                    <a key={address} href={`${explorer}/address/${address}`} target="_blank" rel="noopener noreferrer" className={styles.link}>
                      Verify {label} account <FiExternalLink aria-hidden />
                    </a>
                  ))}
                </details>
              )}
            </div>
          </div>
          <TreasuryMark className={styles.mark} />
        </section>
        <section className={styles.personal}>
          <div className={styles.label}>
            <h2>Your estimated share</h2>
            <Tooltip placement="top" hasArrow label={`We multiply the dollar value of treasury funds by the percentage of all ${tokenLabel} you hold. Task rewards are excluded.`}>
              <button type="button" aria-label="How your share is estimated"><FiInfo aria-hidden /></button>
            </Tooltip>
          </div>
          {isAccountReady === false || userDataLoading || isLoading || shareLoading ? (
            <Skeleton height="38px" maxW="160px" my={2} borderRadius="md" />
          ) : !address ? (
            <p>Members vote on payouts. Sign in to see your estimated share and check for payouts.</p>
          ) : knownShare && userSharePct > 0 ? (
            <>
              <Money amount={treasuryShare} />
              <p>You hold <strong>{userPtBalance} of {totalPtSupply} {tokenLabel}</strong> ({formatPct(userSharePct)}).</p>
              <p>Members vote on payouts. This estimate is not guaranteed. Each funded payout shows what you can claim.</p>
            </>
          ) : knownShare && hasZeroBalance ? (
            <>
              <h3>No {tokenLabel} yet</h3>
              <p>Complete tasks to earn {tokenLabel}.</p>
              <NextLink href={orgUrl(orgName, 'tasks')} className={styles.link}>Browse tasks</NextLink>
            </>
          ) : <p>Your estimated share is unavailable.</p>}
          {activeDistributionCount > 0 && (
            <button className={styles.link} type="button" onClick={onClaimScroll}>Check open payouts <FiArrowDown aria-hidden /></button>
          )}
        </section>
      </div>
    </>
  );
}
