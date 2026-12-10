import React, { useState } from 'react';
import { useRouter } from 'next/router';
import { Alert, AlertIcon, Badge, Box, Button, Heading, HStack, Text, VStack, useDisclosure, useToast } from '@chakra-ui/react';
import SEOHead from '@/components/common/SEOHead';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import AccountControl from '@/components/common/AccountControl';
import AccountLoadingState from '@/components/common/AccountLoadingState';
import { JoinLayout, JoinAccountStart, JoinInvitationStart } from '@/components/join/JoinPresentation';
import { OrgProfileReturnStatus, useOrgProfileReturn } from '@/components/join/OrgProfileReturn';
import useOnboardingColors from '@/components/shared/useOnboardingColors';
import SignInModal from '@/components/passkey/SignInModal';
import SolidarityOnboardingModal from '@/components/passkey/SolidarityOnboardingModal';
import PasskeyOnboardingModal from '@/components/passkey/PasskeyOnboardingModal';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { subjectHoldsPerm } from '@/lib/voting/createGate';
import { PERM_KEYS } from '@/lib/accessV2/permKeys';
import SignupModal from '@/components/account/SignupModal';
import SubjectVouchPanel from '@/components/accessV2/SubjectVouchPanel';
import EmailInviteCard from '@/components/zkEmail/EmailInviteCard';
import PulseLoader from '@/components/shared/PulseLoader';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useAuthorityActions } from '@/hooks/accessV2';
import { useAuthorityJoinRoles } from '@/hooks/useAuthorityJoinRoles';
import { joinRoleState, groupJoinRoles, hasJoinVouchRoute } from '@/lib/accessV2/joinRoles';
import { orgUrl } from '@/util/orgUrl';
import { shareUrl } from '@/util/shortLinks';
import useIpfsImage from '@/hooks/useIpfsImage';
import { useZkEmailInviteSummary } from '@/hooks/useZkEmailInviteSummary';

