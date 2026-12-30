import AccountLoadingState from '@/components/common/AccountLoadingState';
/**
 * Account Page
 * Displays user's global account information and organization memberships.
 * Supports both wallet (EOA) and passkey authentication.
 */

import React, { useState, useEffect } from 'react';
import {
  Box,
  Container,
  VStack,
  Skeleton,
  useToast,
  useDisclosure,
} from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { accountReturnTarget } from '@/lib/navigation/accountReturn';
import { useAuth } from '@/context/authState';
import { notificationIdentity } from '@/hooks/transactionNotificationLifecycle';
import { useOrganizationWriteScope } from '@/lib/organization/useOrganizationWriteScope';
import { useGlobalAccount } from '@/hooks/useGlobalAccount';
import { useProfileMemberships, usePreservedProfileMetadata, knownNativeBalance } from '@/features/application/pages/publicProfileReads';
import { filterUserOrgsForViewedProfile } from '@/util/profileOrgFilter';
import CopyAddressButton from '@/components/profile/CopyAddressButton';
import OrgLogo from '@/components/common/OrgLogo';
import AccountMembership from '@/components/account/AccountMembership';
import AccountMark from '@/components/account/AccountMark';
import ProfileEditor from '@/components/account/ProfileEditor';
import TokenBalances from '@/components/account/TokenBalances';
import TransferModal from '@/components/account/TransferModal';
import CashOutModal from '@/components/account/CashOutModal';
import PendingCashouts from '@/components/account/PendingCashouts';
import { useTokenBalances } from '@/hooks/useTokenBalances';
import SignInModal from '@/components/passkey/SignInModal';
import AccountControl from '@/components/common/AccountControl';
import Link from 'next/link';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { useOrgName } from '@/hooks/useOrgName';
import { FiArrowLeft, FiArrowRight, FiArrowUpRight, FiEdit3 } from 'react-icons/fi';
import styles from '@/features/application/pages/Account.module.css';

const AccountPage = () => {
  const auth = useAuth();
  const [isSSR, setIsSSR] = useState(true);
  useEffect(() => { setIsSSR(false); }, []);
  // Changing accounts must also discard the editor and any open money dialogs,
  // even if the original account reconnects in the same tab.
  return isSSR ? null : <AccountView key={notificationIdentity({ auth })} auth={auth} />;
};

