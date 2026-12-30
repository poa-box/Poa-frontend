import React, { useMemo, useState } from 'react';
import AccountLoadingState from '@/components/common/AccountLoadingState';
import AccountControl from '@/components/common/AccountControl';
import SignInModal from '@/components/passkey/SignInModal';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import CommunityLoadingState from '@/components/shared/CommunityLoadingState';
import { useUserContext } from '@/context/UserContext';
import { usePOContext } from '@/context/POContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useAuth } from '@/context/authState';
import { useAuthoritySubjects, useMyMemberships } from '@/hooks/accessV2';
import { buildV2ProfileView } from '@/lib/accessV2/profileBridge';
import { profileMemberSince } from '@/lib/profile/hub';
import ProfileEditor from '@/components/account/ProfileEditor';
import { useGlobalAccount } from '@/hooks/useGlobalAccount';
import { notificationIdentity } from '@/hooks/transactionNotificationLifecycle';
import ProfileHeader from '@/components/profileHub/ProfileHeader';
import ProfileMark from '@/components/profileHub/ProfileMark';
import ExecutiveMenuModal from '@/components/profileHub/ExecutiveMenuModal';
import UserRolesCard from '@/components/profileHub/UserRolesCard';
import TokenActivityCard from '@/components/profileHub/TokenActivityCard';
import TokenRequestCard from '@/components/profileHub/TokenRequestCard';
import { RequestCancellations } from '@/components/tokenRequest/RequestCancellations';
import RoleProgressionCard from '@/components/profileHub/RoleProgressionCard';
import ProfileActivity from '@/components/profileHub/ProfileActivity';
import { useAllProjectsFlatTasks } from '@/components/TaskManager/views/useFlatTasks';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/components/profileHub/ProfileHub.module.css';

function ProfileSignInOptions() {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.center}>
      <div className={styles.welcome}>
        <div className={styles.picture}><ProfileMark /></div>
        <h1>You’re disconnected</h1>
        <p>Sign in again to view your profile.</p>
        <div className={styles.options}>
          <button type="button" className={styles.primary} onClick={() => setOpen(true)}>Sign in options</button>
          <div className={styles.account}><AccountControl /></div>
        </div>
        <SignInModal variant="join" isOpen={open} onClose={() => setOpen(false)} />
      </div>
    </div>
  );
}

function MemberProfile({ userAddress, userDAO }) {
  const account = useGlobalAccount();
  const { participationTokenAddress } = usePOContext();
  const { setGraphUsername } = useUserContext();
  const [editing, setEditing] = useState(null);

  // A role refresh must hide privileged controls, but it shouldn't discard a
  // global profile draft or interrupt a confirmed edit's indexed refresh.
  return (
    <>
      <RequestCancellations key={participationTokenAddress}>
        <MemberContent userAddress={userAddress} userDAO={userDAO} account={account} onEdit={() => setEditing(true)} />
      </RequestCancellations>
      {editing !== null && (
        <ProfileEditor account={account} onUsernameChange={setGraphUsername}
          isOpen={editing} onClose={() => setEditing(false)} />
      )}
    </>
  );
}

