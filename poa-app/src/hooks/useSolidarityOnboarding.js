/** Account-only passkey registration through PaymasterHub on Gnosis. */
import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useEnrollmentScope, enrollmentInitiator } from '@/hooks/useEnrollmentScope';
import { useEnrollmentRecovery } from '@/hooks/useEnrollmentRecovery';
import { removePendingCredential } from '@/services/web3/passkey/passkeyStorage';
import { getRegistrationTerms, registrationNetwork } from '@/services/web3/passkey/automaticSponsorship';
import { useAuth } from '@/context/authState';
import {
  createPasskeyOnboardingService,
  OnboardingStep,
  STEP_MESSAGES,
} from '@/services/web3/domain/PasskeyOnboardingService';
import { createChainClients } from '@/services/web3/utils/chainClients';

const { chainId: SOLIDARITY_CHAIN_ID, registryAddress, factoryAddress, paymasterAddress } = registrationNetwork;

const source = Object.freeze({ chainId: SOLIDARITY_CHAIN_ID, registryAddress, factoryAddress,
  orgId: null, targetAddress: registryAddress, flow: 'onboarding' });

export function useSolidarityOnboarding(isOpen = true) {
  const auth = useAuth();
  const { activatePasskey } = auth;

  const completedActivation = useRef(null);
  const [step, setStep] = useState(OnboardingStep.IDLE);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [isOnboarding, setIsOnboarding] = useState(false);

  const [check, setCheck] = useState(0);
  const [hasCoverage, setHasCoverage] = useState(false);
  const [solidarityLoading, setSolidarityLoading] = useState(true);
  const refreshCoverage = useCallback(() => setCheck(value => value + 1), []);

  // Create Gnosis-specific clients for the UserOp
  const gnosisClients = useMemo(() => createChainClients(SOLIDARITY_CHAIN_ID), []);
  const publicClient = gnosisClients?.publicClient;
  const bundlerClient = gnosisClients?.bundlerClient;

  // Global coverage depends on the daily policy as well as the shared balance.
  // Check only when this dialog opens. Pending setup recovery remains available.
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setSolidarityLoading(true);
    setHasCoverage(false);
    getRegistrationTerms({ ...registrationNetwork, publicClient, bundlerClient })
      .then(() => { if (alive) setHasCoverage(true); })
      .catch(() => { if (alive) setHasCoverage(false); })
      .finally(() => { if (alive) setSolidarityLoading(false); });
    return () => { alive = false; };
  }, [isOpen, publicClient, bundlerClient, check]);

  // Check if all required infrastructure is available
  const isReady = Boolean(
    isOpen && !solidarityLoading && auth.isAuthHydrated !== false &&
    publicClient &&
    bundlerClient &&
    factoryAddress &&
    paymasterAddress &&
    registryAddress &&
    hasCoverage
  );

  const { guard, scope } = useEnrollmentScope(auth, [SOLIDARITY_CHAIN_ID, registryAddress, factoryAddress, paymasterAddress]);

  useEffect(() => {
    const completed = completedActivation.current;
    completedActivation.current = null;
    if (completed && completed.accountAddress?.toLowerCase() === auth.accountAddress?.toLowerCase()
      && auth.isPasskeyUser && completed.source === JSON.stringify(source)) {
      setIsOnboarding(false); return;
    }
    setStep(OnboardingStep.IDLE); setError(null); setResult(null); setIsOnboarding(false);
  }, [scope, auth.accountAddress, auth.isPasskeyUser]);
  const onConfirmed = useCallback(value => { guard(); completedActivation.current = { accountAddress: value.accountAddress, source: JSON.stringify(source) }; setResult(value); setStep(OnboardingStep.SUCCESS); }, [guard]);
  const recovery = useEnrollmentRecovery({ auth, source, guard, onConfirmed });

  const stepMessage = STEP_MESSAGES[step] || '';

  /**
   * Start the solidarity-funded onboarding flow.
   * @param {string} displayName - Display name for the WebAuthn credential
   */
  const startOnboarding = useCallback(async (displayName) => {
    guard();
    if (!isReady) {
      setError(new Error('We can’t cover account setup right now. Please try again later.'));
      return;
    }

    setIsOnboarding(true);
    setError(null);
    setResult(null);

    try {
      const service = createPasskeyOnboardingService({
        publicClient,
        bundlerClient,
        factoryAddress,
        registryAddress,
        paymasterAddress,
        mode: 'solidarity',
        chainId: SOLIDARITY_CHAIN_ID, scopeGuard: guard, initiator: enrollmentInitiator(auth),
      });

      const onboardResult = await service.onboard(displayName, (newStep, data) => {
        guard();
        setStep(newStep);
        if (newStep === OnboardingStep.ERROR) {
          setError(data?.error || new Error('Unknown error'));
        }
      });

      guard();
      onConfirmed(onboardResult);

      // Save credential and activate passkey auth
      await activatePasskey({
        credentialId: onboardResult.credentialId,
        rawCredentialId: onboardResult.rawCredentialId,
        publicKeyX: onboardResult.publicKeyX,
        publicKeyY: onboardResult.publicKeyY,
        accountAddress: onboardResult.accountAddress,
        salt: onboardResult.salt,
        credentialChainId: SOLIDARITY_CHAIN_ID,
      });

      removePendingCredential(onboardResult.accountAddress, source);
      return onboardResult;

    } catch (err) {
      try { guard(); } catch { return; }
      if (err.name === 'NotAllowedError' || err.message?.includes('NotAllowedError')) {
        setError(new Error('Passkey creation was cancelled.'));
      } else {
        setError(err);
      }
      setStep(OnboardingStep.ERROR);
    } finally {
      try { guard(); setIsOnboarding(false); } catch { /* New scope owns state. */ }
    }
  }, [guard, auth, onConfirmed, isReady, publicClient, bundlerClient, activatePasskey]);

  /**
   * Reset the onboarding state (e.g., to retry).
   */
  const reset = useCallback(() => {
    guard();
    setStep(OnboardingStep.IDLE);
    setError(null);
    setResult(null);
    setIsOnboarding(false);
  }, [guard]);

  return {
    // State
    step,
    stepMessage,
    error,
    result,
    isOnboarding,
    isReady,
    isSolidarityFundActive: hasCoverage,
    solidarityLoading,
    refreshCoverage,
    ...recovery,

    // Actions
    startOnboarding,
    reset,

    // Constants
    OnboardingStep,
  };
}