const AccountView = ({ auth }) => {
  const router = useRouter();
  const toast = useToast();
  const { isAuthenticated, isPasskeyUser, accountAddress, isAuthHydrated } = auth;
  const account = useGlobalAccount();
  const { globalUsername, hasAccount, isUnavailable: accountUnavailable, isLoading: isAccountLoading, profileMetadata, refetchAccount } = account;
  const displayedProfileMetadata = usePreservedProfileMetadata(accountAddress, profileMetadata, accountUnavailable);
  const { isOpen: isSignInOpen, onOpen: onSignInOpen, onClose: onSignInClose } = useDisclosure();

  const editor = useDisclosure();
  const [selection, setSelection] = useState(null);
  const { isOpen: isActionOpen, onOpen: openAction, onClose: closeAction } = useDisclosure();
  const resolvedAccount = isAuthenticated && isAuthHydrated !== false && hasAccount === true ? accountAddress : null;
  const captureAccount = useOrganizationWriteScope({ account: resolvedAccount });
  const accountScope = captureAccount();
  const [refreshPending, setRefreshPending] = useState(false);
  const { balances, nativeBalances, errors: balanceErrors = [], coverage: balanceCoverage, isLoading: balancesLoading, refetch: refetchBalances } = useTokenBalances(resolvedAccount);
  const { organizations, isLoading: orgsLoading, isComplete: orgsComplete, isUnavailable: orgsUnavailable, refetch: refetchOrgs } = useProfileMemberships(resolvedAccount);
  // A form needs live holdings. A finished receipt must survive the balance
  // refresh, including when the member sent their entire balance.
  const currentSelection = resolvedAccount && selection?.account === resolvedAccount ? selection : null;
  const selectedToken = currentSelection && (currentSelection.receipt ||
    balances.find(token => token.address === currentSelection.address && token.chainId === currentSelection.chainId));
  const nativeBalance = knownNativeBalance(nativeBalances, selectedToken?.chainId);
  const showAction = isActionOpen && !!selectedToken && (!!currentSelection.receipt || (!balancesLoading && nativeBalance !== null));
  useEffect(() => {
    // A lost balance must not reopen an unfinished form when the network recovers.
    if (isActionOpen && !showAction) closeAction();
  }, [isActionOpen, showAction, closeAction]);
  const startAction = (kind, token) => {
    if (!resolvedAccount || balancesLoading || knownNativeBalance(nativeBalances, token.chainId) === null) {
      toast({ title: 'Network balance unavailable', description: 'Refresh balances before continuing.', status: 'info' });
      return;
    }
    setSelection({ kind, address: token.address, chainId: token.chainId, account: resolvedAccount });
    openAction();
  };
  const finishAction = () => {
    setSelection({ ...currentSelection, receipt: selectedToken });
    setRefreshPending(false);
    refetchBalances();
  };
  // A dismissed submission can settle after another form has opened. Refresh
  // this account without restoring the old receipt or clearing the new draft.
  const finishInBackground = () => {
    if (!accountScope.isCurrent() || auth.isSessionCurrent?.() === false) return;
    if (currentSelection?.kind === 'cashout') {
      toast({ title: 'Cashout submitted', description: 'Track your order at peer.xyz.', status: 'info' });
    }
    setRefreshPending(true);
  };
  useEffect(() => {
    if (!refreshPending || !resolvedAccount || isActionOpen) return;
    setRefreshPending(false);
    refetchBalances();
  }, [refreshPending, resolvedAccount, isActionOpen, refetchBalances]);

  const visibleOrganizations = filterUserOrgsForViewedProfile(organizations, globalUsername);

  const org = useOrgName();
  const returnTo = accountReturnTarget(router.query);
  const navigation = org ? <Navbar /> : null;
  const back = (
    <Link href={returnTo} className={styles.back}>
      <FiArrowLeft aria-hidden />{returnTo === '/' ? 'Back to Poa' : 'Back to organization'}
    </Link>
  );
  const bio = typeof displayedProfileMetadata?.bio === 'string' ? displayedProfileMetadata.bio.trim() : '';

  // Format address for display
  const formatAddress = (addr) => {
    if (!addr) return '';
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  // Redirect if authenticated but no account registered
  useEffect(() => {
    if (isAuthHydrated !== false && !isAccountLoading && isAuthenticated && hasAccount === false && !accountUnavailable) {
      router.push('/');
    }
  }, [isAuthHydrated, isAccountLoading, isAuthenticated, hasAccount, accountUnavailable, router]);

  // Loading state
  if (isAuthHydrated === false || (isAuthenticated && isAccountLoading && hasAccount !== true)) {
    return (
      <>{navigation}<Box className={`poa-commons ${styles.page}`} p={4}>
        <Container maxW="container.lg" pt={8}>
          <VStack spacing={6}>
            {isAuthHydrated === false ? <AccountLoadingState /> : (
              <>
                <Skeleton height="200px" width="100%" borderRadius="2xl" />
                <Skeleton height="300px" width="100%" borderRadius="2xl" />
              </>
            )}
          </VStack>
        </Container>
      </Box></>
    );
  }


  if (!isAuthenticated || hasAccount !== true) {
    return (
      <>
        {navigation}
        <main className={`poa-commons ${styles.page} ${styles.entry}`}>
          <section className={styles.signIn}>
            <svg aria-hidden="true" className={styles.hat} viewBox="0 0 1200 180">
              <g stroke="#151515" strokeWidth="10" fill="white">
                <path d="M327 182C417 -40 824 -42 920 182" />
                <path d="M652 181L654 17Q654 10 662 10L688 10Q698 10 698 17L695 181" />
              </g>
            </svg>
            <h1>Account</h1>
            {!isAuthenticated ? (
              <>
                <p>Sign in to view your account and organizations.</p>
                <button className={styles.start} type="button" onClick={onSignInOpen}>
                  Sign in <FiArrowRight aria-hidden />
                </button>
                <SignInModal isOpen={isSignInOpen} onClose={onSignInClose} onSuccess={() => {}} />
              </>
            ) : (
              <>
                <p role="status">{hasAccount === false && !accountUnavailable ? 'Opening account setup…' : 'Your account details are unavailable right now.'}</p>
                <button type="button" className={styles.link} onClick={refetchAccount}>Try again</button>
              </>
            )}
            {back}
          </section>
        </main>
      </>
    );
  }

  return (
    <>
      {navigation}
      <main className={`poa-commons ${styles.page} ${styles.content}`}>
        <div className={styles.top}>
          {back}
          <div className={styles.actions}>
            <Link href={`/u/?username=${encodeURIComponent(globalUsername)}`} className={styles.link}>
              Public profile <FiArrowUpRight aria-hidden />
            </Link>
            <button type="button" className={styles.edit} onClick={editor.onOpen}>
              <FiEdit3 aria-hidden />Edit profile
            </button>
          </div>
        </div>
        {accountUnavailable && <div className={styles.notice}>
          <p role="status">Some account details are unavailable.</p>
          <button type="button" className={styles.link} onClick={refetchAccount}>Try again</button>
        </div>}
        <div className={styles.summary}>
          <section className={styles.passport}>
            <div className={styles.profile}>
              <OrgLogo name={globalUsername} logoUrl={displayedProfileMetadata?.avatar} className={styles.avatar} />
              <div>
                <h1>{globalUsername}</h1>
                <p>Your profile across Poa</p>
              </div>
            </div>
            <AccountMark className={styles.mark} />
          </section>
          <section className={styles.access}>
            <div className={styles.heading}>
              <h2>Account access</h2>
              <div className={styles.menu}>
                <AccountControl label={isPasskeyUser ? 'Passkey' : 'Wallet'} />
              </div>
            </div>
            <p>{isPasskeyUser ? 'Account address' : 'Wallet address'}</p>
            <div className={styles.address}>
              <span>{formatAddress(accountAddress)}</span>
              <CopyAddressButton address={accountAddress} />
            </div>
          </section>
        </div>
        {bio && <p className={styles.bio}>{bio}</p>}
        <div className={styles.columns}>
          <section>
            <div className={styles.heading}>
              <h2>Your organizations</h2>
              <span role="status">{orgsLoading ? 'Loading…' : orgsComplete ? visibleOrganizations.length : 'Unavailable'}</span>
            </div>
            {!orgsLoading && orgsUnavailable && <div className={styles.notice}>
              <p role="status">Some organizations are unavailable.</p>
              <button type="button" className={styles.link} onClick={refetchOrgs}>Try again</button>
            </div>}
            {orgsLoading && !visibleOrganizations.length ? (
              <Skeleton height="110px" mt={4} borderRadius="lg" />
            ) : !visibleOrganizations.length && orgsComplete ? (
              <div className={styles.empty}>
                <p>You haven't joined any organizations yet.</p>
                <Link className={styles.link} href="/explore/">Browse organizations <FiArrowRight aria-hidden /></Link>
              </div>
            ) : (
              <ul>{visibleOrganizations.map(membership => (
                <AccountMembership key={`${membership.sourceChainId}:${membership.id}`} membership={membership} />
              ))}</ul>
            )}
          </section>
          <div className={styles.money}>
            <TokenBalances
              balances={balances}
              nativeBalances={nativeBalances}
              errors={balanceErrors}
              coverage={balanceCoverage}
              onRetry={() => refetchBalances()}
              isLoading={balancesLoading}
              onSend={token => startAction('send', token)}
              onCashOut={token => startAction('cashout', token)}
            />
            <PendingCashouts
              accountAddress={accountAddress}
              textColor="var(--commons-ink)"
              subtextColor="var(--commons-muted)"
              onWithdrawSuccess={refetchBalances}
            />
          </div>
        </div>
        <ProfileEditor
          account={{ ...account, profileMetadata: displayedProfileMetadata }}
          isOpen={editor.isOpen}
          onClose={editor.onClose}
        />

        {/* Transfer Modal */}
        <TransferModal
          isOpen={showAction && currentSelection.kind === 'send'}
          onClose={closeAction}
          token={currentSelection?.kind === 'send' ? selectedToken : null}
          accountAddress={accountAddress}
          nativeBalance={currentSelection?.kind === 'send' ? nativeBalance : null}
          onSuccess={finishAction}
          onBackgroundSuccess={finishInBackground}
        />

        {/* Cash Out Modal */}
        <CashOutModal
          isOpen={showAction && currentSelection.kind === 'cashout'}
          onClose={closeAction}
          token={currentSelection?.kind === 'cashout' ? selectedToken : null}
          nativeBalance={currentSelection?.kind === 'cashout' ? nativeBalance : null}
          errors={balanceErrors}
          coverage={balanceCoverage}
          accountAddress={accountAddress}
          onSuccess={finishAction}
          onBackgroundSuccess={finishInBackground}
        />
      </main>
    </>
  );
};

export default AccountPage;
