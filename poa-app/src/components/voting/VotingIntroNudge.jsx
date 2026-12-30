import React, { useEffect } from 'react';
import { NUDGE_COPY } from '@/lib/voting/votingIntro';
import styles from '@/components/voting/Voting.module.css';

// The permanent trigger also opens the guide on the first and third visits.
// Keep it mounted and focused when the hint retires.
export function VotingIntroNudge({ variant, onDismiss, children }) {
  const copy = NUDGE_COPY[variant];

  useEffect(() => {
    if (!copy) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onDismiss();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [copy, onDismiss]);

  return (
    <div className={copy ? styles.prompt : undefined}>
      {copy && <p>{copy.title}</p>}
      {children}
      {copy && <button type="button" className={styles.action} onClick={onDismiss}>{copy.dismiss}</button>}
    </div>
  );
}

export default VotingIntroNudge;
