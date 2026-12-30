import { useAccount } from '@/context/WalletContext';
/**
 * useDeployerUsername Hook
 * Manages username state for the deployer during org deployment
 * - Checks if connected wallet already has a username
 * - If not, requires input and validates format + availability
 */

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '@/context/authState';
import { isUsernameTakenGlobally, findUsernameAcrossChains } from '@/util/crossChainUsername';

// Username validation regex (alphanumeric + underscore, 3-32 chars)
const USERNAME_REGEX = /^[a-zA-Z0-9_]+$/;
const MIN_LENGTH = 3;
const MAX_LENGTH = 32;

/**
 * Validate username format
 * @param {string} username
 * @returns {{ isValid: boolean, error: string | null }}
 */
function validateUsernameFormat(username) {
  if (!username || username.trim().length === 0) {
    return { isValid: false, error: 'Username is required' };
  }

  const trimmed = username.trim();

  if (trimmed.length < MIN_LENGTH) {
    return { isValid: false, error: `Username must be at least ${MIN_LENGTH} characters` };
  }

  if (trimmed.length > MAX_LENGTH) {
    return { isValid: false, error: `Username must be at most ${MAX_LENGTH} characters` };
  }

  if (!USERNAME_REGEX.test(trimmed)) {
    return { isValid: false, error: 'Username can only contain letters, numbers, and underscores' };
  }

  return { isValid: true, error: null };
}

/**
 * Hook to manage deployer username state
 * @returns {Object} Username state and utilities
 */
export function useDeployerUsername() {
  const { address: wagmiAddress } = useAccount();
  const { accountAddress } = useAuth();

  // Use unified address (works for both passkey and wallet users)
  const address = accountAddress || wagmiAddress;

  const [account, setAccount] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const isLoadingExisting = !!address && (account?.address !== address || account?.attempt !== attempt);
  const existingUsername = address && !isLoadingExisting ? account?.username : null;
  const existingError = address && !isLoadingExisting ? account?.error : null;

  // State for new username input
  const [inputUsername, setInputUsername] = useState('');
  // A name is available only once the check for this exact name and account
  // has completed, including the debounce window before the request starts.
  const [availabilityAttempt, setAvailabilityAttempt] = useState(0);
  const [availability, setAvailability] = useState(null);

  // Format validation (runs synchronously)
  const formatValidation = useMemo(() => {
    if (existingUsername) {
      return { isValid: true, error: null };
    }
    return validateUsernameFormat(inputUsername);
  }, [existingUsername, inputUsername]);

  // Ignore a late response if the connected account changes during lookup.
  useEffect(() => {
    if (!address) {
      setAccount(null);
      return undefined;
    }
    let current = true;
    findUsernameAcrossChains(address).then(({ username }) => {
      if (current) setAccount({ address, attempt, username: username?.trim() || null });
    }).catch(() => {
      if (current) setAccount({ address, attempt, error: 'Unable to check username. Please try again.' });
    });
    return () => { current = false; };
  }, [address, attempt]);

  const candidate = address && !existingUsername && !isLoadingExisting && !existingError && formatValidation.isValid
    ? inputUsername.trim().toLowerCase() : '';
  const isCheckingAvailability = !!candidate &&
    (availability?.name !== candidate || availability?.address !== address);
  const availabilityError = isCheckingAvailability ? null : availability?.error;

  useEffect(() => {
    setAvailability(null);
    if (!candidate) return undefined;
    let current = true;
    const timer = setTimeout(async () => {
      try {
        const { taken } = await isUsernameTakenGlobally(candidate, address);
        if (current) setAvailability({ name: candidate, address, error: taken ? 'This username is already taken.' : null });
      } catch {
        if (current) setAvailability({ name: candidate, address, failed: true, error: 'Unable to check availability. Please try again.' });
      }
    }, 500);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [candidate, address, availabilityAttempt]);

  // Combined validation state
  const validationState = useMemo(() => {
    if (existingUsername) {
      return { isValid: true, isChecking: false, error: null };
    }

    if (!formatValidation.isValid) {
      return { isValid: false, isChecking: false, error: formatValidation.error };
    }

    if (isCheckingAvailability) {
      return { isValid: false, isChecking: true, error: null };
    }

    if (availabilityError) {
      return { isValid: false, isChecking: false, error: availabilityError };
    }

    // All checks passed
    return { isValid: true, isChecking: false, error: null };
  }, [existingUsername, formatValidation, isCheckingAvailability, availabilityError]);

  // Determine if username is ready for deployment
  const isReady = useMemo(() => {
    if (!address || isLoadingExisting) return false;
    if (existingError) return false;
    if (existingUsername) return true;
    return validationState.isValid && !validationState.isChecking;
  }, [address, isLoadingExisting, existingError, existingUsername, validationState]);

  // The final username to use for deployment
  const finalUsername = useMemo(() => {
    if (existingUsername) return existingUsername;
    if (validationState.isValid) return inputUsername.trim().toLowerCase();
    return '';
  }, [existingUsername, validationState.isValid, inputUsername]);

  const availabilityFailed = !!candidate && !isCheckingAvailability && !!availability?.failed;
  const retry = useCallback(() => {
    if (availabilityFailed) {
      setAvailability(null);
      setAvailabilityAttempt(value => value + 1);
    } else {
      setAttempt(value => value + 1);
    }
  }, [availabilityFailed]);

  return {
    // Existing username state
    existingUsername,
    isLoading: isLoadingExisting,
    existingError,

    // Input state (only relevant when no existing username)
    inputUsername,
    setInputUsername,

    // Validation state
    validationState,
    availabilityFailed,

    // Ready state
    isReady,
    finalUsername,

    // Utilities
    retry,
  };
}

export default useDeployerUsername;
