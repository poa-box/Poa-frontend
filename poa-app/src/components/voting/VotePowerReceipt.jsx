import React from 'react';
import { Skeleton } from '@chakra-ui/react';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { formatExactAmount } from '@/util/formatToken';
import { useVotingPower } from '@/hooks/useVotingPower';
import { useRoleNames } from '@/hooks/useRoleNames';
import { useUserContext } from '@/context/UserContext';
import { usePOContext } from '@/context/POContext';
import {
  classLabel, minimumBalanceLabel, ineligibleCopy, BLENDED_EXPLAINER,
} from '@/config/votingVocabularyCore';
import styles from '@/components/voting/Ballot.module.css';

function normalizeHatId(id) {
  const str = String(id ?? '').trim();
  if (!str) return '';
  try {
    return BigInt(str).toString();
  } catch {
    return str.toLowerCase();
  }
}

const pct = n => `${Number(n).toFixed(1)}%`;

function standingText(entry, tokenLabel) {
  if (!entry.eligible) {
    return ineligibleCopy(entry.ineligibleReason, {
      tokenLabel, minLabel: minimumBalanceLabel(entry.minBalance, tokenLabel),
    });
  }
  if (entry.shareKnown === false) return 'Your voting share is still being checked.';
  const share = pct(entry.contributionToTotalPct);
  if (entry.strategy === 'DIRECT' && entry._holders) {
    return `1 of ${entry.approximate ? 'about ' : ''}${entry._holders} equal votes → ${share} of the total`;
  }
  if (!Number.isFinite(entry.userRawPower) || entry.strategy === 'DIRECT') return `${share} of the total`;
  const raw = entry.userRawPower.toLocaleString('en-US', { maximumSignificantDigits: 12 });
  return `${raw} ${entry.quadratic ? 'voting weight' : tokenLabel} → ${share} of the total`;
}

// Organization estimates belong in the guide. Never use them for a specific
// proposal, which may have different rules, weights or eligible roles.
function OrganizationEstimate({ breakdown, headline, compact, hideExplainer }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const rows = (
    <>
      {breakdown.map(entry => (
        <div className={styles.weight} key={entry.classIndex}>
          <strong>{entry.slicePct}%</strong>
          <div>
            <b>{classLabel(entry, entry.roleNames, tokenLabel)}</b>
            <div className={styles.note}>{standingText(entry, tokenLabel)}</div>
          </div>
        </div>
      ))}
      {!hideExplainer && (
        <details className={styles.disclosure}>
          <summary>How blended voting works</summary>
          {BLENDED_EXPLAINER}
          {breakdown.map(entry => (
            <div key={entry.classIndex}>
              {entry.strategy === 'DIRECT' && entry._holders
                ? `Members get ${entry.slicePct}% ÷ ${entry.approximate ? 'about ' : ''}${entry._holders} equal votes, or ${entry.approximate ? 'about ' : ''}${pct(entry.slicePct / entry._holders)} each.`
                : entry.strategy === 'ERC20_BAL' && `Contributors share ${entry.slicePct}% based on ${entry.quadratic ? 'the square root of ' : ''}their ${tokenLabel} balance.`}
            </div>
          ))}
        </details>
      )}
    </>
  );
  if (compact) {
    return (
      <details className={styles.disclosure}>
        <summary>Your estimated weight · {headline}</summary>
        {rows}
      </details>
    );
  }
  return (
    <div>
      {rows}
      <div className={styles.total}><span>Estimated total</span><strong>{headline}</strong></div>
    </div>
  );
}

