import React, { useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { orgUrl } from '@/util/orgUrl';
import { FiArrowRight, FiCheckCircle, FiClock, FiRotateCcw } from 'react-icons/fi';
import { useUserContext } from '@/context/UserContext';
import { BINDING_BADGE, POLL_BADGE } from '@/config/votingVocabularyCore';
import { ProposalCard } from '@/components/voting/ProposalCard';
import { VoteCardSkeleton } from '@/components/voting/VoteCardSkeleton';
import styles from '@/components/voting/Voting.module.css';

const LANE_CAP = 6;
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'binding', label: 'Binding', badge: BINDING_BADGE },
  { key: 'polls', label: 'Polls', badge: POLL_BADGE },
];

function Lane({ title, items, cardProps, archive, accent, icon: Icon, note, limit = LANE_CAP }) {
  const [expanded, setExpanded] = useState(false);
  if (!items.length) return null;
  const shown = expanded ? items : items.slice(0, limit);
  return (
    <section className={styles.lane} data-outcomes={archive || undefined}>
      <header className={styles.sectionTitle}>
        <h2>{Icon && <Icon aria-hidden="true" />}{title} <span className={styles.count}>{items.length}</span></h2>
        {note && <p className={styles.laneNote}>{note}</p>}
      </header>
      {shown.map(p => (
        <ProposalCard
          key={p.id}
          proposal={p}
          typeBadge={p.typeBadge}
          accent={accent}
          {...cardProps}
        />
      ))}
      {!archive && items.length > limit && (
        <button type="button" className={styles.action} aria-expanded={expanded} onClick={() => setExpanded(v => !v)}>
          {expanded ? 'Show less' : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}

/** Preserve the existing URL and proposal deep links when switching types. */
export function VotingBoard({
  lanes, loading, error, onRetry, onOpenPoll, onFinalize, poMembers = 0,
  isConnected = true, isMember = true, orgName, hasMore,
}) {
  const router = useRouter();
  const filter = FILTERS.find(f => f.key === router.query.kind) || FILTERS[0];
  const setFilter = kind => {
    if (kind === filter.key) return;
    const query = { ...router.query };
    if (kind === 'all') delete query.kind;
    else query.kind = kind;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };
  const { isAccountReady, userDataLoading } = useUserContext();
  const accountPending = isAccountReady === false || userDataLoading;
  const cardProps = { onOpen: onOpenPoll, onFinalize, poMembers };
  const matches = items => (items || []).filter(p => !filter.badge || p.typeBadge === filter.badge);
  // A missing power snapshot is deliberately indeterminate. Avoid telling
  // guests, or someone still signing in, that we know they can vote.
  const personalized = isConnected && isMember && !accountPending;
  const review = matches(lanes?.needsVote);
  const live = matches(lanes?.liveVotes);
  const needsVote = personalized ? review : [];
  const liveVotes = personalized ? live : [...review, ...live].sort((a, b) => a.endTimestamp - b.endTimestamp);
  const awaitingCount = matches(lanes?.awaitingCount);
  const recent = matches(lanes?.recentOutcomes);
  const ballots = needsVote.length + liveVotes.length;
  const hasVotes = ballots + awaitingCount.length + recent.length > 0;
  const archive = orgUrl(orgName || '', 'votes', filter.badge ? { kind: filter.key } : {});

  return (
    <div data-tour="voting-panel" id="vote-list" tabIndex={-1} className={styles.guide}>
      <div className={styles.filterBar}>
        <div className={styles.filters} role="group" aria-label="Filter votes">
          {FILTERS.map(f => (
            <button key={f.key} type="button" aria-pressed={filter.key === f.key} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>
        <Link className={styles.link} href={archive}>
          View history <FiArrowRight aria-hidden="true" />
        </Link>
      </div>
      {error && (
        <div className={styles.notice} role="alert">
          {hasVotes ? 'We couldn’t refresh votes.' : 'We couldn’t load votes.'}
          {onRetry && <button type="button" className={styles.link} onClick={() => onRetry()?.catch(() => {})}>Retry</button>}
        </div>
      )}
      {loading && !error && !hasVotes ? (
        <div role="status" aria-label="Loading votes">
          <VoteCardSkeleton />
          <VoteCardSkeleton />
        </div>
      ) : (
        <>
          {!ballots && !awaitingCount.length && !error && (
            <div className={styles.notice} role="status">
              <FiCheckCircle aria-hidden="true" size="18" />
              <span>{filter.badge ? `No open ${filter.key === 'polls' ? 'polls' : 'binding votes'} in these results.`
                : hasMore ? 'No open votes in these results.' : 'No open votes.'}</span>
              {filter.badge ? (
                <button type="button" className={styles.link} onClick={() => setFilter('all')}>
                  <FiRotateCcw aria-hidden="true" /> Show all types
                </button>
              ) : !accountPending && !isMember && !recent.length && orgName && (
                <Link className={styles.link} href={orgUrl(orgName, 'join')}>
                  {isConnected ? `Join ${orgName}` : 'Join or sign in'} <FiArrowRight aria-hidden="true" />
                </Link>
              )}
            </div>
          )}
          <Lane title="Review and vote" items={needsVote} cardProps={cardProps} accent
            note="Open a vote to check your eligibility. Your vote is public." />
          <Lane title={needsVote.length ? 'Other open votes' : 'Open votes'} items={liveVotes} cardProps={cardProps}
            note={!personalized && !accountPending ? 'Open a vote to see who can take part and when voting ends.' : null} />
          <Lane title="Awaiting count" icon={FiClock} items={awaitingCount} cardProps={cardProps} limit={3}
            note={awaitingCount.some(p => p.typeBadge === BINDING_BADGE)
              ? 'Anyone can count a closed vote. Counting records the result and can put a binding decision into effect.'
              : 'Voting has ended. Anyone can count the votes to record the final result.'} />
          <Lane title="Recent outcomes" icon={FiCheckCircle} items={recent} cardProps={cardProps} archive limit={3} />
        </>
      )}
    </div>
  );
}

export default VotingBoard;
