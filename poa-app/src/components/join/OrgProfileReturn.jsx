import { useEffect, useRef, useState } from 'react';
import { Button, HStack, Spinner, Text, VStack } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import AccountLoadingState from '@/components/common/AccountLoadingState';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { orgUrl } from '@/util/orgUrl';

/** The join entry can hand returning members off. Explicit role flows stay on their route. */
export function useOrgProfileReturn({ enabled = true, afterSignInOnly = false } = {}) {
  const router = useRouter();
  const { isAuthHydrated, isAuthenticated, accountAddress, sessionGeneration } = useAuth();
  const { orgName, orgStatus, orgId, orgChainId } = usePOContext();
  const { address, hasMemberRole, userDataLoading, error, refetchUserData } = useUserContext();
  const signedOutOrg = useRef(null);
  const leaving = useRef(false);
  const attempted = useRef(null);
  const currentRouter = useRef(router);
  currentRouter.current = router;
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(null);

  useEffect(() => {
    if (!enabled || signedOutOrg.current !== orgName) signedOutOrg.current = null;
    if (enabled && isAuthHydrated && !isAuthenticated && orgStatus === 'ready') signedOutOrg.current = orgName;
  }, [enabled, isAuthHydrated, isAuthenticated, orgName, orgStatus]);

  useEffect(() => {
    const start = (_url, { shallow } = {}) => { if (!shallow) leaving.current = true; };
    const end = () => { leaving.current = false; };
    const failedNavigation = () => {
      end();
      if (!attempted.current) setRetry(value => value + 1);
    };
    router.events?.on('routeChangeStart', start);
    router.events?.on('routeChangeComplete', end);
    router.events?.on('routeChangeError', failedNavigation);
    return () => {
      router.events?.off('routeChangeStart', start);
      router.events?.off('routeChangeComplete', end);
      router.events?.off('routeChangeError', failedNavigation);
    };
  }, [router.events]);

  const eligible = enabled && (!afterSignInOnly || signedOutOrg.current === orgName);
  // Expanded links can select a same-name organization on a different chain.
  // Keep a verified selection on the profile URL.
  const pinned = !!orgId && router.query?.orgId === orgId && Number(router.query?.chainId) === orgChainId;
  const membershipReady = orgStatus === 'ready' && router.isReady && !!accountAddress
    && address?.toLowerCase() === accountAddress.toLowerCase() && !userDataLoading;
  const target = eligible && isAuthHydrated && isAuthenticated && membershipReady && !error && hasMemberRole
    ? orgUrl(orgName, 'profile', pinned ? { orgId, chainId: orgChainId } : undefined) : null;
  const attempt = target && JSON.stringify([target, orgId, orgChainId, accountAddress, sessionGeneration, retry]);

  useEffect(() => {
    if (!attempt) {
      attempted.current = null;
      return;
    }
    if (attempted.current === attempt || leaving.current) return;
    attempted.current = attempt;
    let current = true;
    // Next can replace the router object on shallow updates. Use this scoped
    // attempt to avoid a second redirect while the first is still resolving.
    const onFailure = () => { if (current) setFailed(attempt); };
    currentRouter.current.replace(target).then(result => { if (result === false) onFailure(); }, onFailure);
    return () => { current = false; };
  }, [attempt, target]);

  if (!enabled) return null;
  if (isAuthHydrated === false) return { status: 'account' };
  if (!eligible || !isAuthenticated || !['ready', 'loading'].includes(orgStatus)) return null;
  if (!membershipReady) return { status: 'checking' };
  if (error) return { status: 'read-error', retry: () => refetchUserData() };
  if (target) return failed === attempt
    ? { status: 'navigation-error', retry: () => setRetry(value => value + 1) }
    : { status: 'opening' };
  return null;
}

export function OrgProfileReturnStatus({ result }) {
  if (result.status === 'account') return <AccountLoadingState />;
  if (result.retry) return (
    <VStack align="start" spacing={3}>
      <Text role="alert">{result.status === 'read-error' ? 'We couldn’t check your membership.' : 'We couldn’t open your profile.'}</Text>
      <Button size="sm" variant="outline" onClick={result.retry}>Try again</Button>
    </VStack>
  );
  return (
    <HStack role="status" spacing={3}>
      <Spinner size="sm" aria-hidden="true" />
      <Text>{result.status === 'opening' ? 'Opening your profile…' : 'Checking your membership…'}</Text>
    </HStack>
  );
}
