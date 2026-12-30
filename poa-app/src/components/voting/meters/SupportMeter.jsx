import React from 'react';
import { supportCopy } from '@/config/votingVocabularyCore';
import styles from '@/components/voting/Ballot.module.css';

// Only after voting or the deadline. The preview is not a final verdict,
// especially near the pass line where rounded percentages can be misleading.
export function SupportMeter({ supportPct = 0, thresholdPct = 0, leaderName = null, votedCount = null }) {
  const support = Math.max(0, Math.min(100, Number(supportPct) || 0));
  const threshold = Math.max(0, Math.min(100, Number(thresholdPct) || 0));
  const line = votedCount === 0
    ? `No votes were cast${threshold ? ` · passing needs over ${Math.round(threshold)}%` : ''}`
    : supportCopy(support, threshold);

  return (
    <div className={styles.meter} data-light="true">
      <div className={styles.labelRow}>
        <strong>{votedCount !== 0 && leaderName ? leaderName : 'Support'}</strong>
        <span>{line}</span>
      </div>
      <div className={styles.track} role="progressbar" aria-label="Support"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(support)} aria-valuetext={line}>
        <span style={{ width: `${support}%` }} />
        {threshold > 0 && <i style={{ left: `${threshold}%` }} />}
      </div>
    </div>
  );
}

export default SupportMeter;
