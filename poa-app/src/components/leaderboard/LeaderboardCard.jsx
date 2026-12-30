import React from 'react';
import { HStack, Grid, Text, IconButton } from '@chakra-ui/react';
import { FiChevronRight } from 'react-icons/fi';
import UserIdentity from '@/components/common/UserIdentity';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

function LeaderboardCard({ user, rank, batchIdentity, onClick, isTopThree = false }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const medalColor = [null, '#ffe292', '#dee4ef', '#ffdbbf'][rank];
  const openDetails = () => onClick(user, rank);

  return (
    <HStack
      w="100%"
      spacing={{ base: 2, md: 4 }}
      p={{ base: 3, md: 4 }}
      borderRadius={isTopThree ? 'xl' : undefined}
      borderBottom={isTopThree ? undefined : '1px solid var(--commons-line)'}
      bg={isTopThree ? '#f3f0ff' : 'white'}
      cursor="pointer"
      _hover={{ bg: isTopThree ? '#ebe5ff' : '#f5f7fc' }}
      onClick={(event) => {
        if (event.target.closest('a, button') || window.getSelection()?.isCollapsed === false) return;
        openDetails();
      }}
    >
      <Text
        flexShrink={0} w={8} h={8} display="grid" placeItems="center" fontWeight="bold"
        bg={medalColor} color={medalColor ? 'var(--commons-ink)' : 'var(--commons-muted)'}
        sx={{ fontVariantNumeric: 'tabular-nums' }} borderRadius="full"
      >
        {rank}
      </Text>
      <Grid
        flex={1} minW={0} alignItems="center" gap={2}
        templateColumns={{ base: 'minmax(0,1fr)', md: 'minmax(0,1fr) minmax(0,1fr)' }}
      >
        <UserIdentity
          address={user.address}
          batchIdentity={batchIdentity}
          usernameHint={user.hasUsername ? user.name : null}
          avatarCidHint={user.avatarCid}
          size={isTopThree ? 'md' : 'sm'}
          nameColor="var(--commons-ink)"
          nameFontSize={isTopThree ? 'md' : 'sm'}
          nameFontWeight="semibold"
          isTruncated
          maxNameW="100%"
        />
        <HStack
          flexWrap="wrap"
          spacing={0}
          columnGap={{ base: 3, md: 5 }}
          fontSize="sm"
          color="var(--commons-muted)"
          overflowWrap="anywhere"
          sx={{ fontVariantNumeric: 'tabular-nums' }}
        >
          <Text color="var(--commons-ink)" fontWeight="semibold">{user.token} {tokenLabel}</Text>
          <Text>{user.totalTasksCompleted} {user.totalTasksCompleted === 1 ? 'task' : 'tasks'}</Text>
          <Text>{user.totalVotes} {user.totalVotes === 1 ? 'vote' : 'votes'}</Text>
        </HStack>
      </Grid>
      <IconButton
        aria-label={`View details for ${batchIdentity?.username || user.name}`}
        aria-haspopup="dialog"
        icon={<FiChevronRight />}
        onClick={openDetails}
        color="var(--commons-link)"
        variant="ghost"
        _hover={{ bg: '#e5ecfc' }}
        _active={{ bg: '#d6e2ff' }}
      />
    </HStack>
  );
}

export default LeaderboardCard;
