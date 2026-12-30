import React, { useState } from 'react';
import { Skeleton } from '@chakra-ui/react';
import { FiChevronDown } from 'react-icons/fi';
import { useVotingPower } from '@/hooks/useVotingPower';
import { useTreasuryShare } from '@/hooks/useTreasuryShare';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/profileHub/Participation.module.css';

const numberFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const currencyFormat = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

function ContributionStat({ label, value, isLoading }) {
  const available = value != null && value !== '' && Number.isFinite(Number(value));
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {isLoading ? <Skeleton height="30px" width="60%" /> :
          available ? numberFormat.format(Number(value)) : <span aria-label="Unavailable">—</span>}
      </dd>
    </div>
  );
}

function VotingEstimate() {
  const { isHybrid, isLoading, totalSharePct, classBreakdown, breakdownStatus, status } = useVotingPower();
  const available = breakdownStatus === 'ready' && status === 'ready' && (!isHybrid || Number.isFinite(totalSharePct));
  const approximate = classBreakdown?.some(entry => entry.approximate);
  let value = status === 'not_member' ? 'Membership needed' : 'Unavailable';
  if (isLoading) value = 'Loading…';
  else if (available) {
    const percent = totalSharePct > 0 && totalSharePct < 0.01 ? '<0.01' : numberFormat.format(totalSharePct);
    value = isHybrid ? `${approximate ? '≈ ' : ''}${percent}%` : 'Equal vote';
  }
  return (
    <div className={styles.estimate}>
      <div>Your voice in decisions <strong>{value}</strong></div>
      {available && !isLoading && <p>{isHybrid
        ? 'Estimated from current participation and voting rules. Your influence can vary by decision.'
        : 'Each eligible member has an equal vote.'}</p>}
    </div>
  );
}

function TreasuryEstimate() {
  const { treasuryShare, isLoading, shareLoading, isHidden } = useTreasuryShare();
  const { paymentManagerAddress, orgChainId } = usePOContext();
  if (isHidden) return null;
  const available = paymentManagerAddress && orgChainId && Number.isFinite(treasuryShare);
  let value = 'Unavailable';
  if (isLoading || shareLoading) value = 'Loading…';
  else if (available) value = treasuryShare > 0 && treasuryShare < 0.01 ? '<$0.01' : `≈ ${currencyFormat.format(treasuryShare)}`;
  return (
    <div className={styles.estimate}>
      <div>Treasury estimate <strong>{value}</strong></div>
      {available && !isLoading && !shareLoading && (
        <p>Your share of the treasury’s dollar-pegged funds. Members vote on payouts before you can claim any money.</p>
      )}
    </div>
  );
}

/** Balances are already converted to display units by UserContext. */
export function TokenActivityCard({ ptBalance, tasksCompleted, totalVotes, isLoading = false, children }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL, hideTreasury } = usePOContext();
  const [visited, setVisited] = useState(false);

  return (
    <section aria-labelledby="profile-contribution-heading">
      <div className={styles.heading}>
        <h2 id="profile-contribution-heading">Your contribution</h2>
      </div>
      <dl className={styles.stats}>
        <ContributionStat label={`${tokenLabel} balance`} value={ptBalance} isLoading={isLoading} />
        <ContributionStat label="Tasks done" value={tasksCompleted} isLoading={isLoading} />
        <ContributionStat label="Votes cast" value={totalVotes} isLoading={isLoading} />
      </dl>
      {children}
      <details className={styles.details} onToggle={event => { if (event.currentTarget.open) setVisited(true); }}>
        <summary>Participation details <FiChevronDown aria-hidden /></summary>
        {/* Defer account and treasury reads until opened, then keep the estimates warm. */}
        {visited && <VotingEstimate />}
        {visited && !hideTreasury && <TreasuryEstimate />}
      </details>
    </section>
  );
}

export default TokenActivityCard;
