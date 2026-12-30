import { useSyncExternalStore } from 'react';
import { useRouter } from 'next/router';
import { getDefaultOrgForHost, resolveOrgAlias } from '@/config/hostDefaultOrg';

/**
 * Resolve the active org name for the current page.
 *
 * Order of precedence:
 *   1. ?org= query param (canonical, preferred)
 *   2. ?userDAO= query param (legacy, kept for back-compat with old links)
 *   3. Host default (white-label domains — see HOST_DEFAULT_ORG)
 *
 * Whatever the source, the name is mapped through `resolveOrgAlias` so links
 * carrying an org's retired name (?org=KUBI for what is now "Kansas
 * Blockchain") still resolve, and every link this value builds carries the
 * current name forward.
 *
 * During hydration match the server's query-only value. On client-side
 * navigation the current browser URL is already available, including on a
 * white-label host just after it strips the redundant organization parameter.
 */
const subscribe = () => () => {};
const serverSnapshot = () => false;
const browserSnapshot = () => typeof window !== 'undefined' && Boolean(window.location);
function browserOrg() {
  const params = new URLSearchParams(window.location.search);
  return params.get('org') || params.get('userDAO') || getDefaultOrgForHost() || '';
}

export function useOrgNameState() {
  const { query } = useRouter();
  const fromRouter = query.org || query.userDAO || '';
  // The Next router is the subscription. useSyncExternalStore distinguishes
  // hydration from later mounts without a per-component mount/setState cycle.
  const browser = useSyncExternalStore(subscribe, browserSnapshot, serverSnapshot);
  return {
    orgName: resolveOrgAlias(fromRouter || (browser ? browserOrg() : '')),
    resolved: Boolean(fromRouter) || browser,
  };
}

/** The common case: just the name. */
export function useOrgName() {
  return useOrgNameState().orgName;
}
