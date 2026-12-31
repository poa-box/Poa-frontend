import React, { useState } from 'react';
import Link from 'next/link';
import styles from '@/components/marketing/about/About.module.css';

export default function HowWeHold() {
  const [offline, setOffline] = useState(false);
  return (
    <section id="about-hold" className={styles.offsite}>
      <div className="pa-shell">
        <h2>What if <em>this site</em> went away?</h2>
        <p>The freedom to govern yourselves includes the freedom to leave our site. Turn it off in this example to see what your group can keep.</p>
        <div className={styles.links}>
          <button type="button" aria-pressed={offline} aria-describedby="illustration" aria-controls="hosting-plan" onClick={() => setOffline(!offline)}>
            <span aria-hidden="true" /> Take poa.box offline
          </button>
          <small id="illustration">Illustration only</small>
        </div>
        <div id="hosting-plan" className={styles.plan} data-off={offline}>
          <div><span>poa.box</span><strong>{offline ? 'Offline' : 'Our website'}</strong></div>
          <svg viewBox="0 0 108 77" aria-hidden="true"><path d="M1 39 Q40 10 99 47M87 22 L101 48 73 58" /></svg>
          <div className={styles.record}><strong>Your group’s public record</strong><span>Roles · votes · funds</span></div>
          <svg viewBox="0 0 108 77" aria-hidden="true"><path d="M106 47 Q69 10 8 47M25 21 L7 47 39 57" /></svg>
          <div><span>A copy you host</span><strong>Another way in</strong></div>
        </div>
        <p role="status">{offline
          ? 'The website is gone. The record is still there. A group with its own working copy can carry on. That takes a host, someone to maintain the software and access to the networks that store the record.'
          : 'Two websites can read the same record. Your group can run a compatible copy of Poa while keeping its members and history.'}</p>
        <div className={styles.links}>
          <Link prefetch={false} href="/docs/white-label-hosting/">What self-hosting takes →</Link>
          <a href="https://github.com/poa-box/Poa-frontend">Read the source code ↗</a>
        </div>
      </div>
    </section>
  );
}
