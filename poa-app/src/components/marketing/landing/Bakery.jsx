import React, { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { Arrow, Bread, Underline } from '@/components/marketing/landing/Sketches';
import styles from './Stories.module.css';

export default function Bakery({ onVote, tokenLabel = DEFAULT_TOKEN_LABEL }) {
  return (
    <section id="top" className={styles.hero}>
      <div className={`pa-shell ${styles.morning}`}>
        <div className={styles.invitation}>
          <h1>A stake in <br />what you <br /><em>make.<Underline /></em></h1>
          <p className={styles.belief}>If you’re up at four to bake the bread, you ought to have a say in the bakery.</p>
          <p>Poa is open-source software for running a group on your own terms. You decide how work earns a stake, how votes count and where the money goes.</p>
          <div className={styles.ctas}>
            <Link href="/create" prefetch={false} className="pa-action">Start a group <Arrow /></Link>
            <Link href="/explore" prefetch={false} className="pa-text-link">Find your group</Link>
          </div>
        </div>
        <ShiftTicket onVote={onVote} tokenLabel={tokenLabel} />
      </div>
    </section>
  );
}

function ShiftTicket({ tokenLabel, onVote }) {
  const [approved, setApproved] = useState(false);
  const receipt = useRef(null);
  const action = useRef(null);

  function showResult() {
    if (approved) return onVote();
    setApproved(true);
    receipt.current.scrollIntoView({ block: 'nearest' });
  }

  return (
    <div className={styles.stand} id="problem">
      <div className={styles.annotation}>A morning at the bakery
        <svg aria-hidden viewBox="0 0 60 63" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 4Q8 48 51 48M39 36L54 48L41 59" />
        </svg>
      </div>
      <Image className={styles.hardhat} src="/images/poa-hardhat.webp" width={768} height={768} alt="" loading="eager" />
      <section className={styles.ticket} ref={receipt} aria-label="Example bakery task">
        <div className={styles.stub}><span>First shift · Example</span><span>4:00 AM</span></div>
        <div className={styles.task}>
          <Bread />
          <span>Jo’s task</span>
          <h2>Mix &amp; shape<br />80 loaves</h2>
        </div>
        <div className={styles.receipt} aria-live="polite" aria-atomic="true">
          <dl>
            <div><dt>{approved ? 'After approval' : 'Agreed reward'}</dt><dd>{approved && '+'}10 {tokenLabel}</dd></div>
            <div><dt>{approved ? 'Jo’s new total' : 'Jo’s balance'}</dt><dd>{approved ? '35 of 100' : '25'} {tokenLabel}</dd></div>
          </dl>
          <p>{approved
            ? 'Jo is one of four bakers. The bakery averages Jo’s 25% as a member and 35% by work for 30% of the vote.'
            : `When a teammate approves the batch, Jo earns ${tokenLabel} that count in the next vote.`}</p>
        </div>
        <button ref={action} type="button" className={styles.next} onClick={showResult}>
          {approved ? 'See Jo’s vote' : 'See what Jo earned'} <Arrow />
        </button>
        <div className={styles.after}>
          {approved && <><button type="button" onClick={() => { setApproved(false); action.current.focus(); }}>Reset</button> · </>}
          <Link prefetch={false} href="/docs/contribution-and-ownership/">What are {tokenLabel}?</Link>
        </div>
      </section>
    </div>
  );
}
