import React, { useEffect, useRef } from 'react';
import { Button, Radio, RadioGroup } from '@chakra-ui/react';
import { PiArrowLeft } from 'react-icons/pi';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { NavigationButtons } from '@/features/deployer/components/common';
import { GrowthPathVisualizer } from '@/features/deployer/components/governance/GrowthPathVisualizer';
import styles from './Tailoring.module.css';

export function DiscoveryQuestions({ template, onSkip, onSeeRecommendation, onBack }) {
  const { state, actions } = useDeployer();
  const { currentQuestionIndex, discoveryAnswers, selfAssessmentAnswers } = state.templateJourney;
  // Use a single sequence so Previous can cross the planning/discovery boundary.
  const planning = template.selfAssessment || [];
  const questions = [...planning, ...template.discoveryQuestions];
  const index = Math.min(currentQuestionIndex, questions.length - 1);
  const assessing = index < planning.length;
  const answers = assessing ? selfAssessmentAnswers : discoveryAnswers;
  const question = questions[index];
  const selected = question.options.find(option => option.value === answers[question.id]);
  const last = index === questions.length - 1;
  const heading = useRef(null);

  useEffect(() => {
    heading.current?.focus?.();
  }, [question]);

  function answer(value) {
    if (assessing) {
      actions.setSelfAssessmentAnswer(question.id, value);
    } else {
      actions.setDiscoveryAnswer(question.id, value);
    }
  }

  return (
    <div className={styles.root}>
      <div className={styles.links}>
        <Button variant="unstyled" className={styles.link} leftIcon={<PiArrowLeft />} onClick={onBack}>
          Back to templates
        </Button>
        <Button variant="unstyled" className={styles.link} onClick={onSkip}>
          {state.ui.templateApplied ? 'Keep current rules' : 'Use template defaults'}
        </Button>
      </div>
      <p className={styles.label}>
        {template.variations ? 'Question' : 'Planning'} {index + 1} of {questions.length}
      </p>
      <h1 id="tailoring-question" ref={heading} tabIndex={-1}>{question.question}</h1>
      <p className={styles.subhead}>
        {template.variations
          ? 'You’ll see suggested voting rules before applying them.'
          : 'Your answers won’t change your settings.'}
      </p>
      <RadioGroup key={question.id} aria-labelledby="tailoring-question" value={selected?.value || ''} onChange={answer}>
        <div className={styles.options}>
          {question.options.map(option => (
            <Radio key={option.value} value={option.value} size="lg" colorScheme="blackAlpha"
              borderColor="var(--steel)"
              _checked={{ bg: 'var(--ink)', color: 'white', borderColor: 'var(--ink)' }}>
              {option.label}
            </Radio>
          ))}
        </div>
      </RadioGroup>
      {selected?.feedback && <p className={styles.tip} role="status">{selected.feedback}</p>}
      <NavigationButtons
        showBack={false}
        secondaryAction={index > 0 ? {
          label: 'Previous',
          onClick: () => actions.setCurrentQuestionIndex(index - 1),
        } : undefined}
        nextDisabled={!selected}
        onNext={last ? onSeeRecommendation : () => actions.setCurrentQuestionIndex(index + 1)}
        nextLabel={!last ? 'Next' : template.variations ? 'See suggested rules' : 'Continue to details'}
      />
      <GrowthPathVisualizer template={template} />
    </div>
  );
}

export default DiscoveryQuestions;
