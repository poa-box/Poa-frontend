import React, { startTransition } from 'react';
import { PiArrowLeft, PiArrowRight } from 'react-icons/pi';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import styles from '@/features/deployer/components/DeployerWizard.module.css';

export function NavigationButtons({
  onNext, onBack, nextLabel = 'Continue', backLabel = 'Back', nextDisabled = false,
  backDisabled = false, showBack = true, showNext = true, isLoading = false,
  isNextDisabled = false, secondaryAction,
}) {
  const { state, actions, STEPS } = useDeployer();
  const editing = state.returnToReview;
  return (
    <div className={styles.controls}>
      {showBack && !editing && <button type="button" className={styles.back}
        onClick={() => startTransition(onBack || actions.prevStep)}
        disabled={backDisabled || isLoading || state.currentStep === STEPS.TEMPLATE}>
        <PiArrowLeft aria-hidden="true" /> {backLabel}
      </button>}
      {secondaryAction && !editing && (
        <button type="button" className={styles.secondary} disabled={isLoading || secondaryAction.disabled}
          onClick={() => startTransition(secondaryAction.onClick)}>{secondaryAction.label}</button>
      )}
      {showNext && <button type="button" className={styles.next}
        disabled={nextDisabled || isNextDisabled || isLoading}
        onClick={() => startTransition(onNext || actions.nextStep)}>
        {isLoading ? 'Saving…' : editing ? 'Return to review' : nextLabel}
        <PiArrowRight aria-hidden="true" />
      </button>}
    </div>
  );
}

export default NavigationButtons;
