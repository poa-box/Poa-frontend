import React from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalCloseButton,
  Box,
  HStack,
  VStack,
  Text,
  Grid,
  Avatar,
  Badge,
} from '@chakra-ui/react';
import { glassLayerStyle } from '@/components/shared/glassStyles';
import CopyAddressButton from '@/components/profile/CopyAddressButton';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import UsernameLink from '@/components/common/UsernameLink';
import { usePOContext } from '@/context/POContext';
import { useIdentity } from '@/context/IdentityContext';
import useIpfsImage from '@/hooks/useIpfsImage';

const getMedalColor = (rank) => {
  switch (rank) {
    case 1:
      return 'gold';
    case 2:
      return 'silver';
    case 3:
      return '#cd7f32';
    default:
      return null;
  }
};

const getRankLabel = (rank) => {
  switch (rank) {
    case 1:
      return '1st Place';
    case 2:
      return '2nd Place';
    case 3:
      return '3rd Place';
    default:
      return `Rank #${rank}`;
  }
};

function LeaderboardUserModal({ isOpen, onClose, user, rank, roleNames = {} }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const identity = useIdentity(user?.address);
  // Same precedence as <UserIdentity>: the cross-chain identity wins only when
  // it resolved an avatar at all, otherwise this org's own leaderboard record
  // does. See UserIdentity for why a resolved record can legitimately be
  // avatar-less while the org chain holds the image.
  const avatarCid = identity?.avatarCid || user?.avatarCid || null;
  const avatarSrc = useIpfsImage(avatarCid);

  if (!user) return null;

  const medalColor = getMedalColor(rank);
  const userRoles = (user.hatIds || [])
    .map((hatId) => roleNames[hatId])
    .filter(Boolean);

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" isCentered>
      <ModalOverlay bg="blackAlpha.700" />
      <ModalContent
        bg="transparent"
        borderRadius="2xl"
        mx={4}
        overflow="hidden"
        position="relative"
      >
        <Box
          style={{
            ...glassLayerStyle,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
          }}
        />

        <ModalCloseButton color="white" zIndex={1} />

        <ModalHeader pt={8} pb={4}>
          <VStack spacing={4} align="center">
            {/* Rank badge */}
            <Badge
              px={4}
              py={1}
              borderRadius="full"
              bg="whiteAlpha.100"
              textTransform="none"
              color={medalColor || 'purple.300'}
              border={`1px solid ${medalColor || 'rgba(148, 115, 220, 0.5)'}`}
              fontSize="sm"
              fontWeight="bold"
            >
              {getRankLabel(rank)}
            </Badge>

            {/* Avatar */}
            <Avatar
              size="xl"
              name={user.name}
              src={avatarSrc || undefined}
              bg="purple.500"
              border={`3px solid ${medalColor || 'purple.400'}`}
            />

            {/* Username */}
            <UsernameLink
              username={user.name}
              hasUsername={user.hasUsername}
              fontSize="2xl"
              fontWeight="bold"
              color="white"
            />

            {/* Address with copy */}
            <CopyAddressButton address={user.address} showAddress />
          </VStack>
        </ModalHeader>

        <ModalBody pb={8}>
          <VStack spacing={6}>
            <Grid as="dl" templateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap={3} w="100%" color="white" overflowWrap="anywhere">
              <Text as="dt">{tokenLabel} balance</Text>
              <Text as="dd" textAlign="right">{user.token}</Text>
              <Text as="dt">Tasks completed</Text>
              <Text as="dd" textAlign="right">{user.totalTasksCompleted}</Text>
              <Text as="dt">Votes cast</Text>
              <Text as="dd" textAlign="right">{user.totalVotes}</Text>
            </Grid>

            {/* Role badges */}
            {userRoles.length > 0 && (
              <VStack spacing={2} align="center" w="100%">
                <Text fontSize="sm" color="gray.300">
                  Roles
                </Text>
                <HStack flexWrap="wrap" justify="center" spacing={2}>
                  {userRoles.map((roleName, idx) => (
                    <Badge
                      key={idx}
                      colorScheme="purple"
                      textTransform="none"
                      whiteSpace="normal"
                      overflowWrap="anywhere"
                      borderRadius="full"
                      px={3}
                      py={1}
                    >
                      {roleName}
                    </Badge>
                  ))}
                </HStack>
              </VStack>
            )}
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

export default LeaderboardUserModal;
