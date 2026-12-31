import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, useDisclosure } from '@chakra-ui/react';
import { PiArrowDown, PiArrowRight, PiUserCircle } from 'react-icons/pi';
import SignInModal from '@/components/passkey/SignInModal';
import SolidarityOnboardingModal from '@/components/passkey/SolidarityOnboardingModal';
import { useAuth } from '@/context/authState';
import { getNetworkByChainId } from '@/config/networks';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { validateDeployerState } from '@/features/deployer/validation/schemas';
import { validateAccessV2Representability } from '@/features/deployer/utils/deploymentMapperV2';
import { sponsorshipIssue } from '@/features/deployer/validation/sponsorship';
import NavigationButtons from '@/features/deployer/components/common/NavigationButtons';
import { DeployerUsernameSection } from '@/features/deployer/components/review/DeployerUsernameSection';
import { PasskeySetupReview } from '@/features/deployer/components/review/PasskeySetupReview';
import { SetupSummary } from '@/features/deployer/components/review/SetupSummary';
import { Details, Lines } from '@/features/deployer/components/review/ReviewDetails';
import styles from '@/features/deployer/components/review/Review.module.css';

function SignIn() {
  const create = useDisclosure();
  const signIn = useDisclosure();
  return <>
    <div>
      <h2>Launch with your account</h2>
      <p>Use a passkey or wallet. You’ll see fees first.</p>
    </div>
    <div className={styles.actions}>
      <button type="button" className={styles.primary} onClick={create.onOpen}>Create account</button>
      <button type="button" className={styles.secondary} onClick={signIn.onOpen}>Sign in</button>
    </div>
    {create.isOpen && <SolidarityOnboardingModal variant="founder" isOpen onClose={create.onClose} />}
    <SignInModal variant="marketing" isOpen={signIn.isOpen} onClose={signIn.onClose} onCreateAccount={create.onOpen} />
  </>;
}

function LaunchAccount({ auth, blocked, onDeploy }) {
  const { state, actions } = useDeployer();
  const [username, setUsername] = useState('');
  const [copyState, setCopyState] = useState('');
  const handleReady = useCallback((name, ready) => setUsername(ready ? name : ''), []);
  const address = auth.accountAddress;
  const disabled = blocked || !username || !onDeploy;
  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(address);
      setCopyState('copied');
    } catch {
      setCopyState('manual');
    }
  }
  return <>
    <div>
      <div className={styles.accountLine}>
        <PiUserCircle size={20} aria-hidden />
        {auth.isPasskeyUser ? 'Passkey' : 'Wallet'} · {address.slice(0, 6)}…{address.slice(-4)}
        <button className={styles.edit} type="button" onClick={copyAddress} onBlur={() => setCopyState(value => value === 'copied' ? '' : value)}>
          <span aria-live="polite">{copyState === 'copied' ? 'Address copied' : 'Copy address'}</span>
        </button>
      </div>
      {copyState === 'manual' && <p role="status">Select and copy your address <code>{address}</code></p>}
      <DeployerUsernameSection onUsernameReady={handleReady} />
      <PasskeySetupReview passkey={auth.isPasskeyUser ? auth.passkeyState : null}
        chainId={state.selectedChainId} paymaster={state.paymaster}
        onDefer={() => actions.updatePaymaster({ fundingAmountEth: '0' })} />
      {blocked && <p>Fix the issues above to continue.</p>}
    </div>
    <button className={styles.primary} type="button" disabled={disabled}
      onClick={() => !disabled && onDeploy({ deployerUsername: username })}>
      Preview launch<PiArrowRight aria-hidden />
    </button>
  </>;
}

