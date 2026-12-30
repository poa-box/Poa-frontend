import React from 'react';
import { FiArrowRight, FiPlus } from 'react-icons/fi';
import { useRouter } from 'next/router';
import Link from 'next/link';
import { useOrgName } from '@/hooks/useOrgName';
import { usePOContext } from '@/context/POContext';
import { useVoteCreateGate } from '@/hooks/useVoteCreateGate';
import { useNow } from '@/hooks/useNow';
import { orgUrl } from '@/util/orgUrl';
import { ProposalCard } from '@/components/voting/ProposalCard';
import { lifecycleVariant } from '@/components/voting/votingDisplay';
import { BINDING_BADGE, POLL_BADGE } from '@/config/votingVocabularyCore';
import styles from '@/components/voting/Voting.module.css';

// Active proposals include expired votes that still need counting. Put open
// ballots first, keeping the count action reachable for the rest.
export default function OngoingPolls({ OngoingPolls: ongoing, loading, error }) {
  const router = useRouter();
  const org = useOrgName();
  const { poMembers } = usePOContext();
  const { canCreateAny, creatorGateSettled } = useVoteCreateGate();
  const now = useNow(30000);
  const open = [];
  const awaiting = [];
  for (const proposal of ongoing || []) {
    if (lifecycleVariant(proposal, now) === 'awaiting-finalize') awaiting.push(proposal);
    else open.push(proposal);
  }
  const count = open.length + awaiting.length;
  const voting = orgUrl(org, 'voting');
  const heading = open.length && awaiting.length ? 'Votes in progress' : open.length ? 'Open votes' : 'Awaiting count';

  if (!count && loading && !error) return <p className={styles.past} role="status">Loading votes…</p>;
  return (
    <div>
      {count > 0 && (
        <div className={styles.past}>
          <strong>{heading}</strong>
          {count > 3 && <Link className={styles.link} href={voting}>View all {count} <FiArrowRight aria-hidden="true" /></Link>}
        </div>
      )}
      {[...open, ...awaiting].slice(0, 3).map(poll => (
        <ProposalCard
          key={poll.id}
          proposal={poll}
          size="compact"
          typeBadge={poll.type === 'Direct Democracy' ? POLL_BADGE : BINDING_BADGE}
          poMembers={poMembers}
          onOpen={() => router.push(orgUrl(org, 'voting', { poll: poll.id }))}
        />
      ))}
      {error ? (
        <div className={styles.past}>
          <span role="status">{count ? 'Couldn’t refresh votes.' : 'Couldn’t load votes.'}</span>
          <Link className={styles.link} href={voting}>View votes <FiArrowRight aria-hidden="true" /></Link>
        </div>
      ) : !loading && !open.length && (
        <div className={styles.past}>
          {creatorGateSettled && canCreateAny ? (
            <Link className={styles.link} href={`${voting}#create-vote`}><FiPlus aria-hidden="true" /> Create vote</Link>
          ) : (
            <span role="status">No open votes in the latest results.</span>
          )}
          <Link className={styles.link} href={orgUrl(org, 'votes')}>Past results <FiArrowRight aria-hidden="true" /></Link>
        </div>
      )}
    </div>
  );
}
