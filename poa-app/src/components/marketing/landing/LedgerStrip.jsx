import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { IPFSprovider } from '@/context/ipfsContext';
import { useIpfsImage } from '@/hooks/useIpfsImage';
import { isResolvableIpfsReference } from '@/lib/ipfs/imageBytes';
import useLandingInflows from '@/hooks/useLandingInflows';
import { Arrow } from '@/components/marketing/landing/Sketches';
import useLandingRegistry, { internalOrgUrl } from '@/components/marketing/landing/useLandingRegistry';
import styles from '@/components/marketing/landing/GroupsAndQuestions.module.css';

function countLabel(value, label) {
  if (value == null) return null;
  const count = BigInt(value);
  return `${count.toLocaleString('en-US')} ${label}${count === 1n ? '' : 's'}`;
}

const Emblem = React.memo(function Emblem({ name, cid }) {
  // A public listing can supply arbitrary metadata. Only load verified images.
  const url = useIpfsImage(isResolvableIpfsReference(cid) ? cid : null);
  const [failedUrl, setFailedUrl] = useState(null);
  return (
    <span className={styles.emblem} aria-hidden>
      {url && url !== failedUrl ? (
        <Image src={url} width={60} height={60} unoptimized alt="" onError={() => setFailedUrl(url)} />
      ) : Array.from(name.trim())[0].toUpperCase()}
    </span>
  );
});

function GroupRow({ org }) {
  const figures = [countLabel(org.totalMembers, 'member'), countLabel(org.taskCounts?.open, 'open task')];
  return (
    <li>
      <Link className={styles.feature} href={internalOrgUrl(org.id)} prefetch={false}>
        <Emblem name={org.id} cid={org.logoCid} />
        <span className={styles.name}>{org.id}</span>
        <span className={styles.figures}>{figures.filter(Boolean).join(' · ') || 'View organization'}</span>
        <Arrow />
      </Link>
    </li>
  );
}

function Inflows({ enabled }) {
  // Deposit history is costlier than the public directory. Read it on first
  // request and keep the result when the disclosure closes and reopens.
  const [requested, setRequested] = useState(false);
  const inflows = useLandingInflows(enabled && requested);
  return (
    <details className={styles.inflows} onToggle={event => {
      if (event.currentTarget.open) setRequested(true);
    }}>
      <summary>View total inflows</summary>
      <p role="status">
        Total inflows across Poa · {inflows.isLoading ? 'Loading…' : inflows.formattedUsd || 'Unavailable'}
        {inflows.status === 'unavailable' && <span> · We couldn’t verify every deposit. Try again later.</span>}
      </p>
      {inflows.status === 'unavailable' && (
        <button type="button" className="pa-text-link" onClick={inflows.retry}>Try again</button>
      )}
      <p>Recorded deposits for treasuries, task payments and sponsored fees, estimated in US dollars at current exchange rates.</p>
    </details>
  );
}

export default function LedgerStrip({ enabled = true }) {
  const { counts, isLoading, isComplete, refetch, featured } = useLandingRegistry(enabled);
  if (isLoading && !featured.length) {
    return <div role="status" className={styles.loading}>Loading organizations…</div>;
  }
  const totals = [countLabel(counts.orgs, 'organization'), countLabel(counts.members, 'membership')];
  return (
    <>
      {featured.length > 0 && (
        <IPFSprovider>
          <ul className={styles.directory}>
            {featured.map(org => <GroupRow key={org.id} org={org} />)}
          </ul>
        </IPFSprovider>
      )}
      <div className={styles.ledger}>
        <div role="status">
          {isLoading ? 'Loading organizations…' : isComplete ? (
            totals.filter(Boolean).join(' and ')
          ) : (
            <>
              {counts.orgs ? `${totals[0]} found. Some groups may be missing.` : 'Directory unavailable.'}{' '}
              <button type="button" className="pa-text-link" onClick={refetch}>Retry directory</button>
            </>
          )}
        </div>
        <Inflows enabled={enabled} />
      </div>
    </>
  );
}