function LaunchStatus({ status, result, message, name, onCheckStatus, onDeploySuccess, onLeavePending, busy }) {
  const heading = useRef(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState('');
  const success = status === 'success';
  const pending = status === 'pending';
  const entering = status === 'transitioning';
  const network = result?.chainId && getNetworkByChainId(result.chainId);
  useEffect(() => { heading.current?.focus?.(); }, [status]);

  async function check() {
    if (checking || busy || !onCheckStatus) return;
    setChecking(true);
    setCheckError('');
    try {
      await onCheckStatus();
    } catch {
      setCheckError('We couldn’t check the launch. Try checking again in a moment.');
    } finally {
      setChecking(false);
    }
  }

  return <section className={styles.outcome}>
    {success && <Image src="/images/poa-hardhat.webp" alt="" />}
    <h1 tabIndex={-1} ref={heading}>
      {success ? `${name} is live` : pending ? 'Waiting for confirmation' : entering ? `Opening ${name}` : `Launching ${name}`}
    </h1>
    <p role="status">{success ? 'Your team now has a place to work and make decisions together.'
      : message || (pending ? `We sent the launch request for ${name}. Check here for an update.` : 'Please keep this page open.')}</p>
    {pending && <>
      <button className={styles.primary} type="button" disabled={checking || busy || !onCheckStatus} onClick={check}>
        {checking || busy ? 'Checking…' : 'Check status'}
      </button>
      {checkError && <p role="alert">{checkError}</p>}
      {onLeavePending && <div className={styles.resume}>
        <button type="button" className={styles.edit} onClick={onLeavePending}>Leave for now</button>
        <p>Return to organization setup in this tab with the same account to check your launch.</p>
      </div>}
    </>}
    {success && <button className={styles.primary} type="button" onClick={() => onDeploySuccess?.()}>
      Go to your organization<PiArrowRight aria-hidden />
    </button>}
    {(pending || success) && result && <Details title="Launch details">
      <Lines rows={[
        ['Organization', name], network && ['Network', network.name],
        result.kind && ['Account', result.kind === 'passkey' ? 'Passkey' : 'Wallet'],
        result.orgId && ['Organization ID', result.orgId],
        result.hash && ['Request ID', result.hash],
        result.txHash && result.txHash !== result.hash && ['Confirmation ID', result.txHash],
      ]} />
    </Details>}
  </section>;
}

export function ReviewStep({
  onDeploy, isDeploying = false, isWalletConnected = false, isAuthHydrated,
  deploymentStatus = 'idle', launchMessage, deploymentResult, onCheckStatus, onDeploySuccess, onLeavePending,
}) {
  const { state, actions, selectors } = useDeployer();
  const auth = useAuth();
  const hydrated = isAuthHydrated !== false && auth.isAuthHydrated !== false;
  const address = hydrated && isWalletConnected ? auth.accountAddress : null;
  const network = getNetworkByChainId(selectors.getSelectedChainId());
  const name = state.organization.name || 'your organization';
  const failed = ['error', 'failed'].includes(deploymentStatus);
  const locked = ['success', 'pending', 'transitioning'].includes(deploymentStatus);
  const preparing = isDeploying || ['preparing', 'deploying'].includes(deploymentStatus);
  const validation = validateDeployerState(state);
  const config = validateAccessV2Representability(state, address);
  const feeIssue = state.paymaster && sponsorshipIssue(state);
  const errors = [...new Set([...Object.values(validation.errors).flat(), ...config.errors, feeIssue].filter(Boolean))];
  const blocked = !validation.isValid || !config.isValid || !network || Boolean(feeIssue);
  const failure = useRef(null);
  const account = useRef(null);
  useEffect(() => {
    if (failed && !preparing) failure.current?.focus?.();
  }, [failed, preparing]);

  return <div className={styles.review}>
    {(locked || preparing) && <LaunchStatus status={locked ? deploymentStatus : 'deploying'}
      result={deploymentResult} message={launchMessage} name={deploymentResult?.orgName || name}
      onCheckStatus={onCheckStatus} onDeploySuccess={onDeploySuccess} onLeavePending={onLeavePending} busy={isDeploying} />}
    {!locked && <div hidden={preparing}>
      <header>
        {!preparing && <h1>Review {name}</h1>}
        {hydrated && <button type="button" className={`${styles.edit} ${styles.jump}`}
          onClick={() => account.current?.focus()}>
          {address ? 'Your account and launch preview' : 'Sign in or create an account'} <PiArrowDown aria-hidden />
        </button>}
      </header>
      {blocked && <div className={styles.error} role="alert">
        <strong>Before you launch</strong>
        <ul>
          {errors.map(error => <li key={error}>{error.replace(/Token ticker/gi, 'Reward short name').replace(/Token name/gi, 'Reward name')}</li>)}
          {!network && <li>Choose a network in Tools.</li>}
        </ul>
      </div>}
      <SetupSummary state={state} address={address} network={network}
        template={selectors.getSelectedTemplate?.()?.name} goToStep={actions.goToStep} />
      {failed && <div ref={failure} tabIndex={-1} role="alert" className={styles.error}>{launchMessage || 'Launch failed. Review your setup and try again.'}</div>}
      <section ref={account} tabIndex={-1} className={styles.account} aria-label="Launch account">
        {!hydrated ? <p role="status">Checking your account…</p> : address
          ? <LaunchAccount key={address} auth={auth} blocked={blocked || preparing} onDeploy={onDeploy} />
          : <SignIn />}
      </section>
      <NavigationButtons onBack={actions.prevStep} showNext={false} />
    </div>}
  </div>;
}

export default ReviewStep;