function MemberContent({ userAddress, userDAO, account, onEdit }) {
  const { recommendedTasks, projectsLoading, projectsError, refetchProjects } = useProjectContext();
  const flatTasks = useAllProjectsFlatTasks();
  const { claimedTasks, graphUsername, userDataLoading, error, userData } = useUserContext();
  const { avatarCidMap, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const username = account.globalUsername || graphUsername;
  const profileReady = !account.isLoading && !account.isUnavailable && account.hasAccount === true;
  // Saving a profile omits cleared fields. Don't bring a removed avatar back
  // from the directory when the account has supplied its own profile.
  const hasProfile = account.hasAccount === true && !!account.profileMetadata;

  // The authority projection already carries role names, effective permissions
  // and claimability. Loading the whole team directory would duplicate that work.
  const subjects = useAuthoritySubjects();
  const memberships = useMyMemberships(userAddress);
  const profile = useMemo(() => buildV2ProfileView({
    roles: subjects.roles,
    memberships: memberships.rows,
    claimableMemberships: memberships.claimable,
  }), [subjects.roles, memberships.rows, memberships.claimable]);

  const [approvalsOpen, setApprovalsOpen] = useState(false);
  const rolesError = subjects.authority.error || subjects.error || memberships.error;
  if (rolesError || error) {
    return (
      <div className={styles.center}>
        <div className={styles.welcome}>
          <h1>Profile Hub</h1>
          <p role="alert">{rolesError ? 'We couldn’t load your roles.' : 'We couldn’t load your profile.'}</p>
          <button type="button" className={styles.primary} onClick={() => window.location.reload()}>Try again</button>
        </div>
      </div>
    );
  }
  if (!subjects.enabled || subjects.authority.loading || subjects.loading || memberships.loading || userDataLoading) {
    return <div className={styles.center}><CommunityLoadingState label="Loading your place in the community…" /></div>;
  }

  return (
    <>
      <ProfileHeader
        username={username}
        address={userAddress}
        avatarCid={account.profileMetadata?.avatar || (hasProfile ? null : avatarCidMap?.[username])}
        allowIdentityFallback={!account.isLoading && !hasProfile}
        orgName={userDAO}
        dateJoined={profileMemberSince(userData?.firstSeenAt)}
        canApproveRequests={profile.canApproveRequests}
        profileMetadata={account.profileMetadata}
        profileReady={profileReady}
        onEditProfileClick={onEdit}
        onExecutiveMenuClick={() => setApprovalsOpen(true)}
      />
      <div className={styles.columns}>
        <div className={styles.column}>
          <ProfileActivity
            claimedTasks={claimedTasks}
            userAddress={userAddress}
            flatTasks={flatTasks}
            recommendedTasks={recommendedTasks}
            projectsLoading={projectsLoading}
            projectsError={projectsError}
            refetchProjects={refetchProjects}
            userDAO={userDAO}
            tokenLabel={tokenLabel}
          />
          {(profile.progressionItems.length > 0 || profile.claimableRoles.length > 0) && (
            <RoleProgressionCard
              progressionItems={profile.progressionItems}
              claimableRoleItems={profile.claimableRoles}
              userDAO={userDAO}
            />
          )}
        </div>
        <div className={styles.column}>
          <UserRolesCard userHatIds={profile.userRoleIds} roles={profile.roles} userDAO={userDAO} />
          <TokenActivityCard
            ptBalance={userData?.participationTokenBalance == null ? null : Number(userData.participationTokenBalance)}
            tasksCompleted={userData?.tasksCompleted}
            totalVotes={userData?.totalVotes}
          >
            {profile.canRequestTokens && <TokenRequestCard hasMemberRole embedded />}
          </TokenActivityCard>
        </div>
      </div>
      {profile.canApproveRequests && (
        <ExecutiveMenuModal isOpen={approvalsOpen} onClose={() => setApprovalsOpen(false)}
          hasApproverRole={profile.canApproveRequests} userDAO={userDAO} />
      )}
    </>
  );
}

export default function ProfileHub() {
  const orgGate = useOrgGate();
  const userDAO = useOrgName();
  const po = usePOContext();
  const auth = useAuth();
  const { accountAddress, isAuthenticated, isAuthHydrated } = auth;
  if (orgGate) return orgGate;

  // Keep unverified identities out of the hub. Switching account or organization
  // also clears any open dialogs before their callbacks can reach the next user.
  let content;
  if (isAuthHydrated && !isAuthenticated) {
    content = <ProfileSignInOptions />;
  } else if (!isAuthHydrated || !accountAddress) {
    content = <div className={styles.center}><AccountLoadingState /></div>;
  } else {
    content = <MemberProfile key={notificationIdentity({ auth, po })} userAddress={accountAddress} userDAO={userDAO} />;
  }
  return (
    <>
      <Navbar />
      <main className={`poa-commons ${styles.page}`}>{content}</main>
    </>
  );
}
