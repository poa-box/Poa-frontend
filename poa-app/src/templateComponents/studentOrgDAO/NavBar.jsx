import React, { useState, useEffect, useCallback, useRef, startTransition } from "react";
import dynamic from 'next/dynamic';
import { Box, useDisclosure, Drawer, DrawerOverlay, DrawerContent, DrawerCloseButton, DrawerHeader, DrawerBody, Tooltip } from "@chakra-ui/react";
import NextImage from "next/image";
import { FiChevronDown, FiFileText, FiMail, FiMap, FiMenu, FiSettings, FiUser } from 'react-icons/fi';
import OrgLogo from '@/components/common/OrgLogo';
import styles from '@/templateComponents/studentOrgDAO/NavBar.module.css';
import NextLink from "next/link";
import { useRouter } from "next/router";
import WalletActionButton from "@/components/common/WalletActionButton";
import { useWalletUI } from "@/context/WalletContext";
import { useUserContext } from "@/context/UserContext";
import LoginButton from "@/components/LoginButton";
import { useAuth } from '@/context/authState';
import { usePOContext } from "@/context/POContext";
import { useIsOrgAdmin } from "@/hooks/useIsOrgAdmin";
import { useOrgName } from "@/hooks/useOrgName";
import { useSectionLinks } from '@/hooks/useSectionLinks';
import { useVoteLanes } from "@/hooks/useVoteLanes";
import { useTaskDrafts } from "@/hooks/useTaskDrafts";
import { useTour } from '@/features/tour/TourContext';
import { orgUrl } from "@/util/orgUrl";
import { accountEntryUrl, accountReturnTarget } from "@/lib/navigation/accountReturn";
import { NAVBAR_MOBILE_HEIGHT } from "@/templateComponents/studentOrgDAO/navbarLayout";
const DraftsReviewModal = dynamic(() => import('@/components/TaskManager/DraftsReviewModal'), { ssr: false });

