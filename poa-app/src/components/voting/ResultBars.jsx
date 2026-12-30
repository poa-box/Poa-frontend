import React from 'react';
import { FiCheckCircle } from 'react-icons/fi';
import { VisuallyHidden } from '@chakra-ui/react';
import styles from '@/components/voting/Ballot.module.css';

// A split ballot counts one voter on each selected option. Its weighted
// percentage is a separate measurement and cannot fill in a missing count.
function voterCount(value) {
  const count = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value;
  return Number.isSafeInteger(count) && count >= 0 ? count : null;
}

function readPercentage(value) {
  const percent = typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : value;
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null;
}

// Callers withhold these totals until the viewer votes or voting ends.
// A live leader may be highlighted, but only a recorded winner gets a seal.
export function ResultBars({
  options = [],
  winningIndex = null,
  winnerConfirmed = false,
  userIndexes = [],
  userWeights = [],
  maxRows,
  size = 'md',
  light = true,
  earlyCaption = null,
  tallyNote = null,
}) {
  const allocations = new Map((userIndexes || []).map((index, i) => [Number(index), readPercentage(userWeights?.[i])]));
  const indexed = options.map((option, index) => ({
    option, index,
    voters: option.tallyUnavailable ? null : voterCount(option.displayVotes) ?? voterCount(option.votes),
    percentage: option.tallyUnavailable ? null : readPercentage(option.percentage),
  }));
  let shown = indexed;
  if (maxRows && indexed.length > maxRows) {
    shown = [...indexed].sort((a, b) => (b.percentage ?? -1) - (a.percentage ?? -1)).slice(0, maxRows);
    // A recorded tie-break can put the winner outside the preview's top N.
    if (winnerConfirmed && winningIndex != null && indexed[winningIndex] && !shown.some(s => s.index === winningIndex)) {
      shown[shown.length - 1] = indexed[winningIndex];
    }
  }
  const hidden = indexed.length - shown.length;
  // Keep each choice and the viewer's own allocation when no totals are known.
  // Explain missing data once. A partial read still labels the affected rows.
  const noTotals = indexed.length > 1 && indexed.every(row => row.voters == null && row.percentage == null);
  // Use an extra decimal if whole percentages make a complete ballot look
  // like it adds up to 99% or 101%. Never assign a rounding point to a tie.
  const complete = !hidden && indexed.length > 1 && indexed.every(row => !row.option.approximate && row.percentage != null);
  const sum = scale => indexed.reduce((total, row) => total + Math.round(row.percentage * scale), 0);
  const useTenths = complete && indexed.some(row => row.percentage > 0) && sum(1) !== 100;
  const scale = useTenths ? 10 : 1;

  return (
    <div className={styles.results} data-size={size} data-light={light}>
      {(tallyNote || noTotals) && <p className={styles.note}>{tallyNote || 'Votes unavailable'}</p>}
      {earlyCaption && <p className={styles.note}>{earlyCaption}</p>}
      {shown.map(({ option, index, voters, percentage }) => {
        const leader = index === winningIndex;
        const weight = allocations.get(index);
        return (
          <div key={option.id || index} data-leader={leader || undefined}>
            <div className={styles.resultLine}>
              <div className={styles.choice}>
                <span>{option.name}</span>
                {winnerConfirmed && leader && (
                  <>
                    <FiCheckCircle aria-hidden="true" />
                    <VisuallyHidden as="span"> (winner)</VisuallyHidden>
                  </>
                )}
                {allocations.has(index) && (
                  <span className={styles.pick}>
                    {weight != null && weight < 100 ? `${Math.round(weight)}% of your vote` : 'Your vote'}
                  </span>
                )}
              </div>
              {!noTotals && (
                <div className={styles.figures}>
                  <span>{voters == null ? 'Votes unavailable' : `${voters} ${voters === 1 ? 'voter' : 'voters'}`}</span>
                  <strong>{percentage == null ? '—' : `${option.approximate ? '~' : ''}${Math.round(percentage * scale) / scale}%`}</strong>
                </div>
              )}
            </div>
            {percentage != null && (
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: `${percentage}%` }} />
              </div>
            )}
          </div>
        );
      })}
      {useTenths && sum(10) !== 1000 && <p className={styles.note}>Percentages are rounded.</p>}
      {hidden > 0 && <p className={styles.note}>+{hidden} more {hidden === 1 ? 'option' : 'options'}</p>}
    </div>
  );
}

export default ResultBars;