export default function JoinPage() {
  const router = useRouter();
  const orgGate = useOrgGate({
    notFoundTitle: () => 'That invite points to an organization we can’t find',
    notFoundBody: 'Names are case-sensitive, and a brand-new org can take a minute to appear. Ask whoever shared the link to check it, or browse the organizations that are live now.',
  });
  const { orgName, poDescription, quickJoinContractAddress, logoUrl } = usePOContext();
  const orgLogoSrc = useIpfsImage(logoUrl);
  const colors = useOnboardingColors();
  const { isAuthenticated, accountAddress, isAuthHydrated } = useAuth();
  const { graphUsername } = useUserContext();
  const { roles, authority, loading, error, snapshot, states, refetch } = useAuthorityJoinRoles();
  const { claim, isBusy } = useAuthorityActions();
  const [claimError, setClaimError] = useState(null);
  const [joining, setJoining] = useState(false);
  const { organization, executeWithNotification, isReady } = useWeb3();
  const autoJoinRoles = roles.filter(role => subjectHoldsPerm(role, PERM_KEYS.QJ_AUTOJOIN));
  // Classification uses complete, uncoerced core observations. A normalized false
  // can otherwise mean a missing default, which cannot authorize atomic signup.
  const autoJoinConfigs = autoJoinRoles.map(role => snapshot?.coverage.status === 'complete'
    ? snapshot.data.subjects.find(subject => subject.subjectId === role.subjectId) : null);
  const knownVouchGate = config => config?.defaultAllow === false
    && Number.isInteger(Number(config.vouchConfig?.quorum))
    && Number(config.vouchConfig.quorum) > 0 && Number(config.vouchConfig.quorum) <= 4294967295;
  const atomicAccountJoin = autoJoinConfigs.length > 0 && autoJoinConfigs.every(config => config?.defaultAllow === true);
  const accountBeforeVouch = autoJoinConfigs.some(knownVouchGate)
    && autoJoinConfigs.every(config => config?.defaultAllow === true || knownVouchGate(config));
  const signupUnavailable = autoJoinConfigs.length > 0 && !atomicAccountJoin && !accountBeforeVouch;
  const canAutoJoin = autoJoinRoles.length > 0 && autoJoinRoles.every(role => joinRoleState(states[role.subjectId]).canClaim);
  const autoJoinStates = autoJoinRoles.map(role => ({ role, state: joinRoleState(states[role.subjectId]) }));
  const holdsAutoJoinRoles = autoJoinStates.length > 0 && autoJoinStates.every(({ state }) => state.isMember);
  const hasVouchGatedRoles = roles.some(role => hasJoinVouchRoute(role.vouchConfig));
  const requiresInvitation = autoJoinRoles.length === 0 && !hasVouchGatedRoles && !roles.some(role => role.defaultAllow === true);
  const inviteSummary = useZkEmailInviteSummary();
  const canClaimWithEmail = inviteSummary.status === 'active' || inviteSummary.status === 'degraded';
  const membershipLoading = loading || authority.loading;
  const membershipError = error || authority.error;
  const canChangeMembership = isAuthHydrated && isAuthenticated && accountAddress && authority.enabled && !authority.paused && !membershipLoading && !membershipError;
  const signIn = useDisclosure();
  const createAccount = useDisclosure();
  const username = useDisclosure();
  const toast = useToast();
  // Adopted role IDs keep old invite links useful; all writes go to the authority.
  const invitedSubject = String(router.query.subjectId || router.query.hatId || '');
  const inviteUser = typeof router.query.vouch === 'string' && /^0x[0-9a-f]{40}$/i.test(router.query.vouch)
    ? router.query.vouch : null;
  const profileReturn = useOrgProfileReturn({
    enabled: router.query.view !== 'roles' && !invitedSubject && !inviteUser,
  });

  const join = async role => {
    if (!canChangeMembership || !joinRoleState(states[role.subjectId]).canClaim) return;
    setClaimError(null);
    const result = await claim(role.subjectId, role.name);
    if (!result?.success && result?.error) setClaimError(result.error.message);
  };
  const joinOrganization = async () => {
    if (!organization || !isReady || !quickJoinContractAddress || !canChangeMembership || !canAutoJoin) return;
    setJoining(true);
    try {
      const result = await executeWithNotification(() => organization.quickJoinWithUser(quickJoinContractAddress, {
        paymasterHatIds: autoJoinRoles.map(role => role.subjectId),
      }), { pendingMessage: 'Joining organization…', successMessage: 'You joined the organization.', refreshEvent: 'member:joined' });
      if (!result?.success && result?.error) setClaimError(result.error.message);
    } finally { setJoining(false); }
  };
  const share = async role => {
    if (!isAuthHydrated || !isAuthenticated || !accountAddress || !authority.enabled) return;
    try {
      // The short-link codec retains adopted ids under hatId; JoinPage accepts both aliases.
      const link = await shareUrl('/join/', { org: orgName, hatId: role.subjectId, vouch: accountAddress });
      await navigator.clipboard.writeText(link);
      toast({ title: 'Vouch link copied', description: 'Share it with a member who can vouch for this role.', status: 'success' });
    } catch {
      toast({ title: 'Could not copy the link', status: 'error' });
    }
  };

  const roleGroups = groupJoinRoles(roles, states, { isAuthenticated, inviteSummary, invitedSubject });
  const roleContent = !profileReturn && isAuthHydrated && !membershipLoading && !membershipError && authority.enabled ? (
    <Box borderTop="1px solid" borderColor={colors.line} pt={5}>
      <HStack justify="space-between" mb={4} flexWrap="wrap">
        <Heading as="h2" size="sm">Choose a role</Heading>
        {isAuthenticated && <Button size="sm" variant="outline" onClick={refetch}>Refresh eligibility</Button>}
      </HStack>
      <VStack align="stretch" spacing={4}>
        {!roles.length && <Text color={colors.muted}>No roles are available yet.</Text>}
        {Object.entries(roleGroups).filter(([, entries]) => entries.length).map(([group, entries]) => (
          <Box as={group === 'other' || group === 'held' ? 'details' : 'section'} key={group} open={(group === 'held' || group === 'other') && entries.some(({ role }) => role.subjectId === invitedSubject) ? true : undefined}>
            <Box as={group === 'other' || group === 'held' ? 'summary' : 'h3'} fontWeight="600" py={3} cursor={group === 'other' || group === 'held' ? 'pointer' : undefined} _focusVisible={{ boxShadow: colors.focusRing }}>
              {({ held: 'Roles you hold', available: 'Ways to join', checking: 'Eligibility to check', other: 'Other roles' })[group]} ({entries.length})
            </Box>
            <VStack align="stretch" spacing={4}>
              {entries.map(({ role, state, emailRoute }) => {
                const showVouches = hasJoinVouchRoute(role.vouchConfig);
                const target = invitedSubject === role.subjectId && inviteUser ? inviteUser : accountAddress;
                return (
                  <Box key={role.subjectId} border="1px solid" borderColor={colors.line} borderRadius="lg" p={4}>
                    <VStack align="stretch" spacing={3}>
                      <HStack justify="space-between">
                        <Text fontWeight="600">{role.name}</Text>
                        {state.isMember && <Badge colorScheme="green">Member</Badge>}
                      </HStack>
                      {isAuthenticated ? <>
                        <Text fontSize="sm" color={colors.muted}>{!state.canClaim && !state.isMember && states[role.subjectId]?.reason === 9 && (emailRoute || showVouches) ? 'Complete an available joining route, then refresh eligibility.' : state.message}</Text>
                        {!state.isMember && <Button colorScheme="amethyst" isDisabled={!state.canClaim || !canChangeMembership} isLoading={isBusy(`claim:${role.subjectId}`)} onClick={() => join(role)}>Join {role.name}</Button>}
                        {showVouches && <Button variant="outline" onClick={() => share(role)}>Copy your vouch link</Button>}
                      </> : <Text fontSize="sm" color={colors.muted}>Sign in to check whether you can join this role.</Text>}
                      {emailRoute && !state.isMember && !state.canClaim && <Button variant="outline" onClick={() => router.push(orgUrl(orgName, 'claim'))}>Continue with email</Button>}
                      {showVouches && target && <SubjectVouchPanel subjectId={role.subjectId} user={target} />}
                    </VStack>
                  </Box>
                );
              })}
            </VStack>
          </Box>
        ))}
      </VStack>
    </Box>
  ) : null;

  if (orgGate) return orgGate;
  return (
    <>
      <SEOHead title={`Join ${orgName}`} description={poDescription} path="/join" />
      <Navbar />
      <JoinLayout
        roles={roleContent}
        orgName={orgName}
        orgLogoSrc={orgLogoSrc}
        isVouching={Boolean(inviteUser && invitedSubject)}
        isAuthenticated={isAuthenticated}
        account={isAuthHydrated && isAuthenticated ? <Box bg="gray.800" borderRadius="lg"><AccountControl label="Account" /></Box> : null}
        cardLabel={requiresInvitation ? 'Membership' : undefined}
        invite={!profileReturn && isAuthHydrated && authority.enabled && !requiresInvitation && canClaimWithEmail && <EmailInviteCard variant="join" summary={inviteSummary} />}
      >
        {profileReturn ? <OrgProfileReturnStatus result={profileReturn} /> : !isAuthHydrated ? <AccountLoadingState /> : membershipLoading ? (
          <VStack spacing={4}><PulseLoader /><Text color={colors.muted}>Loading membership options…</Text></VStack>
        ) : membershipError || !authority.enabled ? (
          <JoinInvitationStart orgName={orgName} status="unknown" hasError onRetry={refetch} isAuthenticated={isAuthenticated} onSignIn={signIn.onOpen} />
        ) : (
          <VStack align="stretch" spacing={6}>
            {authority.paused && <Alert status="info" borderRadius="lg"><AlertIcon />Membership changes are paused. You can still view the roles.</Alert>}
            {claimError && <Alert status="error" borderRadius="lg"><AlertIcon />{claimError}</Alert>}
            {isAuthenticated ? (
              <VStack align="stretch" spacing={3}>
                <Heading as="h2" fontSize="2xl">Your membership</Heading>
                <Text fontSize="sm" color={colors.muted} role="status">
                  {holdsAutoJoinRoles
                    ? 'Your organization membership is held. You can explore additional roles below.'
                    : 'Each role has its own membership and joining requirements. Check your roles below.'}
                </Text>
                {!holdsAutoJoinRoles && autoJoinStates.filter(({ state }) => !state.isMember && !state.canClaim).map(({ role, state }) => (
                  <Text key={role.subjectId} fontSize="sm" color={colors.muted}>{role.name}: {state.message}</Text>
                ))}
                {!holdsAutoJoinRoles && canAutoJoin && !canChangeMembership && !authority.paused && <Text fontSize="sm" color={colors.muted}>Checking your account and membership options before joining.</Text>}
                {!holdsAutoJoinRoles && canAutoJoin && canChangeMembership && (!quickJoinContractAddress || !isReady) && <Text fontSize="sm" color={colors.muted}>Joining is not ready yet. You can refresh eligibility or join an available role below.</Text>}
                {graphUsername && autoJoinRoles.length > 0 && !holdsAutoJoinRoles && <Button colorScheme="amethyst" isDisabled={!canAutoJoin || !canChangeMembership || !quickJoinContractAddress || !isReady} isLoading={joining} onClick={joinOrganization}>Join organization</Button>}
                {!graphUsername && <Button variant="outline" onClick={username.onOpen}>Choose a username</Button>}
                <Button variant="outline" onClick={() => router.push(orgUrl(orgName, 'profile'))}>View your profile</Button>
              </VStack>
            ) : !requiresInvitation ? (
              signupUnavailable ? (
                <JoinInvitationStart orgName={orgName} status="unknown" hasError onRetry={refetch} isAuthenticated={false} onSignIn={signIn.onOpen} />
              ) : <>
                {accountBeforeVouch && <Text fontSize="sm" color={colors.muted}>Create your account first. Then share your vouch link with a member and return here to finish joining.</Text>}
                <JoinAccountStart orgName={orgName} roleName={atomicAccountJoin && autoJoinRoles.length === 1 ? autoJoinRoles[0].name : undefined} onCreate={createAccount.onOpen} onSignIn={signIn.onOpen} isDisabled={authority.paused} />
              </>
            ) : null}
            {requiresInvitation && (
              <JoinInvitationStart
                orgName={orgName} status={inviteSummary.status} onClaim={() => router.push(orgUrl(orgName, 'claim'))}
                onRetry={inviteSummary.refresh} isAuthenticated={isAuthenticated} onSignIn={signIn.onOpen}
              >
                <EmailInviteCard variant="join-details" summary={inviteSummary} />
              </JoinInvitationStart>
            )}

          </VStack>
        )}
      </JoinLayout>
      <SignInModal variant="join" isOpen={signIn.isOpen} onClose={signIn.onClose} onSuccess={refetch} onCreateAccount={!requiresInvitation && !signupUnavailable && authority.enabled ? () => { signIn.onClose(); createAccount.onOpen(); } : undefined} />
      {atomicAccountJoin && quickJoinContractAddress ? (
        <PasskeyOnboardingModal variant="join" showWalletOption isOpen={createAccount.isOpen} onClose={createAccount.onClose} paymasterHatId={autoJoinRoles[0].subjectId} onSuccess={() => { createAccount.onClose(); refetch(); }} />
      ) : !signupUnavailable && (
        <SolidarityOnboardingModal variant="join" needsVouch={accountBeforeVouch} isOpen={createAccount.isOpen} onClose={createAccount.onClose} onSuccess={() => { createAccount.onClose(); refetch(); }} />
      )}
      <SignupModal isOpen={username.isOpen} onClose={username.onClose} />
    </>
  );
}