const Navbar = React.memo(() => {
  const router = useRouter();
  const org = useOrgName();
  const { startTour, isActive: tourActive } = useTour();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const menuButton = useRef(null);
  const menuClose = useRef(null);
  // Drawer mount + lazy NextLink prefetches inside it cost ~4s of main-thread
  // work on the click. Deferring the open as a transition lets the browser
  // paint the hamburger's pressed state immediately.
  const handleOpen = useCallback(() => {
    startTransition(onOpen);
  }, [onOpen]);
  const { isPasskeyUser, accountAddress, isAuthenticated, isAuthHydrated } = useAuth();
  const { ensureRuntime } = useWalletUI();
  const { userDataLoading, hasMemberRole } = useUserContext();
  const accountPending = !isAuthHydrated || (isAuthenticated && userDataLoading);
  const signedIn = isPasskeyUser || isAuthenticated;
  const { educationHubEnabled, zkEmailInvitesEnabled, hideTreasury, orgId, orgChainId, logoUrl } = usePOContext();
  const sectionLink = useSectionLinks({ router, org, orgId, orgChainId, accountAddress, isAuthHydrated, tourActive });
  const { drafts, count: draftCount, projectsWithDrafts, removeDraft, clearProjectDrafts } = useTaskDrafts();
  const [isDraftsModalOpen, setIsDraftsModalOpen] = useState(false);
  const [draftsModalLoaded, setDraftsModalLoaded] = useState(false);
  useEffect(() => {
    if (isDraftsModalOpen) setDraftsModalLoaded(true);
  }, [isDraftsModalOpen]);
  const showDraftsChip = !!orgId && draftCount > 0;
  const draftsTooltip = `${draftCount} draft${draftCount === 1 ? '' : 's'} in ${projectsWithDrafts} project${projectsWithDrafts === 1 ? '' : 's'}`;

  const handleSwitchToProject = useCallback((projectId) => {
    if (!org) return;
    const safeProjectId = projectId
      ? encodeURIComponent(decodeURIComponent(projectId))
      : null;
    router.push(orgUrl(org, 'tasks', {
      ...(safeProjectId ? { projectId: safeProjectId } : {}),
      openDrafts: '1',
    }));
  }, [org, router]);

  // Check if user is an org admin (for showing Settings link)
  // Use AuthContext's unified address so passkey users get admin check too
  const { isAdmin } = useIsOrgAdmin(orgId, accountAddress);

  // "Needs your vote" nudge on the Voting nav item — the strongest cheap
  // turnout signal a small org has. Lanes come from the same shared selector
  // the board uses, so the numbers can never disagree.
  const { lanes: voteLanes } = useVoteLanes();
  const needsVoteCount = !accountPending && signedIn && hasMemberRole ? voteLanes?.needsVote?.length || 0 : 0;

  // Navigation items - conditionally include Learn & Earn based on educationHubEnabled
  const navItems = [
    { name: 'Dashboard', path: orgUrl(org, 'dashboard') },
    { name: 'Tasks', path: sectionLink('tasks') },
    { name: 'Voting', path: sectionLink('voting') },
    ...(!hideTreasury ? [{ name: 'Treasury', path: sectionLink('treasury') }] : []),
    ...(educationHubEnabled ? [{ name: 'Learn & Earn', path: sectionLink('learn') }] : []),
    ...(zkEmailInvitesEnabled ? [{ name: 'Claim by Email', path: orgUrl(org, 'claim') }] : []),
    ...(isAdmin ? [{ name: 'Settings', path: sectionLink('settings') }] : []),
  ];

  const primaryItems = navItems.filter((item) => !['Settings', 'Claim by Email'].includes(item.name));
  const section = router.pathname.split('/')[1];
  // Selecting Account again must preserve the original organization view.
  const accountPath = accountEntryUrl(org, section === 'account' ? accountReturnTarget(router.query) : router.asPath);
  const homePath = orgUrl(org, 'home');
  const poweredPath = orgUrl(org, 'powered-by-poa');
  const secondaryItems = [
    { name: 'About us', path: homePath },
    { name: 'Account', path: accountPath },
    { name: 'Profile Hub', path: orgUrl(org, 'profile') },
    { name: 'Membership', path: orgUrl(org, 'join', { view: 'roles' }) },
    { name: 'Team', path: orgUrl(org, 'team') },
    ...navItems.filter((item) => ['Settings', 'Claim by Email'].includes(item.name)),
  ];

  const isActive = (path) => path.split('/')[1] === section;
  const sections = [...primaryItems, ...secondaryItems];
  const selected = sections.find(item => isActive(item.path));
  const currentLabel = {
    'powered-by-poa': 'Powered by Poa',
    leaderboard: 'Leaderboard',
    votes: 'Vote archive',
    rules: 'Rules',
    user: 'Member profile',
  }[section] || 'Choose a section';

  const current = path => isActive(path) ? 'page' : undefined;
  const voteCount = needsVoteCount > 0 && (
    <span className={styles.count} aria-label={`${needsVoteCount} ${needsVoteCount === 1 ? 'vote needs' : 'votes need'} you`}>
      {needsVoteCount}
    </span>
  );

  const signIn = accountPending ? (
    <WalletActionButton action={ensureRuntime} size="sm" borderRadius="full" bg="whiteAlpha.200"
      color="white" _hover={{ bg: 'whiteAlpha.300' }}>Check sign-in</WalletActionButton>
  ) : signedIn ? (
    <LoginButton className={section === 'profile' && hasMemberRole ? styles.currentHub : styles.join} onClick={onClose} />
  ) : (
    <NextLink className={styles.join} href={orgUrl(org, 'join')} onClick={onClose}>Join or sign in</NextLink>
  );
  const tour = org && orgId && !tourActive && (
    <button type="button" aria-label="Tour org" className={styles.tour} onClick={() => { onClose(); startTour(org); }}>
      <FiMap aria-hidden /> <span>Tour org</span>
    </button>
  );

  return (
    <>
      <nav aria-label="Organization" data-tour="nav-links" className={styles.nav}>
        <div className={styles.bar}>
          <NextLink href={poweredPath} aria-label="Powered by Poa" title="Powered by Poa"
            aria-current={current(poweredPath)} className={styles.poa}>
            <NextImage src="/images/poa_logo.webp" width={47} height={35} alt="Poa" />
          </NextLink>
          <NextLink href={homePath} className={styles.about} aria-current={current(homePath)}
            aria-label={`About ${org || 'this organization'}`} title={`About ${org}`}>
            <OrgLogo name={org} logoUrl={logoUrl} className={styles.logo} />
            <span className={styles.orgName}>{org}</span>
          </NextLink>

          <div className={styles.primary}>
            {primaryItems.map(item => (
              <NextLink key={item.name} href={item.path} aria-current={current(item.path)}>
                {item.name}
                {item.name === 'Voting' && voteCount}
              </NextLink>
            ))}
          </div>
          <div className={styles.utilities}>
            {tour}
            {zkEmailInvitesEnabled && (
              <Tooltip label="Claim by Email" hasArrow>
                <NextLink href={orgUrl(org, 'claim')} aria-current={section === 'claim' ? 'page' : undefined}
                  aria-label="Claim by Email"><FiMail aria-hidden /></NextLink>
              </Tooltip>
            )}
            {isAdmin && (
              <Tooltip label="Settings" hasArrow>
                <NextLink href={sectionLink('settings')} aria-current={section === 'settings' ? 'page' : undefined}
                  aria-label="Settings"><FiSettings aria-hidden /></NextLink>
              </Tooltip>
            )}
            {showDraftsChip && (
              <Tooltip label={draftsTooltip} placement="bottom" hasArrow>
                <button type="button" aria-label={`Open task drafts, ${draftsTooltip}`} onClick={() => setIsDraftsModalOpen(true)}>
                  <FiFileText aria-hidden /> <span className={styles.count}>{draftCount}</span>
                </button>
              </Tooltip>
            )}
            <NextLink href={accountPath} aria-current={current(accountPath)} aria-label="Account">
              <FiUser aria-hidden /> <span>Account</span>
            </NextLink>
          </div>

          <label className={styles.picker}>
            <select aria-label="Organization section" value={selected?.path || ''}
              onChange={(event) => router.push(event.target.value)}>
              {!selected && <option value="" disabled>{currentLabel}</option>}
              {sections.map(item => (
                <option key={item.name} value={item.path}>
                  {item.name}{item.name === 'Voting' && needsVoteCount > 0 ? ` (${needsVoteCount} ${needsVoteCount === 1 ? 'needs' : 'need'} your vote)` : ''}
                </option>
              ))}
            </select>
            <FiChevronDown aria-hidden />
          </label>
          {signIn}
          <button ref={menuButton} type="button" className={styles.hamburger} aria-label="Open menu"
            aria-expanded={isOpen} aria-haspopup="dialog" onClick={handleOpen}>
            <FiMenu size={21} aria-hidden />
          </button>
        </div>
      </nav>
      <Box h={NAVBAR_MOBILE_HEIGHT} display={{ base: 'block', md: 'none' }} aria-hidden />

      <Drawer isOpen={isOpen} placement="right" onClose={onClose} size="xs"
        initialFocusRef={menuClose} finalFocusRef={menuButton}>
        <DrawerOverlay bg="blackAlpha.600" />
        <DrawerContent bg="#0d1019" color="white">
          <DrawerCloseButton ref={menuClose} color="white" mt="6px" />
          <DrawerHeader pr={12} fontSize="md" overflowWrap="anywhere">
            <div className={styles.drawerHeader}>
              <NextImage src="/images/poa_og.webp" alt="" width={54} height={28} />
              {org}
            </div>
          </DrawerHeader>
          <DrawerBody px={5} pb={8}>
            <nav className={styles.menu} aria-label="All sections">
              {[primaryItems, secondaryItems].map((group, index) => (
                <div key={index}>
                  {group.map(item => (
                    <NextLink key={item.name} href={item.path} aria-current={current(item.path)}
                      prefetch={false} onClick={onClose}>
                      {item.name}
                      {item.name === 'Voting' && voteCount}
                    </NextLink>
                  ))}
                  {index === 0 && showDraftsChip && (
                    <button type="button" onClick={() => { onClose(); setIsDraftsModalOpen(true); }}>
                      <FiFileText aria-hidden /> {draftsTooltip}
                    </button>
                  )}
                  {index === 1 && tour}
                </div>
              ))}
              <NextLink href={poweredPath} prefetch={false} onClick={onClose}
                aria-current={current(poweredPath)}>Powered by Poa</NextLink>
            </nav>
            {/* Profile Hub is already one of the menu destinations. */}
            {(accountPending || !signedIn || !hasMemberRole) && <Box mt={4}>{signIn}</Box>}
          </DrawerBody>
        </DrawerContent>
      </Drawer>

      {/* Keep draft submission state after first open without adding its
          transaction dependencies to every initial organization visit. */}
      {(isDraftsModalOpen || draftsModalLoaded) && <DraftsReviewModal
        isOpen={isDraftsModalOpen}
        onClose={() => setIsDraftsModalOpen(false)}
        drafts={drafts}
        removeDraft={removeDraft}
        clearProjectDrafts={clearProjectDrafts}
        activeProjectId={null}
        destColumnId="open"
        onSwitchToProject={handleSwitchToProject}
      />}
    </>
  );
});

Navbar.displayName = 'Navbar';

export default Navbar;
