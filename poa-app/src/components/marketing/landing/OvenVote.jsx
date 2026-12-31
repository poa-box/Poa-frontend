import React from 'react';
import Link from 'next/link';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { Bread } from '@/components/marketing/landing/Sketches';
import Evidence from '@/components/marketing/landing/Evidence';
import styles from './OvenVote.module.css';

const bakers = [
  { name: 'Jo', shares: 35, yes: true },
  { name: 'Sam', shares: 25, yes: true },
  { name: 'Ari', shares: 10, yes: false },
  { name: 'Kit', shares: 30, yes: false },
];
const memberPercent = 100 / bakers.length;
const totalShares = bakers.reduce((total, baker) => total + baker.shares, 0);

function RuleButtons({ names, selected, onRule, label }) {
  return (
    <div className={styles.rules} role="group" aria-label={label}>
      {names.map((name, index) => (
        <button type="button" key={name} aria-pressed={index === selected} onClick={() => onRule(index)}>{name}</button>
      ))}
    </div>
  );
}

function VoteSlip({ rule, tokenLabel, votes, support, approved }) {
  const yes = votes.filter(vote => vote.yes);
  const no = votes.filter(vote => !vote.yes);
  const [jo, sam] = yes;
  const method = [
    `Each of the four bakers gets ${memberPercent}% of the vote. Everyone has the same say, no matter how many ${tokenLabel} they earned.`,
    `Jo is one of four bakers (${memberPercent}%) and earned ${jo.shares} of ${totalShares} ${tokenLabel} (${jo.workPercent}%). Giving both equal weight brings Jo’s vote to ${jo.percent}%.`,
    `The vote follows the work each baker did. Jo earned ${jo.shares} of the bakery’s ${totalShares} ${tokenLabel}, so Jo has ${jo.percent}% of the vote.`,
  ][rule];

  return (
    <div aria-live="polite" aria-atomic="true">
      <p className={styles.method}>{method}</p>
      <div className={styles.slip}>
        <h3>{jo.name} and {sam.name} voted yes <Bread /></h3>
        <dl>
          {yes.map(({ name, shares, percent, workPercent }, index) => (
            <div key={name}>
              <dt>
                {name}
                <span>{[
                  `1 of ${votes.length} bakers`,
                  `(${memberPercent}% + ${workPercent}%) ÷ 2`,
                  `${shares} of ${totalShares} ${tokenLabel}`,
                ][rule]}</span>
              </dt>
              <dd>{index > 0 && '+ '}{percent}%</dd>
            </div>
          ))}
          <div className={styles.total}>
            <dt data-approved={approved}>{approved ? 'Approved' : 'Tie'}</dt>
            <dd>{support}% yes</dd>
          </div>
        </dl>
        <p className={styles.opposed}>
          {no.map(vote => `${vote.name} ${vote.percent}%`).join(' + ')} = <strong>{100 - support}% no</strong>
        </p>
      </div>
      <p className={styles.minimum}>
        <strong>{approved ? 'The bakers can buy the oven.' : 'The $4,500 stays in the budget.'}</strong>{' '}
        All four voted. A purchase needs at least three voters and more than 50% support.
      </p>
    </div>
  );
}

// A self-contained example with all four bakers voting and 100 Shares total.
// Actual proposals use the organization's classes and snapshot, never this demo.
export default function OvenVote({ rule, onRule, tokenLabel = DEFAULT_TOKEN_LABEL }) {
  const rules = ['Equal votes', '50 / 50', `By ${tokenLabel}`];
  const weight = [0, 0.5, 1][rule];
  const votes = bakers.map(baker => {
    const workPercent = baker.shares * 100 / totalShares;
    return { ...baker, workPercent, percent: memberPercent * (1 - weight) + workPercent * weight };
  });
  const support = votes.reduce((total, vote) => vote.yes ? total + vote.percent : total, 0);
  const approved = support > 50;

  return (
    <>
      <div id="the-say" className={styles.question}>
        <div>At the bakery · Example</div>
        <h2>How much should the early shift count?</h2>
        <p>Jo and Sam want a second oven. Ari and Kit would rather keep the $4,500. That’s a tie if every baker gets one equal vote.</p>
        <p>What if you also counted the work each baker put in? Jo and Sam earned 60 of the bakery’s 100 {tokenLabel}. Try all three rules.</p>
        <p className={styles.note}>All four bakers voted. Buying the oven takes more than 50% support.</p>
      </div>
      <div className={styles.model}>
        <div className={styles.label}>Change how votes count</div>
        <RuleButtons names={rules} selected={rule} onRule={onRule} label="Change how votes count" />
        <ul className={styles.ballots}>
          {votes.map(({ name, shares, yes, percent }) => (
            <li key={name}>
              <strong>{name}</strong>
              <small>{shares} {tokenLabel}</small>
              <em data-yes={yes}>{yes ? 'Yes' : 'No'}</em>
              <b>{percent}%<span className={styles.sr}> of the vote</span></b>
            </li>
          ))}
        </ul>
        <div className={styles.result} aria-live="polite" aria-atomic="true">
          <div className={styles.bar}>
            <span style={{ width: `${support}%` }}>{support}% yes</span><span>{100 - support}% no</span>
          </div>
          <strong>{approved ? 'Approved · The bakers can buy the oven' : 'Tie · The money stays in the budget'}</strong>
          <p>{[
            'Each baker has a quarter of the vote. Two votes for the oven make 50%, just short of a majority.',
            `Every baker gets a say, and work counts too. Half the vote is split equally among members. The other half follows the ${tokenLabel} they earned.`,
            `Only ${tokenLabel} count toward this result. Jo and Sam earned 60 of the 100 ${tokenLabel}, so their votes carry 60% of the weight.`,
          ][rule]}</p>
        </div>
        <div className={styles.links}>
          <Evidence label="See the math" title={approved ? `Why ${support}% yes?` : 'Why a tie?'} href="/docs/hybridVoting/" linkLabel="Read the voting guide">
            <div className={styles.breakdown}>
              <RuleButtons names={rules} selected={rule} onRule={onRule} label="Compare voting rules" />
              <VoteSlip rule={rule} tokenLabel={tokenLabel} votes={votes} support={support} approved={approved} />
            </div>
          </Evidence>
          <Link href="/docs/hybridVoting/" prefetch={false} className="pa-text-link">Voting guide →</Link>
        </div>
      </div>
    </>
  );
}
