import React from 'react';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { isEqual, sampleVote } from '@/features/deployer/components/voting/votingWeights';
import s from '@/features/deployer/steps/DecisionSettings.module.css';

const rounded = value => Number(value.toFixed(2));
const percent = value => rounded(value) + '%';
// Compare what the reader can add up on screen. Keep the actual tally and outcome at full precision.
const matchesDisplay = (left, right, total) => rounded(rounded(left) + rounded(right)) === rounded(total);

const examples = {
  'student-org': 'Buy a new studio mic?',
  'worker-coop': 'Buy a second oven?',
  'open-source': 'Delay the next release?',
  'creative-collective': 'Rent a bigger gallery?',
  'community-dao': 'Plant fruit trees by the garden?',
  custom: 'Buy tools for the repair café?',
};

// Three tiny Poa portraits keep each sample ballot recognizable as the split moves.
function Portrait({ index }) {
  return (
    <svg aria-hidden="true" className={s.portrait} viewBox="0 0 42 42" fill="white" stroke="currentColor"
      strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="21" cy="21" r="20" fill={['#ffbd98', '#ceefc6', '#ffbad6'][index]} />
      <path d="M7 34Q10 9 21 9Q32 9 35 35Q21 47 7 34Z" />
      {index === 0 && <path d="M8 19L12 10Q24 4 29 13L33 18H8ZM10 17L5 21Q13 21 22 17" fill="var(--sky)" />}
      {index === 1 && <path d="M8 25V21C8 4 34 4 34 21V25M6 23H10V31H6ZM32 23H36V31H32Z" fill="var(--sun)" strokeWidth="2" />}
      {index === 2 && <path d="M12 14L9 10L14 11L15 6L18 10L22 6L21 12Z" fill="var(--sun)" />}
      {[15, 27].map(x => <g key={x}>
        <circle cx={x} cy="26" r="4.4" strokeWidth="1" />
        <circle cx={x + (1 - index)} cy="26" r="2.6" fill="currentColor" stroke="none" />
      </g>)}
      <path d="M19 31Q21 33 23 31" fill="none" />
    </svg>
  );
}

export function AdvancedVotingExample({ votingClasses, templateId, tokenLabel = DEFAULT_TOKEN_LABEL, threshold = 50, minimum = 0 }) {
  const { powers, voters, yes, no, outcome } = sampleVote(votingClasses, threshold, minimum);
  const equal = votingClasses.filter(isEqual).reduce((sum, row) => sum + row.slicePct, 0);
  const mixed = equal > 0 && equal < 100;
  const equalPart = equal / powers.length;
  const roundedTotal = !matchesDisplay(powers[1], powers[2], no);
  const result = {
    'Yes wins': 'Yes wins',
    'No wins': 'No wins',
    'No eligible votes': 'No one meets the balance rules.',
    'Too few voters': `${voters} voted. You need ${minimum}.`,
    'Tie': 'Tie. Neither side wins.',
    'Below the support threshold': `Neither side reached ${threshold}% support.`,
  };
  return (
    <div className={s.example}>
      <div className={s.exampleTitle}>
        <span className={s.eyebrow}>Example vote</span>
        <h3>{examples[templateId] || 'Buy shared tools?'}</h3>
        {equal < 100 && <span className={s.later}>After members earn {tokenLabel}</span>}
      </div>
      <table className={s.ballots} aria-label="Example ballots">
        <thead>
          <tr>
            <th scope="col">Voter</th>
            {mixed && <>
              <th scope="col" className={s.equalPart}>Equal</th>
              <th scope="col" className={s.workPart}>{tokenLabel}</th>
            </>}
            <th scope="col">Vote</th>
          </tr>
        </thead>
        <tbody>
          {['Alex', 'Jo', 'Sam'].map((name, i) => (
            <tr key={name}>
              <th scope="row">
                <div className={s.voter}>
                  <Portrait index={i} />
                  <span>{name}<small>{i ? 25 : 100} {tokenLabel}</small></span>
                </div>
              </th>
              {mixed && <>
                <td className={s.equalPart}>{percent(equalPart)}</td>
                <td className={s.workPart}><span aria-hidden="true">+</span>{percent(powers[i] - equalPart)}</td>
              </>}
              <td>
                {mixed && <span aria-hidden="true">{matchesDisplay(equalPart, powers[i] - equalPart, powers[i]) ? '=' : '≈'}</span>}
                {powers[i] ? <div className={s.voteTotal}><strong>{percent(powers[i])}</strong>{i ? 'No' : 'Yes'}</div> : 'No weight'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className={s.tally}>
        <span>Yes <strong>{percent(yes)}</strong></span>
        <span>No <strong>{roundedTotal && <span role="img" title="Rounded total" aria-label="approximately">≈</span>}{percent(no)}</strong></span>
        <strong role="status">{result[outcome]}</strong>
      </div>
      {yes + no < 99.99 && <p>Weight with no eligible votes stays unused.</p>}
    </div>
  );
}

export default AdvancedVotingExample;
