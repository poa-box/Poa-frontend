import React, { useState } from 'react';
import { Box, Button, Flex, Heading, Text } from '@chakra-ui/react';
import { FiLink } from 'react-icons/fi';
import SubjectVouchPanel from '@/components/accessV2/SubjectVouchPanel';
import useOnboardingColors from '@/components/shared/useOnboardingColors';
import { groupJoinRoles, hasJoinVouchRoute } from '@/lib/accessV2/joinRoles';

// A way to qualify is not a promise that a particular account can join.
// A block, a full role or a pending eligibility check still takes precedence.
export function roleRequirement(role, emailRoute) {
  const ways = [];
  if (emailRoute) ways.push('Email invitation');
  if (hasJoinVouchRoute(role.vouchConfig)) {
    const { quorum, voucherSubjectName } = role.vouchConfig;
    const from = voucherSubjectName ? ` from ${voucherSubjectName}` : '';
    ways.push(`${quorum} vouch${quorum === 1 ? '' : 'es'}${from}`);
  }
  return ways.join(' or ');
}

function RoleGroup({ label, collapsed, requested, children }) {
  const colors = useOnboardingColors();
  // Closed groups don't need a live count for every vouchable role. Once
  // opened, keep panels mounted so closing can't cancel a pending action.
  const [visited, setVisited] = useState(false);
  if (!collapsed) return children(true);
  return (
    <Box as="details" borderTop="1px solid" borderColor={colors.line}
      open={requested || undefined} onToggle={e => { if (e.currentTarget.open) setVisited(true); }}>
      <Box as="summary" py={3} fontWeight="600" cursor="pointer" _hover={{ color: colors.link }}>
        {label}
      </Box>
      {children(requested || visited)}
    </Box>
  );
}

export default function JoinRoles({
  roles, states, autoJoinRoles, accountAddress, isAuthenticated, inviteSummary, invitedSubject, inviteUser,
  canChangeMembership, isBusy, join, share, refetch,
}) {
  const colors = useOnboardingColors();
  const defaults = new Set(autoJoinRoles.map(role => role.subjectId));
  const priority = role => role.subjectId === invitedSubject ? 0 : defaults.has(role.subjectId) ? 1 : 2;
  const ordered = [...roles].sort((a, b) => priority(a) - priority(b));
  const groups = groupJoinRoles(ordered, states, { isAuthenticated, inviteSummary });
  const containsRequest = group => groups[group].some(({ role }) => role.subjectId === invitedSubject);
  const order = ['available', 'checking', 'held', 'other']
    .filter(group => groups[group].length)
    .sort((a, b) => Number(containsRequest(b)) - Number(containsRequest(a)));
  const vouching = Boolean(invitedSubject && inviteUser);
  const heading = isAuthenticated ? 'Choose a role' : groups.available.length ? 'Ways to join' : 'Roles';

  return (
    <Box>
      <Flex align="center" justify="space-between" gap={2} wrap="wrap" mb={3}>
        <Heading as="h2" fontFamily="var(--commons-heading)" fontSize="xl" letterSpacing="-.03em">
          {vouching ? 'Vouch request' : heading}
        </Heading>
        {isAuthenticated && (
          <Button variant="link" color={colors.link} size="sm" minH="44px" onClick={refetch}>
            Refresh eligibility
          </Button>
        )}
      </Flex>
      {invitedSubject && !order.some(containsRequest) && (
        <Text role="status" mb={3} fontSize="sm" color={colors.muted}>We couldn’t find the role in this link. Ask the sender for a new one.</Text>
      )}
      {!roles.length && !invitedSubject && <Text color={colors.muted}>No roles are available yet.</Text>}
      {order.map(group => {
        const entries = groups[group];
        const title = { available: 'Ways to join', held: 'Roles you hold', other: 'Other roles', checking: 'Eligibility checks' }[group];
        return (
          <RoleGroup key={group} label={`${title} (${entries.length})`} collapsed={group !== 'available' && roles.length > 1}
            requested={containsRequest(group)}>
            {visible => entries.map(({ role, state, emailRoute }) => {
              const id = role.subjectId;
              const requested = id === invitedSubject && inviteUser;
              const showVouches = hasJoinVouchRoute(role.vouchConfig);
              const target = requested || accountAddress;
              const panel = showVouches && target && visible && (
                <Box mt={2}><SubjectVouchPanel subjectId={id} user={target} /></Box>
              );
              const requirement = roleRequirement(role, emailRoute);
              const needsSupport = states[id]?.reason === 9 && (requirement || 'You can’t join this role directly.');
              const explanation = isAuthenticated
                ? needsSupport || state.message
                : role.defaultAllow ? 'Open signup' : requirement;
              return (
                <Box key={id} borderTop="1px solid" borderColor={colors.line} py={3} overflowWrap="anywhere">
                  <Flex gap={2} align="center" wrap="wrap" justify="space-between">
                    <Box minW={0}>
                      <Text fontWeight="600">{role.name}</Text>
                      {explanation && <Text fontSize="sm" mt={1} color={colors.muted}>{explanation}</Text>}
                    </Box>
                    {isAuthenticated && !state.isMember && (
                      <Button isDisabled={!state.canClaim || !canChangeMembership} isLoading={isBusy(`claim:${id}`)}
                        variant="outline" color={colors.link} size="sm" minH="40px" h="auto" py={2} maxW="100%"
                        whiteSpace="normal" _disabled={{ color: colors.muted, opacity: 1, cursor: 'not-allowed', bg: colors.soft }}
                        onClick={() => join(role)}>Join {role.name}</Button>
                    )}
                  </Flex>
                  {requested && panel}
                  {showVouches && isAuthenticated && (
                    <Button mt={2} variant="link" color={colors.link} size="sm" minH="40px"
                      leftIcon={<FiLink />} onClick={() => share(role)}>Copy your vouch link</Button>
                  )}
                  {!requested && panel}
                </Box>
              );
            })}
          </RoleGroup>
        );
      })}
    </Box>
  );
}
