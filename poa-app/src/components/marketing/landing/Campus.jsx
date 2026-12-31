import React, { useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { PRODUCT_SHOTS } from '@/components/marketing/productShots';
import { Underline } from '@/components/marketing/landing/Sketches';
import Evidence from '@/components/marketing/landing/Evidence';
import ExampleFolder from '@/components/marketing/landing/ExampleFolder';
import styles from './Stories.module.css';
import radio from './Radio.module.css';

export default function Campus({ onCompare, tokenLabel }) {
  const folder = useRef(null);
  // Only the demo's access point changes. Keep the poll mounted so that a
  // visitor can check their original vote through the simulated second site.
  const [offline, setOffline] = useState(false);

  return (
    <>
      <section id="the-people" className={styles.school}>
        <div className={`pa-shell ${styles.campus}`}>
          <div>
            <h2>What if we ran it <em>ourselves?</em></h2>
            <p>A few students can start a radio station. With the right rules, the next class can take it over and make it their own.</p>
            <div className={styles.record} id="proof">
              <h3>Kansas Blockchain</h3>
              <p>Students used Poa to elect their director of education. The next class can still see how the vote went.</p>
              <Evidence label="See the election result" title="Kansas Blockchain" shot={PRODUCT_SHOTS.voteTally}
                href="/docs/hybridVoting/" linkLabel="How voting works">
                Members elected a director of education when the group was known as KUBI. Seven ballots accounted for 85.3% of the voting weight and one for 14.8%. The percentages are rounded.
              </Evidence>
            </div>
          </div>
          <ExampleFolder ref={folder} offline={offline} tokenLabel={tokenLabel} onCompare={onCompare} />
        </div>
      </section>
      <section className={radio.night} id="radio">
        <div className={`pa-shell ${radio.show}`}>
          <div className={radio.story}>
            <h2>Go ahead.<br /><em>Unplug us.<Underline /></em></h2>
            <p>No single website should get to decide whether your organization survives. Including ours.</p>
            <p>Poa is open source. Your group can run its own copy and keep its members, decisions and funds. You’ll need someone to maintain it and access to the networks it uses.</p>
            <Link prefetch={false} href="/docs/white-label-hosting/" className="pa-text-link">How to run your own copy →</Link>
            <Link prefetch={false} href="/about" className="pa-text-link">Why we built Poa →</Link>
          </div>
          <Receiver offline={offline} onToggle={() => setOffline(prev => !prev)} onPoll={() => folder.current.openRadio()} />
        </div>
      </section>
    </>
  );
}

const bars = [11,17,25,33,22,15,23,45,35,20,11,25,36,25,11,18,44,31,28,15,9,12,17,30,49,26,36,15,12,23,27,31,19,16,33,21,14,9,16,25,40,33,15,21,12,9];

function Receiver({ offline, onToggle, onPoll }) {
  return (
    <section className={radio.tower} data-offline={offline} aria-label="Campus radio hosting simulation">
      <div className={radio.onAir}>
        <span>ON AIR</span>
        <svg viewBox="0 0 54 63" stroke="currentColor" fill="none" strokeWidth="4" strokeLinecap="round" aria-hidden>
          <path d="M6 20Q25 30 5 42M18 11Q44 30 17 51M29 4Q60 30 29 58" />
        </svg>
      </div>
      <Image className={radio.owl} src="/images/poa-graduate.webp" width={512} height={512} alt="" />
      <div className={radio.receiver}>
        <div className={radio.dial}>
          <div><b>Campus Radio</b><time dateTime="20:00">Friday · 8 PM</time></div>
          <div className={radio.meter} aria-hidden>
            {bars.map((height, i) => <i key={i} style={{ height: `${height * 2}%` }} />)}
          </div>
        </div>
        <dl className={radio.sources}>
          <div><dt>poa.box</dt><dd>{offline ? 'Offline' : 'Online'}</dd></div>
          <div><dt>Station’s copy</dt><dd>Online</dd></div>
        </dl>
        <div className={radio.turn}>
          <button type="button" onClick={onToggle} aria-describedby="station-simulation">
            <span aria-hidden />{offline ? 'Restore poa.box' : 'Switch off poa.box'}
          </button>
        </div>
      </div>
      <div className={radio.caption} id="station-simulation">
        <strong>Simulation</strong>
        <span role="status">{offline
          ? 'Our site is down. The station’s copy still reaches the same votes and funds.'
          : 'Students maintain their own copy of Poa. Switch ours off, then check the poll.'}</span>
      </div>
      <button type="button" className="pa-text-link" onClick={onPoll}>Open the station’s poll →</button>
    </section>
  );
}
