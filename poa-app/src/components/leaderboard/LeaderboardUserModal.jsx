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
} from '@chakra-ui/react';
import { commonsDialogProps } from '@/components/shared/commonsDialog';
import CopyAddressButton from '@/components/profile/CopyAddressButton';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import UsernameLink from '@/components/common/UsernameLink';
import { usePOContext } from '@/context/POContext';
import useIpfsImage from '@/hooks/useIpfsImage';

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

function LeaderboardUserModal({ isOpen, onClose, user, rank, identity, roleNames = {} }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  // Same precedence as <UserIdentity>: the cross-chain identity wins only when
  // it resolved an avatar at all, otherwise this org's own leaderboard record
  // does. See UserIdentity for why a resolved record can legitimately be
  // avatar-less while the org chain holds the image.
  const avatarCid = identity?.avatarCid || user?.avatarCid || null;
  const avatarSrc = useIpfsImage(avatarCid);

  if (!user) return null;

  const username = identity?.username || user.name;
  const userRoles = (user.hatIds || [])
    .map((hatId) => roleNames[hatId])
    .filter(Boolean);

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="md" isCentered scrollBehavior="inside">
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent {...commonsDialogProps} overflow="hidden">
        <ModalHeader bg="#f1edff" pr={14} py={5}>
          <HStack spacing={4}>
            <Avatar size="lg" name={username} src={avatarSrc || undefined} color="white" bg="var(--commons-violet)" />
            <Box minW={0}>
              <Text fontFamily="body" fontWeight="600" fontSize="sm" letterSpacing="normal" color="var(--commons-violet)">
                {getRankLabel(rank)}
              </Text>
              <UsernameLink username={username} hasUsername={!!identity?.username || user.hasUsername} fontSize="xl"
                fontWeight="bold" color="var(--commons-ink)" hoverColor="var(--commons-link)" />
            </Box>
          </HStack>
        </ModalHeader>
        <ModalCloseButton />
        <ModalBody py={5}>
          <VStack spacing={4} align="stretch" fontSize="sm">
            {userRoles.length > 0 && (
              <Box pb={4} borderBottom="1px solid var(--commons-line)">
                <Text as="h3" fontWeight="600" mb={1}>Roles</Text>
                <Text color="var(--commons-muted)">{userRoles.join(', ')}</Text>
              </Box>
            )}
            <Grid as="dl" templateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap={3}
              sx={{ dt: { color: 'var(--commons-muted)' }, dd: { fontWeight: 600, fontVariantNumeric: 'tabular-nums' } }}>
              <Text as="dt">{tokenLabel} balance</Text>
              <Text as="dd" textAlign="right">{user.token}</Text>
              <Text as="dt">Tasks completed</Text>
              <Text as="dd" textAlign="right">{user.totalTasksCompleted}</Text>
              <Text as="dt">Votes cast</Text>
              <Text as="dd" textAlign="right">{user.totalVotes}</Text>
            </Grid>

            <HStack justify="space-between" borderTop="1px solid var(--commons-line)" pt={3} flexWrap="wrap">
              <Text color="var(--commons-muted)">Account address</Text>
              <CopyAddressButton address={user.address} showAddress />
            </HStack>
          </VStack>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
}

export default LeaderboardUserModal;
