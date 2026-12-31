import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useDisclosure } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { useAccount } from '@/context/WalletContext';
import { useWalletUI } from '@/context/WalletContext';
import { useLandingAccount } from '@/components/marketing/LandingAccountContext';
import { useGlobalAccount } from '@/hooks/useGlobalAccount';
import { useAuth } from '@/context/authState';
import { orgEntryPath } from '@/config/hostDefaultOrg';

const SignupModal = dynamic(() => import('@/components/account/SignupModal'), { ssr: false });
const SolidarityOnboardingModal = dynamic(() => import('@/components/passkey/SolidarityOnboardingModal'), { ssr: false });
const SignInModal = dynamic(() => import('@/components/passkey/SignInModal'), { ssr: false });

// This subtree lives inside the SAME CoreProviders instance as org pages.
export default function LandingAccountBridge() {
  const { setAccountNav, isSignInOpen, setIsSignInOpen } = useLandingAccount();
  const router = useRouter();
  const { isConnected } = useAccount();
  const { openConnectModal, preloadRuntime } = useWalletUI();
  const { hasAccount, isUnavailable, isLoading: isAccountLoading, refetchAccount } = useGlobalAccount();
  const { isPasskeyUser, isAuthenticated, isAuthHydrated } = useAuth();
  // Indexed refresh runs after the dialog closes, so its owner stays mounted.
  const { executeWithNotification } = useTransactionWithNotification();
  const [isSignupOpen, setIsSignupOpen] = useState(false);
  const { isOpen: isOnboardingOpen, onOpen: onOnboardingOpen, onClose: onOnboardingClose } = useDisclosure();

  // Static pages send only an explicit account request to this route. Consume
  // it once, after restoration, without taking precedence over an org link.
  useEffect(() => {
    if (!router.isReady || router.query.signin !== '1' || !isAuthHydrated || orgEntryPath(window.location)) return;
    if (isAuthenticated) {
      router.replace('/account');
      return;
    }
    const query = { ...router.query };
    delete query.signin;
    router.replace({ pathname: '/', query }, undefined, { shallow: true, scroll: false });
    setIsSignInOpen(true);
  }, [router, isAuthenticated, isAuthHydrated, setIsSignInOpen]);

  const accountMenuItem = useMemo(() => {
    if (!isAuthHydrated) return { text: 'Account', onClick: () => setIsSignInOpen(true) };
    if ((isConnected || isAuthenticated) && isAccountLoading) {
      return { text: 'Loading', onClick: () => {} };
    }
    if ((isConnected || isAuthenticated) && hasAccount !== true && (hasAccount == null || isUnavailable)) {
      return { text: 'Account unavailable · retry', onClick: refetchAccount };
    }
    if (isPasskeyUser) {
      return { text: 'My account', onClick: () => router.push('/account') };
    }
    if (!isConnected) {
      return { text: 'Connect', onClick: openConnectModal };
    }
    if (isAccountLoading) {
      return { text: 'Loading', onClick: () => {} };
    }
    if (hasAccount === true) {
      return { text: 'My account', onClick: () => router.push('/account') };
    }
    if (hasAccount === null || isUnavailable) {
      return { text: 'Account unavailable · retry', onClick: refetchAccount };
    }
    return { text: 'Sign up', onClick: () => setIsSignupOpen(true) };
  }, [isAuthHydrated, setIsSignInOpen, isPasskeyUser, isAuthenticated, isConnected, isAccountLoading, hasAccount, isUnavailable, refetchAccount, openConnectModal, router]);

  useEffect(() => {
    setAccountNav({ preloadRuntime: () => { preloadRuntime().catch(() => {}); }, isAuthHydrated, isPasskeyUser, isConnected, isAuthenticated, accountMenuItem });
  }, [setAccountNav, preloadRuntime, isAuthHydrated, isPasskeyUser, isConnected, isAuthenticated, accountMenuItem]);

  return (
    <>
      {isSignupOpen && <SignupModal executeWithNotification={executeWithNotification} isOpen onClose={() => setIsSignupOpen(false)} />}
      {isOnboardingOpen && (
        <SolidarityOnboardingModal
          isOpen
          onClose={onOnboardingClose}
          onSuccess={() => router.push('/account')}
        />
      )}
      {isSignInOpen && (
        <SignInModal
          variant="marketing"
          isOpen
          onClose={() => setIsSignInOpen(false)}
          onSuccess={() => router.push('/account')}
          onCreateAccount={onOnboardingOpen}
        />
      )}
    </>
  );
}
