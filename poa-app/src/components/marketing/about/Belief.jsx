import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import styles from '@/components/marketing/about/About.module.css';

export default function Belief({ href }) {
  return (
    <header id="belief" className={styles.hero}>
      <div className={`pa-shell ${styles.intro}`}>
        <div>
          <h1>We make the <br />tools. You <br />make the <em>rules.</em></h1>
          <p>You should be free to start something with the people you trust. And when it takes off, the people who made it possible should have a say in its future.</p>
          <Link prefetch={false} className={styles.cta} href={href}>See who runs Poa →</Link>
        </div>
        <div aria-hidden="true" className={styles.handoff}>
          <div className={styles.key}>
            <svg viewBox="0 0 159 55">
              <path d="M3 38Q64 -20 151 39M144 21L153 41L132 42" />
            </svg>
            <svg viewBox="0 0 104 55">
              <path fillRule="evenodd" d="M46 34A21 21 0 1 1 45 22L97 22L97 43L86 43L86 33L76 33L76 39L66 39L66 34ZM23 28A5.5 5.5 0 1 1 12 28A5.5 5.5 0 1 1 23 28" />
            </svg>
          </div>
          <Image alt="" src="/images/poa-graduate.webp" width={360} height={360} priority />
          <Image alt="" src="/images/poa-hardhat.webp" width={360} height={360} priority />
        </div>
      </div>
    </header>
  );
}
