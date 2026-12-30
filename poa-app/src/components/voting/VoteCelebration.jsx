import React from 'react';
import { Button } from '@chakra-ui/react';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { FiCheckCircle } from 'react-icons/fi';
import { CELEBRATION_HEADLINE, CELEBRATION_DONE } from '@/config/votingVocabularyCore';
import { TurnoutMeter } from '@/components/voting/meters/TurnoutMeter';
import { ResultBars } from '@/components/voting/ResultBars';
import styles from '@/components/voting/Ballot.module.css';

// Only shown after confirmation. Keep the personal allocation separate from
// the group totals, which may still be updating.
export function VoteCelebration({ poll, userVote, turnout, winningIndex, tallyNote, onDone }) {
  const indexes = userVote?.optionIndexes || [];

  return (
    <div className={styles.confirmation}>
      <div role="status">
        <h2><FiCheckCircle aria-hidden="true" />{CELEBRATION_HEADLINE}</h2>
        {indexes.map((idx, i) => (
          <div className={styles.labelRow} key={idx}>
            <strong>{poll.options?.[idx]?.name || `Option ${Number(idx) + 1}`}</strong>
            {indexes.length > 1 && userVote.optionWeights?.[i] != null && (
              <span>{Math.round(userVote.optionWeights[i])}% of your vote</span>
            )}
          </div>
        ))}
      </div>
      <TurnoutMeter {...turnout} variant="full" light />
      <div>
        <h3>Current results</h3>
        {tallyNote && <p className={styles.note}>{tallyNote}</p>}
        <ResultBars options={poll.options} winningIndex={winningIndex} light />
      </div>
      <Button {...commonsPrimaryProps} onClick={onDone} px={8}>
        {CELEBRATION_DONE}
      </Button>
    </div>
  );
}

export default VoteCelebration;
