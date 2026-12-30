import { useAccount } from '@/context/WalletContext';
/**
 * useGlobalAccount Hook
 * Provides global account state (username, account existence) independent of organization context.
 * Queries ALL chain subgraphs to find the account — accounts may be registered on any chain
 * (e.g., Gnosis via solidarity onboarding, Arbitrum via org onboarding).
 * Merges metadata across chains, preferring the most populated fields.
 * Supports both wallet (EOA) and passkey authentication.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { createScopedRequestGate } from '@/lib/services/scopedRequestGate';
import { findGlobalAccountAcrossChains } from '@/util/crossChainUsername';
import { RefreshEvent, useRefresh } from '@/context/RefreshContext';
import { useAuth } from '@/context/authState';

// The name and profile have separate confirmations and indexed refreshes.
// Match the UserContext grace period for reads started before indexing catches up.
const CONFIRMATION_GRACE_MS = 15000;

/**
 * Hook to check if the authenticated user has a registered account.
 * Works for both wallet and passkey users via AuthContext's unified accountAddress.
 * Searches across ALL mainnet subgraphs (Arbitrum, Gnosis, etc.) to find the account.
 * When the account exists on multiple chains, picks the metadata with the most fields populated.
 */
export function useGlobalAccount() {
  const { address: wagmiAddress } = useAccount();
  const { accountAddress, isAuthHydrated, sessionGeneration } = useAuth();
  const { subscribe } = useRefresh();

  const lookupAddress = (accountAddress || wagmiAddress || '').toLowerCase();
  const requestGate = useRef(null);
  if (!requestGate.current) requestGate.current = createScopedRequestGate();
  const scope = `${isAuthHydrated === false ? 'pending' : 'resolved'}:${lookupAddress}:${sessionGeneration ?? ''}`;
  requestGate.current.setScope(scope);

  const [result, setResult] = useState({ scope: null, username: null, profileMetadata: null, loading: true });

  const fetchAccount = useCallback(async (fresh = false) => {
    const isCurrent = requestGate.current.start(scope);
    if (!isCurrent) return; // Captured refresh callback from a previous identity.
    if (isAuthHydrated === false) return;
    if (!lookupAddress) {
      setResult({ scope, username: null, profileMetadata: null, loading: false, availability: 'known' });
      return;
    }

    const startedAt = Date.now();
    setResult(previous => ({ ...(previous.scope === scope ? previous : {}), scope, loading: true }));
    try {
      const account = await findGlobalAccountAcrossChains(lookupAddress, { fresh });
      if (isCurrent()) setResult(previous => {
        if (!isCurrent()) return previous;
        const saved = account.username && previous.scope === scope ? previous : {};
        return {
          ...saved, scope, loading: false, availability: account.isComplete ? 'known' : 'partial',
          username: startedAt < saved.usernameUntil ? saved.username : account.username,
          profileMetadata: startedAt < saved.profileUntil ? saved.profileMetadata : account.profileMetadata,
        };
      });
    } catch {
      if (isCurrent()) setResult((previous) => ({ ...previous, scope, loading: false, availability: 'unavailable' }));
    }
  }, [lookupAddress, scope, isAuthHydrated]);

  const refetchAccount = useCallback(() => fetchAccount(true), [fetchAccount]);

  // Show confirmed edits in the heading and editor together while the indexed
  // refresh is pending. Never apply a previous session's edits to a new account.
  const applyConfirmedProfile = useCallback(({ username, profileMetadata }) => {
    const until = Date.now() + CONFIRMATION_GRACE_MS;
    setResult(previous => {
      if (previous.scope !== scope || !previous.username) return previous;
      return {
        ...previous,
        ...(username != null && { username, usernameUntil: until }),
        ...(profileMetadata != null && { profileMetadata, profileUntil: until }),
      };
    });
  }, [scope]);

  // Initial fetch
  useEffect(() => {
    fetchAccount();
  }, [fetchAccount]);

  // Refetch on relevant events
  useEffect(() => {
    if (!subscribe) return;

    const refresh = ({ data } = {}) => {
      if (data?.address && data.address.toLowerCase() !== lookupAddress) return;
      return fetchAccount(true);
    };
    const unsubscribers = [RefreshEvent.USER_CREATED, RefreshEvent.USERNAME_CHANGED, RefreshEvent.PROFILE_UPDATED]
      .map(event => subscribe(event, refresh));
    return () => unsubscribers.forEach(unsubscribe => unsubscribe());
  }, [subscribe, fetchAccount, lookupAddress]);

  // Mask previous identity synchronously, before the new fetch effect runs.
  const current = result.scope === scope ? result : null;
  return {
    globalUsername: current?.username || null,
    hasAccount: current?.username ? true : current?.availability === 'known' ? false : null,
    isUnavailable: current?.availability === 'unavailable' || current?.availability === 'partial',
    isLoading: isAuthHydrated === false || !current || current.loading,
    refetchAccount,
    applyConfirmedProfile,
    profileMetadata: current?.profileMetadata || null,
  };
}

export default useGlobalAccount;
