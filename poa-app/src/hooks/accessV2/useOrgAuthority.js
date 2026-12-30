/** The authority gate fails closed; a failed read must never restore legacy controls. */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/router';
import { useQuery } from '@apollo/client';
import { usePOContext } from '@/context/POContext';
import { RefreshEvent, useRefreshSubscription } from '@/context/RefreshContext';
import { useUserActive } from '@/hooks/useUserActive';
import { useSubgraphClient } from '@/util/apolloClient';
import { CAPABILITY } from '@/util/subgraphCapabilities';
import { FETCH_ORG_AUTHORITY } from '@/util/queries';
import { classifyAuthority, authorityStatusCopy } from '@/lib/accessV2/authority';
import { useSubgraphCapabilityState } from '@/hooks/accessV2/useSubgraphCapability';

const Authority = createContext(null);
const RECHECK_MS = 30_000;

// One observer per organization, above both ProjectProvider and AuthorityBoundary.
// Opening a tab or a dialog must not put siblings back in a loading state.
export function OrgAuthorityProvider({ children }) {
  const { orgId, subgraphUrl } = usePOContext();
  const client = useSubgraphClient(subgraphUrl);
  const { pathname } = useRouter();
  const active = useUserActive();
  const capability = useSubgraphCapabilityState(subgraphUrl, CAPABILITY.ACCESS_V2);
  const capable = capability.supported;

  const { data, loading, error, refetch } = useQuery(FETCH_ORG_AUTHORITY, {
    variables: { orgId },
    skip: !orgId || !capable,
    fetchPolicy: 'network-only',
    client,
  });

  const lastRequest = useRef(0);
  useEffect(() => {
    lastRequest.current = Date.now();
  }, [client, orgId, capable]);

  const pending = useRef(null);
  // The Join retry and RefreshContext can ask for the same update. Share
  // only the in-flight read for this exact client and organization.
  const recheck = useCallback(() => {
    if (!orgId || !capable) return Promise.resolve();
    const current = pending.current;
    if (current?.client === client && current.orgId === orgId) return current.promise;
    lastRequest.current = Date.now();
    const promise = refetch().finally(() => {
      if (pending.current?.promise === promise) pending.current = null;
    });
    pending.current = { client, orgId, promise };
    return promise;
  }, [orgId, client, capable, refetch]);
  const refresh = useCallback(() => {
    // The observable reports failures to the boundary, including on refetch.
    void recheck().catch(() => {});
  }, [recheck]);
  useRefreshSubscription([
    RefreshEvent.PROPOSAL_COMPLETED, RefreshEvent.MEMBER_JOINED,
    RefreshEvent.MEMBERSHIP_CHANGED, RefreshEvent.ROLE_CLAIMED, RefreshEvent.ROLE_RENOUNCED,
  ], refresh, [refresh]);
  useEffect(() => {
    if (active && Date.now() - lastRequest.current >= RECHECK_MS) refresh();
  }, [active, pathname, refresh]);

  const authority = useMemo(
    () => classifyAuthority(!error && data?.organization?.id === orgId ? data.organization.membershipAuthority : null, { capable }),
    [data, capable, orgId, error]
  );

  const value = useMemo(
    () => ({
      ...authority,
      capable,
      // Keep consumers out of the legacy branch until an unknown endpoint has been probed. Once
      // settled, an incapable endpoint is a NO (not a permanent spinner).
      loading: capability.loading || (capable ? loading : false),
      error: capable ? error : null,
      statusCopy: authorityStatusCopy(authority),
      refetch: recheck,
    }),
    [authority, capable, capability.loading, loading, error, recheck]
  );
  return createElement(Authority.Provider, { value }, children);
}

export function useOrgAuthority() {
  const authority = useContext(Authority);
  if (!authority) throw new Error('useOrgAuthority requires OrgAuthorityProvider');
  return authority;
}

export default useOrgAuthority;
