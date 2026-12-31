import React, { startTransition, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { PiCheckBold, PiSlidersHorizontal, PiWarningCircle, PiX } from 'react-icons/pi';
import { MarketingRoot } from '@/components/marketing/primitives';
import SignInModal from '@/components/passkey/SignInModal';
import SolidarityOnboardingModal from '@/components/passkey/SolidarityOnboardingModal';
import { useDeployer, STEPS } from '@/features/deployer/context/DeployerContext';
import { getRichTemplateById } from '@/features/deployer/templates';
import LegacyDraftNotice from '@/features/deployer/components/LegacyDraftNotice';
import TemplatePicker from '@/features/deployer/steps/TemplatePicker';
import TemplateStep from '@/features/deployer/steps/TemplateStep';
import IdentityStep from '@/features/deployer/steps/IdentityStep';
import TeamStep from '@/features/deployer/steps/TeamStep';
import GovernanceStep from '@/features/deployer/steps/GovernanceStep';
import SettingsStep from '@/features/deployer/steps/SettingsStep';
import ReviewStep from '@/features/deployer/steps/ReviewStep';
import styles from './DeployerWizard.module.css';

const steps = [
  ['Template', TemplateStep],
  ['Details', IdentityStep],
  ['Roles', TeamStep],
  ['Voting', GovernanceStep],
  ['Tools', SettingsStep],
  ['Review', ReviewStep],
];
const advancedOptions = {
  [STEPS.TEAM]: 'Edit a role for task settings',
  [STEPS.GOVERNANCE]: 'Edit voting classes',
  [STEPS.SETTINGS]: 'Adjust fee limits',
};

function Progress({ current, reached, locked, onStep }) {
  const { selectors } = useDeployer();
  return (
    <nav className={styles.progress} aria-label="Setup progress">
      {steps.map(([label], index) => {
        const active = index === current;
        const visited = !active && index <= reached;
        const invalid = visited && !selectors.getStepValidationStatus(index).isValid;
        // Advancing via a visited step must also validate and normalize the profile.
        const submitDetails = visited && current === STEPS.IDENTITY && index > current;
        const complete = visited && !invalid && index < STEPS.LAUNCH;
        return (
          <button key={label} type={submitDetails ? 'submit' : 'button'}
            form={submitDetails ? 'setup-details' : undefined} value={index} disabled={!visited || locked}
            data-status={invalid ? 'invalid' : complete ? 'complete' : undefined}
            aria-current={active ? 'step' : undefined}
            aria-label={label + (invalid ? ', needs attention' : complete ? ', complete' : '')}
            onClick={submitDetails ? undefined : () => onStep(index)}>
            <span aria-hidden="true">
              {invalid ? <PiWarningCircle size={20} /> : complete ? <PiCheckBold size={15} /> : index + 1}
            </span>
            {label}
          </button>
        );
      })}
    </nav>
  );
}

export function DeployerWizard({
  onExit, isAuthHydrated, onAccount, onDeployStart, onDeploySuccess, deployerAddress,
  deploymentStatus = 'idle', deploymentResult, launchMessage, onCheckStatus, onLeavePending,
}) {
  const { state, actions } = useDeployer();
  const [auth, setAuth] = useState(null);
  const [questions, setQuestions] = useState(false);
  const [reached, setReached] = useState(state.currentStep);
  const heading = useRef(null);
  const content = useRef(null);
  const selectedId = state.ui.selectedTemplate;
  const advanced = state.ui.mode === 'advanced';
  const reviewing = ['success', 'pending', 'transitioning', 'deploying'].includes(deploymentStatus);
  const step = reviewing ? STEPS.LAUNCH : state.currentStep;
  const template = getRichTemplateById(selectedId);
  const picking = step === STEPS.TEMPLATE && (!questions || !template);
  const showAdvanced = advancedOptions[step] && (step !== STEPS.SETTINGS || state.paymaster.enabled);
  const screen = picking ? 'picker' : step;
  const Current = steps[step][1];
  const lastScreen = useRef(screen);

  useEffect(() => {
    setReached(previous => Math.max(previous, step));
  }, [step]);

  useEffect(() => {
    // On first load, leave focus and scroll restoration to the browser.
    if (lastScreen.current === screen) return;
    lastScreen.current = screen;
    const target = picking ? heading.current : content.current;
    if (!target) return;
    target.focus({ preventScroll: true });
    // The app shell and standalone page may have different scrolling ancestors.
    target.closest('[data-setup-root]')?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [screen, picking]);

  function choose(template, tailor = false) {
    if (template.id === selectedId && state.ui.templateApplied && !tailor) {
      actions.nextStep();
      return;
    }
    if (template.id !== selectedId) {
      actions.selectTemplate(template.id);
      setReached(STEPS.TEMPLATE);
    }
    actions.resetTemplateJourney();
    if (tailor) setQuestions(true);
    else {
      actions.applyTemplate(template.id);
      actions.nextStep();
    }
  }

  const modals = <>
    {auth === 'create' && <SolidarityOnboardingModal variant="founder" isOpen onClose={() => setAuth(null)} />}
    <SignInModal variant="marketing" isOpen={auth === 'signIn'}
      onClose={() => setAuth(null)} onCreateAccount={() => setAuth('create')} />
  </>;
  const notice = <LegacyDraftNotice state={state} onReset={actions.resetState} />;

  if (picking) {
    return <div data-setup-root="">
      <TemplatePicker
        headingRef={heading} selectedId={selectedId} onUse={template => choose(template)}
        onQuestions={template => choose(template, true)}
        onRestartQuestions={state.ui.templateApplied ? () => choose(template, true) : undefined}
        onExit={onExit} connected={!!deployerAddress} isAuthHydrated={isAuthHydrated}
        onAccount={onAccount} onSignIn={() => setAuth('signIn')} onCreate={() => setAuth('create')}>
        {notice}
      </TemplatePicker>
      {modals}
    </div>;
  }

  return (
    <MarketingRoot className={styles.shell} data-setup-root="">
      <header className={styles.header}>
        <button type="button" aria-label="Poa home" disabled={reviewing} onClick={() => onExit('/')}>
          <Image src="/images/poa_logo.webp" priority width={65} height={49} alt="Poa" />
        </button>
        <span className={styles.caption}>{template && !reviewing ? template.name + ' setup' : 'Organization setup'}</span>
        {!reviewing && <>
          {isAuthHydrated && !deployerAddress &&
            <button type="button" className={styles.signIn} onClick={() => setAuth('signIn')}>Sign in</button>}
          <button type="button" className={styles.exit} onClick={() => onExit('/')}>Exit <PiX /></button>
        </>}
      </header>
      <div className={step === STEPS.TEMPLATE ? styles.questions : styles.layout} data-template={selectedId}>
        {/* Enter uses the first submit button in document order, ahead of any visited steps. */}
        {step === STEPS.IDENTITY && <button type="submit" form="setup-details" hidden>Continue</button>}
        {step !== STEPS.TEMPLATE && <aside className={styles.rail}>
            <Progress current={step} reached={reached} locked={reviewing}
              onStep={index => startTransition(() => {
                setQuestions(false);
                actions.goToStep(index);
              })} />
            {showAdvanced && <div className={styles.advanced}>
              <button className={styles.mode} type="button" aria-pressed={advanced} aria-describedby="advanced-options"
                onClick={() => actions.setUIMode(advanced ? 'simple' : 'advanced')}>
                <PiSlidersHorizontal aria-hidden="true" size={19} />Advanced
                <span aria-hidden="true" />
              </button>
              <p id="advanced-options">{advancedOptions[step]}</p>
            </div>}
        </aside>}
        <main ref={content} className={styles.content} tabIndex={-1}>
          {notice}
          {step === STEPS.LAUNCH ? (
            <ReviewStep
              onDeploy={onDeployStart} isDeploying={deploymentStatus === 'deploying'}
              isWalletConnected={!!deployerAddress} isAuthHydrated={isAuthHydrated}
              launchMessage={launchMessage} deploymentResult={deploymentResult}
              deploymentStatus={deploymentStatus} onDeploySuccess={onDeploySuccess}
              onCheckStatus={onCheckStatus} onLeavePending={onLeavePending} />
          ) : step === STEPS.TEMPLATE ? (
            <TemplateStep onBack={() => setQuestions(false)} onFinish={() => {
              setQuestions(false);
              actions.nextStep();
            }} />
          ) : <Current />}
        </main>
      </div>
      {modals}
    </MarketingRoot>
  );
}

export default DeployerWizard;
