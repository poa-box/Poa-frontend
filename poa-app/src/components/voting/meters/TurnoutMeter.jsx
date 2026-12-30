import React from 'react';
import { Tooltip } from '@chakra-ui/react';
import { FiUsers } from 'react-icons/fi';
import { turnoutCopy, priorRulesTooltip } from '@/config/votingVocabularyCore';
import styles from '@/components/voting/Ballot.module.css';

// A closed vote was counted under its own rules. On live votes, show progress
// toward quorum rather than treating the whole organization as eligible.
export function TurnoutMeter({
  voted = 0,
  memberEstimate = null,
  quorum = 0,
  settled = false,
  hasResult = true,
  variant = 'compact',
  light = true,
  awaitingCount = false,
}) {
  const members = !settled && !awaitingCount ? memberEstimate : null;
  const { line: liveLine, quorumMet, priorRules } = turnoutCopy({ voted, quorum, settled, hasResult });
  // A small quorum compared with current membership deserves context, not a
  // precise claim about which members are eligible.
  const lowQuorum = members && turnoutCopy({ voted, quorum, eligible: members }).lowQuorum;
  const line = (awaitingCount && !quorumMet) || (lowQuorum && quorumMet)
    ? `${voted} voted · quorum ${quorum}` : liveLine;
  const note = priorRules
    ? priorRulesTooltip(quorum, voted)
    : lowQuorum ? `Only ${quorum} ${quorum === 1 ? 'voter is' : 'voters are'} needed for quorum. The organization can change this rule through a vote.` : null;
  const state = !quorumMet ? 'short' : !settled && !lowQuorum && quorum > 0 && voted > 0 ? 'met' : undefined;
  if (variant === 'compact') {
    const summary = (
      <span className={styles.compact} data-light={light} data-state={state}>
        <FiUsers aria-hidden="true" />
        <span>{line}</span>
      </span>
    );
    return note ? <Tooltip label={note} placement="top" hasArrow maxW="300px">{summary}</Tooltip> : summary;
  }

  return (
    <div className={styles.meter} data-light={light}>
      <div className={styles.labelRow}>
        <strong>Turnout</strong>
        <span data-state={state}>{line}</span>
      </div>
      {!settled && quorum > 0 && (
        <div className={styles.track} role="progressbar" aria-label="Progress toward quorum"
          aria-valuenow={Math.min(voted, quorum)} aria-valuemin={0} aria-valuemax={quorum} aria-valuetext={line}>
          <span style={{ width: `${Math.min(100, voted / quorum * 100)}%` }} />
        </div>
      )}
      {members > 0 && <span className={styles.note}>About {members} current {members === 1 ? 'member' : 'members'} in the organization. Voting rules determine who can take part.</span>}
      {note && <details className={styles.disclosure}>
        <summary>{priorRules ? 'Why the rules differ' : 'About this quorum'}</summary>
        {note}
      </details>}
    </div>
  );
}

export default TurnoutMeter;
