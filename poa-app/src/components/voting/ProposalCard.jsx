/**
 * Shared proposal row for the board, archive and dashboard. A live voter sees
 * only choice names until they vote. Turnout never discloses per-option totals.
 * Once closed, the recorded verdict takes priority over any preview leader.
 */
import React, { useId } from 'react';
import { Tooltip } from '@chakra-ui/react';
import { FiCheckCircle, FiChevronRight, FiClock, FiLock } from 'react-icons/fi';
import {
  BINDING_BADGE,
  POLL_BADGE,
  YOU_VOTED_CHIP,
  FINALIZE_VERB,
  earlyResultCaption,
  executionStatus,
  outcomeProblem,
  confirmedWinningOption,
} from '@/config/votingVocabulary';
import { useNow } from '@/hooks/useNow';
import { TurnoutMeter } from '@/components/voting/meters/TurnoutMeter';
import { ResultBars } from '@/components/voting/ResultBars';
import {
  lifecycleVariant,
  turnoutInputs,
  relativeTime,
  shortDate,
  countdownFigure,
  leadingOption,
} from '@/components/voting/votingDisplay';
import styles from '@/components/voting/Voting.module.css';

function CompletedStatus({ status }) {
  return (
    <Tooltip label={status.explain} placement="top" hasArrow bg="gray.700" openDelay={200}>
      <span className={styles.status} data-state={status.key}>
        {status.key === 'applied' && <FiCheckCircle aria-hidden="true" />}
        {status.label}
      </span>
    </Tooltip>
  );
}

function Deadline({ variant, figure, endedAt }) {
  if (variant === 'awaiting-finalize') {
    return (
      <span className={styles.status}>
        {endedAt ? `Ended ${shortDate(endedAt)}` : 'Voting ended'}
      </span>
    );
  }
  const closing = variant === 'closing-soon';
  return (
    <span className={styles.status} data-state={closing ? 'urgent' : 'live'} aria-hidden="true">
      <FiClock />
      {closing && <span className={styles.urgent}>Closing soon</span>}
      {figure.prefix}{figure.parts.map(part => part.value + part.unit).join(' ')} left
    </span>
  );
}

function ChoiceNames({ options = [] }) {
  const head = options.slice(0, 3).map(o => o.name).join(' · ');
  return <p className={styles.choices}>{head}{options.length > 3 && ` · +${options.length - 3} more`}</p>;
}

