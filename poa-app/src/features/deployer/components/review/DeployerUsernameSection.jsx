import React, { useEffect, useId } from 'react';
import { useDeployerUsername } from '@/features/deployer/hooks/useDeployerUsername';
import styles from './Review.module.css';

export function DeployerUsernameSection({ onUsernameReady }) {
  const id = useId();
  const {
    existingUsername, isLoading, existingError, inputUsername, setInputUsername,
    validationState, availabilityFailed, isReady, finalUsername, retry,
  } = useDeployerUsername();

  useEffect(() => {
    onUsernameReady?.(finalUsername, isReady);
  }, [finalUsername, isReady, onUsernameReady]);

  const retryButton = <button type="button" className={styles.edit} onClick={retry}>Try again</button>;
  if (isLoading) return <p role="status">Checking your username…</p>;
  if (existingError) return <div role="alert">{existingError} {retryButton}</div>;
  if (existingUsername) return <h2>@{existingUsername}</h2>;

  const error = inputUsername && validationState.error;
  return (
    <>
      <label htmlFor={id}><strong>Choose your username</strong></label>
      <input id={id} required autoCapitalize="none" autoComplete="off" spellCheck={false}
        value={inputUsername} onChange={event => setInputUsername(event.target.value)}
        aria-invalid={Boolean(error)} aria-describedby={id + '-hint'} />
      <p id={id + '-hint'} role="status">
        {error || (validationState.isChecking ? 'Checking availability…' : isReady
          ? `You’ll launch as @${finalUsername}.`
          : 'Use 3–32 letters, numbers or underscores.')}
      </p>
      {availabilityFailed && retryButton}
    </>
  );
}

export default DeployerUsernameSection;
