/**
 * AdditionalMembersInput - Pick the people who receive a role at launch.
 *
 * Replaces the free-text username fields the Team step used to ship. Those only
 * surfaced a typo at deploy time, where `resolveRoleUsernames` throws and aborts
 * a transaction the founder has already paid to prepare. Searching resolves the
 * address up front — same component and cross-chain search the vouch flow and
 * task assignment already use — so a member is either verified or not in the list.
 */

import React, { useMemo, useState } from 'react';
import {
  Box,
  VStack,
  HStack,
  Text,
  Icon,
  IconButton,
  Badge,
} from '@chakra-ui/react';
import { PiX, PiWarning } from 'react-icons/pi';
import { UserSearchInput } from '@/components/common';
import UserIdentity from '@/components/common/UserIdentity';
import { useAuth } from '@/context/authState';
import { getAdditionalMembers, memberLabel } from '@/features/deployer/utils/additionalMembers';

/**
 * One selected member row.
 */
function MemberRow({ member, isDeployer, onRemove }) {
  const isUnresolved = !member.address;

  return (
    <HStack
      px={3}
      py={2}
      bg={isUnresolved ? 'orange.50' : 'warmGray.50'}
      border="1px solid"
      borderColor={isUnresolved ? 'orange.200' : 'warmGray.200'}
      borderRadius="md"
      justify="space-between"
      spacing={2}
    >
      {isUnresolved ? (
        // Legacy free-text entry: no address, so it can still fail at deploy.
        <HStack spacing={2} minW={0} flex={1}>
          <Icon as={PiWarning} boxSize={3.5} color="orange.500" flexShrink={0} />
          <Text fontSize="sm" color="warmGray.700" overflow="hidden" textOverflow="ellipsis" whiteSpace="nowrap">
            {memberLabel(member)}
          </Text>
          <Badge colorScheme="orange" fontSize="0.6rem" textTransform="none" flexShrink={0}>
            Unverified
          </Badge>
        </HStack>
      ) : (
        <HStack spacing={2} minW={0} flex={1}>
          <UserIdentity
            address={member.address}
            usernameHint={member.username}
            size="xs"
            showName={false}
            link={false}
          />
          <VStack align="start" spacing={0} minW={0} flex={1}>
            <HStack spacing={2} minW={0}>
              <Text fontSize="sm" color="warmGray.900" fontWeight="medium">
                {member.username || 'No username registered'}
              </Text>
              {isDeployer && (
                <Badge colorScheme="green" fontSize="0.6rem" textTransform="none" flexShrink={0}>
                  You
                </Badge>
              )}
            </HStack>
            {/* The resolved address is the point of the search — show what was
                actually captured, so two similar usernames stay distinguishable. */}
            <Text fontSize="xs" color="warmGray.500" fontFamily="mono">
              {memberLabel({ address: member.address })}
            </Text>
          </VStack>
        </HStack>
      )}

      <IconButton
        size="md"
        icon={<Icon as={PiX} />}
        onClick={onRemove}
        aria-label={`Remove ${memberLabel(member) || 'member'}`}
        variant="ghost"
        color="warmGray.700"
        _hover={{ color: 'red.500', bg: 'red.50' }}
      />
    </HStack>
  );
}

/**
 * @param {Object} props
 * @param {Object} props.role - Role object from wizard state
 * @param {Function} props.onChange - Called with the next member array
 */
export function AdditionalMembersInput({ role, onChange }) {
  const { accountAddress } = useAuth();
  const members = useMemo(() => getAdditionalMembers(role), [role]);
  // UserSearchInput clears itself on select, so a rejected pick would otherwise
  // look like the click did nothing.
  const [notice, setNotice] = useState(null);

  const deployerAddress = accountAddress ? accountAddress.toLowerCase() : null;
  const mintsToDeployer = Boolean(role?.distribution?.mintToDeployer);

  const selectedAddresses = useMemo(
    () => new Set(members.map((m) => m.address).filter(Boolean)),
    [members]
  );

  // Avoid listing a founder twice even though coreDeployment deduplicates them.
  const deployerAlreadyCovered = mintsToDeployer && Boolean(deployerAddress);

  const handleSelect = (result) => {
    if (!result?.address) return;
    const address = result.address.toLowerCase();

    if (selectedAddresses.has(address)) {
      setNotice(`${result.username || memberLabel({ address })} is already on this role.`);
      return;
    }
    if (deployerAlreadyCovered && address === deployerAddress) {
      setNotice('You already receive this role through "Assign to me".');
      return;
    }

    setNotice(null);
    onChange([...members, { address, username: result.username || null }]);
  };

  const handleRemove = (idx) => {
    setNotice(null);
    onChange(members.filter((_, i) => i !== idx));
  };

  const duplicateDeployerIdx = deployerAlreadyCovered
    ? members.findIndex((m) => m.address === deployerAddress)
    : -1;

  return (
    <Box>
      <Text fontSize="15px" fontWeight="600" mb={2}>
        Add founding members
      </Text>
      <VStack spacing={2} align="stretch">
        {members.map((member, idx) => (
          <MemberRow
            key={member.address || `${member.username}-${idx}`}
            member={member}
            isDeployer={Boolean(deployerAddress) && member.address === deployerAddress}
            onRemove={() => handleRemove(idx)}
          />
        ))}

        <UserSearchInput
          onSelect={handleSelect}
          placeholder="Username or address"
          size="md"
          variant="light"
          resultsPlacement="inline"
        />

        {notice && (
          <Text role="status" fontSize="sm" color="orange.800">
            {notice}
          </Text>
        )}

        {duplicateDeployerIdx >= 0 && (
          <Text role="status" fontSize="sm" color="orange.800">
            You’re listed twice. You’ll receive this role once at launch.
          </Text>
        )}

      </VStack>
    </Box>
  );
}

export default AdditionalMembersInput;