export function ProposalCard({
  proposal,
  onOpen,
  onFinalize,
  typeBadge,
  size = 'default',
  accent = false,
  poMembers = 0,
}) {
  // Keep the display in sync with the board as a deadline passes during idle
  // polling, including the change from choice names to visible tallies.
  const now = useNow(30000);
  const titleId = useId();
  if (!proposal) return null;
  const variant = lifecycleVariant(proposal, now);
  const turnout = turnoutInputs(proposal, poMembers);
  const figure = countdownFigure(proposal.endTimestamp, now);
  const closed = variant === 'completed';
  const awaiting = variant === 'awaiting-finalize';
  const badge = typeBadge || (proposal.type === 'Hybrid' ? BINDING_BADGE : POLL_BADGE);
  const restricted = proposal.isHatRestricted && (proposal.restrictedHatIds || []).length > 0;
  const status = closed ? executionStatus(proposal) : null;
  const problem = closed ? outcomeProblem(proposal) : null;
  const winnerIndex = variant === 'completed' ? confirmedWinningOption(proposal) : null;
  const winnerName = winnerIndex == null ? null : proposal.options[winnerIndex].name;
  const action = badge === BINDING_BADGE && proposal.actionSummaries?.[0];

  // Keep the accessible countdown coarse enough to avoid constant reannouncements.
  const left = `${figure.prefix}${figure.parts[0].value}${figure.parts[0].unit} left`;
  const statusAria = closed
    ? [
        problem || (winnerIndex != null ? `“${winnerName}” won` : 'voting complete'),
        status.key === 'no_quorum' ? null : status.label,
      ].filter(Boolean).join(' — ')
    : awaiting ? 'voting ended, awaiting count'
    : variant === 'closing-soon' ? `closing soon, about ${left}` : `about ${left}`;

  const openDetail = event => {
    if (event.detail && window.getSelection()?.isCollapsed === false) return;
    onOpen?.(proposal);
  };

  const metadata = (
    <div className={styles.meta}>
      {proposal.startTimestamp && (
        <span>Opened {relativeTime(proposal.startTimestamp, { pastPrefix: '', coarse: true })}</span>
      )}
      {proposal.proposerUsername && <span>by {proposal.proposerUsername}</span>}
    </div>
  );
  const userIndexes = proposal.userVote?.optionIndexes || [];
  const emptyTally = awaiting && !turnout.voted && !proposal.userHasVoted &&
    proposal.tallyKnown && proposal.options?.every(o => o.percentage === 0 && Number(o.votes) === 0);

  // Preserve the choices without highlighting a fictitious leader or showing
  // several identical zero bars for an expired, empty vote.
  const liveResults = (proposal.userHasVoted || awaiting) && !closed && !emptyTally ? (
    <div className={styles.results}>
      <ResultBars
        options={proposal.options}
        winningIndex={leadingOption(proposal)?.index}
        userIndexes={userIndexes}
        userWeights={proposal.userVote?.optionWeights || []}
        maxRows={3}
        size="sm"
        light
        earlyCaption={!awaiting && turnout.voted > 0 && turnout.voted < 3
          ? earlyResultCaption(turnout.voted, turnout.eligible) : null}
      />
    </div>
  ) : null;

  return (
    <article
      className={styles.proposal}
      data-accent={accent || undefined}
      data-size={size}
      onClick={event => {
        if (!event.target.closest('a, button, details')) openDetail(event);
      }}
    >
      <div className={styles.choiceRow}>
        <button
          type="button"
          id={titleId}
          className={styles.title}
          aria-label={`Open ${proposal.title} — ${statusAria}`}
          aria-haspopup="dialog"
          onClick={openDetail}
        >
          {proposal.title}
        </button>
        {closed ? <CompletedStatus status={status} /> : (
          <Deadline variant={variant} figure={figure} endedAt={size === 'default' ? proposal.endTimestamp : null} />
        )}
        <FiChevronRight className={styles.chevron} aria-hidden="true" />
      </div>
      {action && action !== proposal.title && <p className={styles.subtitle}>{action}</p>}
      <div className={styles.meta}>
        <span>{badge === BINDING_BADGE ? 'Binding' : 'Poll'}</span>
        <TurnoutMeter {...turnout} variant="compact" awaitingCount={awaiting} light />
        {proposal.userHasVoted && <span className={styles.voted}>{YOU_VOTED_CHIP}</span>}
        {restricted && (
          <span className={styles.status}><FiLock aria-hidden="true" /> Selected roles only</span>
        )}
      </div>

      {closed ? (
        <>
          {problem && <p className={styles.problem}>{problem}</p>}
          <details className={styles.breakdown} open={size === 'archive'}>
            <summary>
              {winnerName ? `${winnerName} won · ` : ''}Vote breakdown
            </summary>
            {metadata}
            <ResultBars
              options={proposal.options}
              winningIndex={winnerIndex}
              winnerConfirmed={winnerIndex != null}
              userIndexes={userIndexes}
              maxRows={2}
              size="sm"
              light
            />
          </details>
        </>
      ) : awaiting && size === 'default' ? (
        <div className={styles.countRow}>
          <details className={styles.breakdown}>
            <summary>{emptyTally ? 'View choices' : 'Provisional results'}</summary>
            {metadata}
            {liveResults || <ChoiceNames options={proposal.options} />}
          </details>
          {onFinalize && (
            <button
              type="button"
              className={styles.countVotes}
              aria-haspopup="dialog"
              aria-describedby={titleId}
              onClick={() => onFinalize(proposal)}
            >
              {FINALIZE_VERB}
            </button>
          )}
        </div>
      ) : (
        <>
          {metadata}
          {liveResults && size === 'compact' ? (
            <details className={styles.breakdown}>
              <summary>Vote breakdown</summary>
              {liveResults}
            </details>
          ) : liveResults || <ChoiceNames options={proposal.options} />}
        </>
      )}
    </article>
  );
}

export default ProposalCard;