function BallotWeights({ classes, balances, restrictedHatIds, getRoleNamesString }) {
  const { participationTokenAddress, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  return (
    <div className={styles.weights}>
      <strong>{classes?.length ? 'How your vote counts' : 'Voting weights for this proposal are unavailable.'}</strong>
      {restrictedHatIds?.length > 0 && (
        <div className={styles.note}>Restricted to {getRoleNamesString(restrictedHatIds)}</div>
      )}
      {classes?.map((entry, index) => {
        const subject = entry.subjectId?.state === 'known' ? entry.subjectId.value : null;
        // Only a verified zero binding delegates to the original role list.
        const roles = subject === '0' ? entry.hatIds : subject ? [subject] : null;
        const asset = entry.asset?.toLowerCase();
        const contributions = entry.strategy === 'ERC20_BAL';
        const matches = contributions && asset && asset === participationTokenAddress?.toLowerCase();
        const minimum = matches && minimumBalanceLabel(entry.minBalance, tokenLabel);
        const balance = matches && balances?.[asset];
        return (
          <div className={styles.weight} key={index} data-contribution={contributions || undefined}>
            <strong>{entry.slicePct}%</strong>
            <div>
              <b>{contributions ? 'Contributions' : 'Membership — equal votes'}
                {roles?.length > 0 && ` · ${getRoleNamesString(roles)}`}
                {matches && ` · ${tokenLabel}`}
              </b>
              {contributions && (
                <div className={styles.note}>
                  {entry.quadratic ? 'Weight is based on the square root of your balance (quadratic).' : 'Weight is proportional to your balance.'}
                  {minimum && ` Minimum · ${minimum}.`}
                  {balance?.state === 'known' && ` You have ${formatExactAmount(balance.value)} ${tokenLabel}.`}
                </div>
              )}
              {!subject && <div className={styles.note}>Eligible roles are unconfirmed</div>}
            </div>
          </div>
        );
      })}
      <div className={styles.note}>Your influence on the final result depends on who votes in each group.</div>
    </div>
  );
}

export function VotePowerReceipt({ variant = 'full', restrictedHatIds = null, hideExplainer = false, hideRestriction = false,
  votingType: proposalVotingType, proposalClasses, balances, eligibleCount, approximate = false }) {
  const { getRoleNamesString } = useRoleNames();
  const { userData, isAccountReady, userDataLoading, hasMemberRole } = useUserContext();

  if (isAccountReady === false || userDataLoading) {
    return <div className={styles.note} role="status">Getting your voting details ready…</div>;
  }
  if (!hasMemberRole) {
    return <div className={styles.note}>Members take part using the voting rules shown here.</div>;
  }

  // Current role IDs alone cannot establish a proposal's group restrictions.
  if (proposalVotingType === 'Hybrid') {
    return <BallotWeights classes={proposalClasses} balances={balances}
      restrictedHatIds={hideRestriction ? null : restrictedHatIds} getRoleNamesString={getRoleNamesString} />;
  }

  if (!hideRestriction && restrictedHatIds?.length) {
    const userSet = new Set((userData?.hatIds || []).map(normalizeHatId));
    if (!restrictedHatIds.some(id => userSet.has(normalizeHatId(id)))) {
      return <div className={styles.note}>Only {getRoleNamesString(restrictedHatIds)} can vote on this proposal.</div>;
    }
  }

  if (proposalVotingType) return <EqualVotes memberCount={eligibleCount} approximate={approximate} />;
  return <OrganizationReceipt compact={variant === 'compact'} hideExplainer={hideExplainer}
    eligibleCount={eligibleCount} approximate={approximate} />;
}

function EqualVotes({ memberCount, approximate, percentOfTotal }) {
  const headline = memberCount > 0
    ? `1 of ${approximate ? 'about ' : ''}${memberCount} members = ${approximate ? '~' : ''}${pct(100 / memberCount)} if everyone votes.`
    : percentOfTotal > 0 ? `Equal voice: your share ${pct(percentOfTotal)}` : null;
  return (
    <div className={styles.weights}>
      <strong>Every eligible member has one equal vote.</strong>
      {headline && <div className={styles.note}>{headline}</div>}
    </div>
  );
}

// Only the guide needs to estimate voting power across the current member list.
function OrganizationReceipt({ compact, hideExplainer, eligibleCount, approximate }) {
  const { classBreakdown, totalSharePct, breakdownStatus, votingType, percentOfTotal } = useVotingPower();
  const { poMembers } = usePOContext();
  if (votingType && votingType !== 'Hybrid') {
    return <EqualVotes memberCount={eligibleCount ?? poMembers} approximate={approximate} percentOfTotal={percentOfTotal} />;
  }

  // Wait for actual classes, without inventing a default split.
  if (breakdownStatus === 'loading' || !classBreakdown) {
    return <Skeleton height={compact ? '20px' : '120px'} startColor="gray.100" endColor="gray.200" borderRadius="md" />;
  }
  return <OrganizationEstimate breakdown={classBreakdown} headline={totalSharePct != null ? pct(totalSharePct) : '—'}
    compact={compact} hideExplainer={hideExplainer} />;
}

export default VotePowerReceipt;
