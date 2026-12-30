import React from 'react';
import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import { usePOContext } from '@/context/POContext';
import { useVotingContext } from '@/context/VotingContext';
import { useOrgName } from '@/hooks/useOrgName';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/components/voting/Voting.module.css';

// The ballot is a small part of the voting guide heading. Keep it inline so
// switching views doesn't wait for another image to download.
export function BallotMark({ className = styles.ballotMark }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 98 60" className={className} fill="white"
      stroke="#18192b" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round">
      <path d="M33 62C34 27 39 8 57 8S81 29 82 62Z" />
      <g fill="#fada76">
        <path d="M35 23C36 11 44 4 57 4S78 12 79 23Z" />
        <path d="M54 14V4Q54 2 56 2H60Q62 2 62 4V14M32 22H82V26H32Z" />
      </g>
      <circle cx="48" cy="38" r="8" />
      <circle cx="68" cy="38" r="8" />
      <g fill="#18192b" stroke="none">
        <circle cx="46" cy="39" r="5.2" />
        <circle cx="66" cy="39" r="5.2" />
      </g>
      <path d="M55 46Q58 49 61 46" />
      <path d="M21 33 40 42 32 59 13 50Z" />
      <path d="m23 44 2 5 7-4" fill="none" stroke="#166351" strokeWidth="2.4" />
      <path d="M5 61 11 52H46L52 61Z" fill="#75e1c5" />
      <path d="M14 56H39" />
    </svg>
  );
}

// The current rules explain new votes. An older proposal can have its own
// frozen weights, restrictions and eligible voters. Never use these defaults
// to infer an individual ballot's power, eligibility or outcome.
export function activeWeights(votingClasses, balanceAsset) {
  const active = (votingClasses || []).filter(cls => Number(cls?.slicePct) > 0);
  // A partial read should never become a made-up ratio via CSS flex scaling.
  if (active.reduce((sum, cls) => sum + Number(cls.slicePct), 0) !== 100) return [];
  return active.map(cls => ({
    ...cls,
    ownBalance: cls.strategy === 'ERC20_BAL' && (!cls.asset || !balanceAsset
      || String(cls.asset).toLowerCase() === String(balanceAsset).toLowerCase()),
  }));
}

export function BindingPrinciple({ classes, tokenLabel }) {
  if (!classes.length) return null;
  const direct = classes.some(c => c.strategy === 'DIRECT');
  const contribution = classes.find(c => c.ownBalance);
  if (classes.length === 1 && direct) return <p>Each eligible voter has equal weight.</p>;
  if (classes.length === 1 && contribution) {
    return <p>Your weight is {contribution.quadratic ? 'based on the square root of' : 'proportional to'} your {tokenLabel} balance.</p>;
  }
  if (classes.length === 2 && direct && contribution) {
    return (
      <p>Eligible members count equally in the membership portion. Your contribution weight is
        {contribution.quadratic ? ' based on the square root of' : ' proportional to'} your {tokenLabel} balance.</p>
    );
  }
  return <p>Each voting group has its own rules for who can participate and how votes count.</p>;
}

export function WeightBar({ classes }) {
  const seen = {};
  const segments = classes.map((cls, index) => {
    const name = cls.strategy === 'DIRECT' ? 'membership'
      : cls.ownBalance ? 'contributions' : cls.strategy === 'ERC20_BAL' ? 'balance' : 'voting group';
    seen[name] = (seen[name] || 0) + 1;
    const repeated = classes.some(other => other !== cls && other.strategy === cls.strategy);
    const color = cls.strategy === 'DIRECT' ? '#8e64de' : '#48aadc';
    return {
      name: repeated ? `${name} ${seen[name]}` : name,
      color: seen[name] === 1 ? color : ['#13815e', '#c16c19', '#b44578'][index % 3],
      percentage: Number(cls.slicePct),
    };
  });

  return (
    <>
      <div className={styles.bar} aria-hidden="true">
        {segments.map(({ percentage, color }, i) => (
          <span key={i} style={{ width: `${percentage}%`, background: color }} />
        ))}
      </div>
      <ul className={styles.legend}>
        {segments.map(({ name, percentage, color }, i) => (
          <li key={i}>
            <span aria-hidden="true" style={{ background: color }} />
            <strong>{percentage}%</strong> {name}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Shared by the dashboard and voting. The dashboard links into the full guide. */
export function DecisionSummary({ href, voteGate, children }) {
  const { votingClasses, loading, error, votingType } = useVotingContext();
  const {
    hybridVotingContractAddress, directDemocracyVotingContractAddress, participationTokenAddress, tokenLabel = DEFAULT_TOKEN_LABEL,
  } = usePOContext();
  const classes = activeWeights(votingClasses, participationTokenAddress);
  const binding = voteGate?.hasBinding ?? Boolean(hybridVotingContractAddress || classes.length);
  const polls = voteGate?.hasPolls ?? Boolean(directDemocracyVotingContractAddress || votingType === 'Direct Democracy');
  return (
    <div className={href ? styles.summary : `${styles.summary} ${styles.guideSummary}`}>
      <header className={styles.sectionTitle}>
        <h2>How we decide</h2>
        {!href && <BallotMark />}
        {href && <Link className={styles.link} href={href}>Voting <FiArrowRight aria-hidden="true" /></Link>}
      </header>
      {binding && (
        <>
          <h3>Binding decisions</h3>
          {!href && <p>A vote can change rules, assign roles or approve spending.</p>}
          {classes.length ? (
            <>
              <WeightBar classes={classes} />
              {!href && <BindingPrinciple classes={classes} tokenLabel={tokenLabel} />}
            </>
          ) : (
            <p role="status">{loading && !error ? 'Loading voting weights…' : 'Binding vote weights are unavailable.'}</p>
          )}
        </>
      )}
      {polls && (href
        ? <p>In polls, each eligible member has one vote.</p>
        : <><h3>Polls</h3><p>Each eligible member has one vote. A poll shows what people prefer without making a change.</p></>
      )}
      {!binding && !polls && (
        <p role="status">{loading && !error ? 'Loading voting rules…' : 'Voting rules are unavailable.'}</p>
      )}
      {children}
    </div>
  );
}

export default function HowWeDecide() {
  const org = useOrgName();
  return <DecisionSummary href={orgUrl(org, 'voting')} />;
}
