import React, { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from './ExampleFolder.module.css';

const groups = ['Campus radio', 'Bakery', 'Open source'];
const microphone = 'M18 11Q18 3 25 3Q32 3 32 11L32 23Q32 31 25 31Q18 31 18 23ZM12 19Q11 37 25 37Q39 37 38 19M25 38V45M16 45H34M18 13H23M18 18H23M4 11L9 14M7 5L12 9M43 5L38 10M47 12L42 15';
const loaf = 'M4 30Q0 15 23 14Q48 12 46 32Q46 40 25 40Q6 40 4 30M9 19Q16 18 18 26M19 15Q25 18 26 25M30 15Q36 19 36 26M15 10Q13 6 16 3M25 9Q24 7 26 3M35 10Q33 7 36 5';
const laptop = 'M7 34V10Q7 7 11 7H39Q43 7 43 11V34ZM2 35H48Q46 42 39 42H9Q5 42 2 35M19 16L14 21L19 25M31 16L36 21L31 25M26 13L23 28';

function Sheet({ label, icon, title, description, facts, children, detail, action }) {
  return (
    <>
      <div className={styles.header}>
        <span>{label}</span>
        <svg aria-hidden="true" viewBox="0 0 50 50" strokeWidth="2.7"><path d={icon} /></svg>
      </div>
      <h3>{title}</h3>
      <p role="status">{description}</p>
      {facts ? (
        <dl className={styles.rows}>
          {facts.map(([name, value]) => (
            <div key={name}><dt>{name}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      ) : children}
      <div className={styles.actions}>{detail}{action}</div>
    </>
  );
}

const shows = [
  { name: 'Live music', votes: 4, result: 'Live music leads with half the votes. The hosts make the final call.' },
  { name: 'Campus sports', votes: 3, result: 'You tied music and sports. The hosts choose between them.' },
  { name: 'Interviews', votes: 2, result: 'Live music leads by one vote. The hosts make the final call.' },
];
const previousVotes = shows.reduce((sum, show) => sum + show.votes, 0);

function RadioPoll({ offline, onBakery, onStep }) {
  const [pick, setPick] = useState(null);
  const total = previousVotes + (pick ? 1 : 0);
  function vote(show) {
    setPick(show);
    onStep();
  }
  return (
    <Sheet
      label={offline ? 'Station copy · Demo' : pick ? `Example poll · ${total} votes` : 'Example poll'}
      icon={microphone}
      title="What should we air on Friday?"
      description={pick ? pick.result : 'Help the hosts pick a show. Each member gets one vote.'}
      detail={pick ? (
        <button type="button" className={styles.link} onClick={() => vote(null)}>Try again ↺</button>
      ) : offline ? (
        <a href="#radio" className={styles.link}>Back to radio</a>
      ) : <span>{previousVotes} votes so far</span>}
      action={pick ? (
        <button type="button" className={styles.advance} onClick={onBakery}>Try a spending vote →</button>
      ) : (
        <Link href="/docs/directDemocracy/" prefetch={false} className={styles.link}>How polls work →</Link>
      )}
    >
      <div className={styles.rows}>
        {shows.map(show => {
          if (!pick) return (
            <button type="button" key={show.name} onClick={() => vote(show)}>
              <span aria-hidden="true" />{show.name}
            </button>
          );
          const votes = show.votes + (pick === show ? 1 : 0);
          return (
            <div className={styles.result} key={show.name}>
              <span className={styles.fill} style={{ width: `${100 * votes / total}%` }} />
              {show.name}
              {pick === show && <em>Your vote</em>}
              <strong>{votes} votes</strong>
            </div>
          );
        })}
      </div>
    </Sheet>
  );
}

const proposal = {
  budget: {
    description: 'The bakers need more oven space for the morning rush.',
    facts: [['Shared budget', '$6,000'], ['Oven cost', '$4,500'], ['Left if approved', '$1,500']],
  },
  vote: {
    description: 'One vote per baker. Yours is the last vote on the $4,500 oven.',
    facts: [['Votes so far', '2 yes · 1 no'], ['Minimum turnout', '3 of 4'], ['Approval needed', 'Over 50%']],
  },
  yes: {
    description: 'Your yes vote gives the bakers approval to spend $4,500.',
    facts: [['Your vote', 'Yes'], ['Result', '3 yes · 1 no'], ['After purchase', '$1,500']],
  },
  no: {
    description: 'Your no vote made it a tie. The bakery keeps its full budget.',
    facts: [['Your vote', 'No'], ['Result', '2 yes · 2 no'], ['Budget unchanged', '$6,000']],
  },
};

function BakeryProposal({ onCompare, onStep }) {
  const [step, setStep] = useState('budget');
  function go(next) {
    setStep(next);
    onStep();
  }
  return (
    <Sheet
      {...proposal[step]}
      label="Example proposal"
      icon={loaf}
      title="Should we buy a second oven?"
      detail={step === 'budget' ? <span>Proposal</span> : (
        <button type="button" className={styles.link} onClick={() => go('budget')}>
          {step === 'vote' ? '← Budget' : 'Reset ↺'}
        </button>
      )}
      action={step === 'budget' ? (
        <button type="button" className={styles.advance} onClick={() => go('vote')}>Review &amp; vote →</button>
      ) : step === 'vote' ? (
        <div className={styles.choices}>
          <button type="button" className={styles.advance} onClick={() => go('yes')}>Vote yes</button>
          <button type="button" className={styles.advance} onClick={() => go('no')}>Vote no</button>
        </div>
      ) : (
        <button type="button" className={styles.advance} onClick={() => onCompare()}>
          {step === 'yes' ? 'What if they tie? ↑' : 'Compare rules ↑'}
        </button>
      )}
    />
  );
}

function TrailTask({ tokenLabel, onStep }) {
  const [step, setStep] = useState(0);
  const done = step === 2;
  function go(next) {
    setStep(next);
    onStep();
  }
  return (
    <Sheet
      label="Example task"
      icon={laptop}
      title="Save trail maps for offline use"
      description={[
        'Hikers lose the map when their signal drops. The team posts a task.',
        'You added a download button. A teammate tests it in airplane mode.',
        `Fix approved. Your ${tokenLabel} count in the team’s next vote.`,
      ][step]}
      facts={[
        ['Project', 'Trail guide'],
        ['Status', ['Open', 'In review', 'Approved'][step]],
        [done ? 'You earned' : 'Reward', `10 ${tokenLabel}`],
      ]}
      detail={done ? (
        <button type="button" className={styles.link} onClick={() => go(0)}>Reset ↺</button>
      ) : <span>{step === 0 ? 'Task · 1/3' : 'Review · 2/3'}</span>}
      action={done ? (
        <Link href="/docs/contribution-and-ownership/" prefetch={false} className={styles.advance}>
          What are {tokenLabel}? →
        </Link>
      ) : (
        <button type="button" className={styles.advance} onClick={() => go(step + 1)}>
          {step === 0 ? 'Submit a fix →' : 'See review →'}
        </button>
      )}
    />
  );
}

const ExampleFolder = forwardRef(function ExampleFolder({ offline, onCompare, tokenLabel = DEFAULT_TOKEN_LABEL }, ref) {
  const [active, setActive] = useState(0);
  const id = useId();
  const folder = useRef(null);
  const tabs = useRef([]);
  const panels = useRef([]);

  function select(index, block = 'nearest') {
    setActive(index);
    tabs.current[index].focus({ preventScroll: true });
    folder.current.scrollIntoView({ block });
  }
  useImperativeHandle(ref, () => ({ openRadio: () => select(0, 'center') }), []);

  function navigate(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const count = groups.length;
    const index = {
      ArrowRight: (active + 1) % count,
      ArrowLeft: (active + count - 1) % count,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (index === undefined) return;
    event.preventDefault();
    select(index);
  }

  // Each panel stays mounted, including when the station switches to its own copy.
  // Return focus to the panel when a demo step replaces the active button.
  function onStep() {
    panels.current[active].focus({ preventScroll: true });
    folder.current.scrollIntoView({ block: 'nearest' });
  }

  const content = [
    <RadioPoll key="poll" offline={offline} onStep={onStep} onBakery={() => select(1)} />,
    <BakeryProposal key="proposal" onStep={onStep} onCompare={onCompare} />,
    <TrailTask key="task" onStep={onStep} tokenLabel={tokenLabel} />,
  ];

  return (
    <div className={styles.folder} ref={folder}>
      <div className={styles.annotation} aria-hidden="true">
        Try another group
        <svg viewBox="0 0 86 56" strokeWidth="3.1"><path d="M5 9Q69 3 68 47M57 37L69 50 79 34" /></svg>
      </div>
      <Image className={styles.mascot} src="/images/poa-hardhat.webp" alt="" width={159} height={159} />
      <div role="tablist" aria-label="Group examples" className={styles.tabs} onKeyDown={navigate}>
        {groups.map((name, index) => (
          <button
            key={name} type="button" role="tab" ref={el => { tabs.current[index] = el; }}
            id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`}
            aria-selected={index === active} tabIndex={index === active ? 0 : -1}
            onClick={() => select(index)}
          >
            {name}
          </button>
        ))}
      </div>
      <div className={styles.leaf}>
        {groups.map((name, index) => (
          <div
            key={name} role="tabpanel" ref={el => { panels.current[index] = el; }}
            id={`${id}-panel-${index}`} aria-labelledby={`${id}-tab-${index}`}
            hidden={index !== active} tabIndex={0} className={styles.panel}
          >
            {content[index]}
          </div>
        ))}
      </div>
    </div>
  );
});

export default ExampleFolder;
