import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { PRODUCT_SHOTS } from '@/components/marketing/productShots';
import Evidence from '@/components/marketing/landing/Evidence';
import { Arrow } from '@/components/marketing/landing/Sketches';
import styles from '@/components/marketing/landing/GroupsAndQuestions.module.css';

function LoadingGroups({ error, retry }) {
  return (
    <div className={styles.loading} role="status">
      {error ? (
        <>Couldn’t load the directory. <button type="button" className="pa-text-link" onClick={retry}>Try again</button></>
      ) : 'Loading organizations…'}
    </div>
  );
}

const LedgerStrip = dynamic(() => import('@/components/marketing/landing/LedgerStrip'), {
  ssr: false,
  loading: LoadingGroups,
});

function Groups({ enabled }) {
  const section = useRef(null);
  const [nearby, setNearby] = useState(false);

  // The public directory, logo reader and deposit history are only needed by
  // visitors who approach this section, after the root route has resolved.
  useEffect(() => {
    if (!enabled || nearby) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNearby(true);
    }, { rootMargin: '800px 0px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, [enabled, nearby]);

  return (
    <section className={`pa-shell ${styles.groups}`} ref={section} id="activity" aria-labelledby="the-reason">
      <div className={styles.heading}>
        <h2 id="the-reason">Groups using Poa</h2>
        <Link href="/explore/" prefetch={false} className="pa-text-link">
          Browse all organizations <Arrow />
        </Link>
      </div>
      {enabled && nearby ? <LedgerStrip /> : <LoadingGroups />}
    </section>
  );
}

function Question({ id, title, children, action }) {
  return (
    <details id={id}>
      <summary>{title}<span className={styles.toggle} aria-hidden /></summary>
      <p className={styles.answer}>{children}</p>
      <div className={styles.action}>{action}</div>
    </details>
  );
}

function Guide({ href, children }) {
  return <Link href={href} prefetch={false} className="pa-text-link">{children} <span aria-hidden>→</span></Link>;
}

export default function GroupsAndQuestions({ enabled = true }) {
  return (
    <>
      <Groups enabled={enabled} />
      <section id="questions" className={`pa-shell ${styles.questions}`} aria-labelledby="questions-title">
        <h2 id="questions-title">Before you start</h2>
        <div>
          <Question
            id="starting-points"
            title="What can we build?"
            action={<Guide href="/docs/what-can-you-build/">Explore more examples</Guide>}
          >
            Start a <Link href="/docs/worker-cooperatives/" prefetch={false}>worker cooperative</Link>, a{' '}
            <Link href="/docs/community-groups/" prefetch={false}>community group or student club</Link>, or an{' '}
            <Link href="/docs/open-source-collectives/" prefetch={false}>open-source project</Link>.
            You can also set up your own roles and rules from scratch. You don’t need a budget to start sharing work and making decisions.
          </Question>
          <Question
            title={`What do ${DEFAULT_TOKEN_LABEL} give me?`}
            action={(
              <Evidence
                label="See a completed task"
                title="Plant cuttings at Decentral Park"
                shot={PRODUCT_SHOTS.taskDetail}
                href="/docs/contribution-and-ownership/"
                linkLabel={`How ${DEFAULT_TOKEN_LABEL} work`}
              >
                A member grew plant cuttings and installed sculptures to hold them.
              </Evidence>
            )}
          >
            You can earn {DEFAULT_TOKEN_LABEL} for approved work. Depending on your group’s rules, they can give your vote more weight
            and determine your portion of shared income. You can’t buy, sell or give away {DEFAULT_TOKEN_LABEL}. They don’t create legal equity.
          </Question>
          <Question
            id="the-money"
            title="What does shared income look like?"
            action={(
              <Evidence
                label="See a past distribution"
                title="Sharing income"
                shot={PRODUCT_SHOTS.treasury}
                href="/docs/treasury-management/"
                linkLabel="Treasury guide"
              >
                In this archived record from Argus, members claimed the full amount of all three distributions.
              </Evidence>
            )}
          >
            Say your group finishes a paid project. Members can vote to share some of that income with contributors.
            Once the group approves and funds the distribution, each eligible person can claim their portion.
            Earning {DEFAULT_TOKEN_LABEL} alone doesn’t guarantee a payment.
          </Question>
          <Question title="Who controls the money?" action={<Guide href="/docs/treasury-management/">Explore the treasury guide</Guide>}>
            Members can inspect the treasury and approve spending through a binding vote.
            Payments for individual tasks follow the terms the group set when it posted the work.
          </Question>
          <Question title="How do people join?" action={<Guide href="/docs/join/">Learn how to join</Guide>}>
            Find your organization and read its joining rules. You may need an invitation or another member to vouch for you.
            Once you’re eligible, accept your role to join.
          </Question>
          <Question title="What does it cost?" action={<Guide href="/docs/gas-sponsor/">Understand fees</Guide>}>
            You can explore Poa and plan your setup for free, even before signing in. Network fees can apply when you launch an
            organization or take actions like voting. Some groups cover eligible fees for their members.
          </Question>
        </div>
      </section>
    </>
  );
}
