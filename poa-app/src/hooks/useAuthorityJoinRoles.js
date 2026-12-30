import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/authState';
import { RefreshEvent, useRefreshSubscription } from '@/context/RefreshContext';
import { useAuthoritySubjects } from '@/hooks/accessV2';
import { useWeb3Services } from '@/hooks/useWeb3Services';

/** Preflight every public role: newcomers have no indexed membership row until their first event. */
export function useAuthorityJoinRoles({ skipEligibility = false } = {}) {
  const { accountAddress, isAuthHydrated, isAuthenticated, sessionGeneration } = useAuth();
  const { roles, authority, loading, error, snapshot, scope, refetch: refetchSubjects } = useAuthoritySubjects();
  const { refetch: refetchAuthority } = authority;
  const { membershipAuthority } = useWeb3Services();
  const [result, setResult] = useState({ key: null, states: {} });
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const refreshId = useRef(0);
  // Returning members normally go straight to their profile. Wait for that
  // decision before requesting one eligibility check per role.
  const ready = !skipEligibility && isAuthHydrated && isAuthenticated && accountAddress
    && authority.enabled && !loading && !error && !authority.loading && !authority.error && membershipAuthority;
  const key = ready ? JSON.stringify([scope, authority.address, accountAddress, sessionGeneration,
    roles.map(role => role.subjectId)]) : null;
  const refetch = useCallback(async () => {
    // Retry the reads that can put Join into its unavailable state, not just canClaim.
    // A missing authority keeps the subjects query skipped; discovery will start it
    // automatically once the authority read recovers.
    const refresh = ++refreshId.current;
    generation.current += 1;
    setResult({ key: null, states: {} });
    await Promise.allSettled([
      Promise.resolve().then(() => refetchAuthority?.()),
      ...(authority.enabled && authority.address
        ? [Promise.resolve().then(() => refetchSubjects?.())]
        : []),
    ]);
    if (refresh === refreshId.current) setRevision(refresh);
  }, [refetchAuthority, authority.enabled, authority.address, refetchSubjects]);
  useRefreshSubscription(
    [RefreshEvent.MEMBER_JOINED, RefreshEvent.ROLE_CLAIMED, RefreshEvent.VOUCH_CHANGED, RefreshEvent.MEMBERSHIP_CHANGED, RefreshEvent.PROPOSAL_COMPLETED],
    refetch,
    [refetch],
  );
  useEffect(() => {
    const request = ++generation.current;
    // The shared snapshot can update before both refresh reads settle.
    // Run just one round, with both the new roles and the new authority.
    if (!key || revision !== refreshId.current) return;
    let cancelled = false;
    Promise.all(roles.map(async role => {
      try {
        return [role.subjectId, await membershipAuthority.canClaim(authority.address, role.subjectId, accountAddress)];
      } catch {
        return [role.subjectId, { error: true }];
      }
    })).then(entries => {
      if (!cancelled && request === generation.current) setResult({ key, snapshot, states: Object.fromEntries(entries) });
    });
    return () => { cancelled = true; };
  }, [key, snapshot, roles, authority.address, accountAddress, membershipAuthority, revision]);
  // A shared refresh can change membership or eligibility without changing any role IDs.
  const states = key && result.key === key && result.snapshot === snapshot ? result.states : {};
  return { roles, authority, loading, error, snapshot, states, refetch };
}
