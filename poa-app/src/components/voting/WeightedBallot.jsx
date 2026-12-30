import React from 'react';
import { FiMinus, FiPlus } from 'react-icons/fi';
import styles from '@/components/voting/Ballot.module.css';

const STEP = 5;
const COLORS = ['#7752c7', '#127c61', '#286cbb', '#b45132', '#b13778', '#6d6595'];

// The ballot accepts whole points. Keep the largest and smallest allocations
// within one point, even when 100 cannot be divided exactly.
export function evenWeights(count) {
  if (count <= 0 || count > 100) return {};
  const base = Math.floor(100 / count);
  const remainder = 100 % count;
  const weights = {};
  for (let i = 0; i < count; i++) weights[i] = base + (i < remainder ? 1 : 0);
  return weights;
}

export function WeightedBallot({ options = [], value = {}, onChange, disabled = false }) {
  const used = Object.values(value).reduce((sum, n) => sum + Number(n), 0);
  const remaining = Math.max(0, 100 - used);

  function setWeight(index, requested) {
    if (disabled) return;
    const next = { ...value };
    const available = Number(value[index] || 0) + remaining;
    const points = Math.max(0, Math.min(requested, available));
    if (points) next[index] = points;
    else delete next[index];
    onChange?.(next);
  }

  return (
    <div className={styles.ballot}>
      <div className={styles.budget}>
        <div className={styles.labelRow}>
          <div role="status" aria-atomic="true">
            <strong>{used} of 100 points</strong>
            <span>{remaining ? ` · ${remaining} left` : ' · Ready'}</span>
          </div>
          <div>
            <button type="button" onClick={() => onChange?.(evenWeights(options.length))}
              disabled={disabled || !options.length || options.length > 100}>
              Split evenly
            </button>
            <button type="button" onClick={() => onChange?.({})} disabled={disabled || !used}>Clear</button>
          </div>
        </div>
        <div className={styles.segments} aria-hidden="true">
          {options.map((option, i) => value[i] > 0 && (
            <span key={option.id || i} style={{ width: `${value[i]}%`, background: COLORS[i % COLORS.length] }} />
          ))}
        </div>
      </div>
      {options.map((option, index) => {
        const points = Number(value[index]) || 0;
        const available = remaining + points;
        return (
          <div className={styles.allocation} key={option.id || index} style={{ '--accent': COLORS[index % COLORS.length] }}>
            <div className={styles.optionLabel}>
              <span>{option.name}</span>
              <strong>{points}%</strong>
            </div>
            <div className={styles.controls}>
              <input type="range" min={0} max={100} step={1} value={points} disabled={disabled}
                aria-label={`Allocate points to ${option.name}`} aria-valuetext={`${points} of 100 points`}
                onChange={event => setWeight(index, event.target.valueAsNumber)} />
              <button type="button" aria-label={`Remove ${Math.min(points, STEP)} points from ${option.name}`}
                onClick={() => setWeight(index, points - STEP)} disabled={disabled || !points}>
                <FiMinus aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Add ${Math.min(remaining, STEP)} points to ${option.name}`}
                onClick={() => setWeight(index, points + STEP)} disabled={disabled || !remaining}>
                <FiPlus aria-hidden="true" />
              </button>
              <button type="button" aria-label={`Add remaining points to ${option.name}`}
                onClick={() => setWeight(index, available)} disabled={disabled || !remaining}>
                Add rest
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Preserve index order and only submit allocated options.
export function weightedPairs(value = {}) {
  const entries = Object.entries(value)
    .map(([k, w]) => [Number(k), Number(w) || 0])
    .filter(([, w]) => w > 0)
    .sort((a, b) => a[0] - b[0]);
  return {
    optionIndexes: entries.map(([i]) => i),
    optionWeights: entries.map(([, w]) => w),
  };
}

export default WeightedBallot;
