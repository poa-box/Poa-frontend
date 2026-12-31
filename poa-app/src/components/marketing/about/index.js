import React from 'react';
import Link from 'next/link';
import useLandingRegistry, { internalOrgUrl } from '@/components/marketing/landing/useLandingRegistry';
import { WHAT, WHERE } from '@/components/marketing/aboutCopy';
import Belief from '@/components/marketing/about/Belief';
import HowWeHold from '@/components/marketing/about/HowWeHold';
import styles from '@/components/marketing/about/About.module.css';

export default function About() {
  const { isLoading, isComplete, orgs, counts } = useLandingRegistry();
  const poa = !isLoading && orgs.find(org => org.id?.toLowerCase() === 'poa');
  const href = poa ? internalOrgUrl(poa.id) : '#about-where';

  return (
    <article className={styles.about}>
      <Belief href={href} />
      <section id="about-problem" className={`pa-shell ${styles.letter}`}>
        <h2>Who gets the keys next?</h2>
        <div>
          <p>We want five friends to be able to start a business they own together as easily as one of them could hire the other four. That’s why we’re building Poa.</p>
          <p>Shared ownership can look different across communities. At a student radio station, members might elect a new lead before graduation. At a bakery, the people who open the doors each morning might vote on a new oven and share in the earnings.</p>
          <Link prefetch={false} href="/docs/roles-and-permissions/">Who can do what? →</Link>
          <details id="about-what">
            <summary>How does Poa support shared ownership?</summary>
            {WHAT.sentences.map(sentence => <p key={sentence}>{sentence}</p>)}
            <Link prefetch={false} href={WHAT.guideHref}>{WHAT.guideLabel} →</Link>
          </details>
        </div>
      </section>
      <HowWeHold />
      <section id="about-where" className={`pa-shell ${styles.letter}`}>
        <h2>Who gets a say in Poa?</h2>
        <div>
          <p>We use Poa ourselves. Approved contributions can earn a stake, and eligible members vote on decisions. You can check who makes decisions, what the team has done and what’s in our treasury. Anyone can inspect, adapt and share the software under the AGPL.</p>
          <div className={styles.links}>
            {poa && <Link prefetch={false} className={styles.cta} href={href}>Visit our organization →</Link>}
            <a href="https://discord.gg/9SD6u4QjTt">Talk to us ↗</a>
          </div>
          <p>{WHERE.body}</p>
          {!isLoading && isComplete && counts.orgs > 0 && <p>{counts.orgs} organization{counts.orgs === 1 ? '' : 's'}
            {counts.members > 0 && ` and ${counts.members} membership${counts.members === 1 ? '' : 's'}`} {WHERE.countSuffix}</p>}
          <Link prefetch={false} href={WHERE.ctaHref}>{WHERE.cta} →</Link>
        </div>
      </section>
    </article>
  );
}
