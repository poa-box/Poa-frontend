import React from 'react';
import styles from '@/components/voting/Ballot.module.css';

// Participation only. The leaderboard cannot establish who missed a vote.
export function VoterRoster({ roster, live = false }) {
  const { voted = [], others = [] } = roster || {};
  if (!voted.length && (!live || !others.length)) return null;
  const names = voted.map(member => member.name).join(', ');
  return (
    <div className={styles.roster}>
      {voted.length > 0 && <div className={styles.people}>
        <span className={styles.avatars} aria-hidden="true">
          {voted.slice(0, 3).map(v => <span key={v.address}>{v.name?.slice(0, 1).toUpperCase()}</span>)}
        </span>
        {voted.length <= 3 ? <span>{names} voted</span> : (
          <details className={styles.disclosure}>
            <summary>See who voted ({voted.length})</summary>
            {names}
          </details>
        )}
      </div>}
      {live && others.length > 0 && (
        <details className={styles.disclosure}>
          <summary>No vote shown ({others.length})</summary>
          <div>From the current leaderboard. Some people may be ineligible or have a vote still being recorded.</div>
          {others.join(', ')}
        </details>
      )}
    </div>
  );
}

export default VoterRoster;
