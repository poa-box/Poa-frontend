import React from 'react';
import { HStack, VStack, Text, IconButton } from '@chakra-ui/react';
import { FiChevronRight } from 'react-icons/fi';
import UserIdentity from '@/components/common/UserIdentity';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

function LeaderboardCard({ user, rank, onClick, isTopThree = false }) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const medalColor = [null, 'gold', 'silver', '#eda765'][rank];
  const openDetails = () => onClick(user, rank);

  return (
    <HStack
      w="100%"
      spacing={{ base: 2, md: 4 }}
      p={{ base: 3, md: 4 }}
      borderRadius="lg"
      bg="blackAlpha.900"
      cursor="pointer"
      _hover={{ bg: 'gray.800' }}
      onClick={(event) => {
        if (event.target.closest('a, button') || window.getSelection()?.isCollapsed === false) return;
        openDetails();
      }}
    >
      <Text
        flexShrink={0} w={8} h={8} display="grid" placeItems="center" fontWeight="bold"
        color={medalColor || 'gray.300'}
        border={medalColor ? '2px solid currentColor' : undefined} borderRadius="full"
      >
        {rank}
      </Text>
      <VStack align="start" spacing={1} flex={1} minW={0} sx={{ "& > *": { maxWidth: "100%" } }}>
        <UserIdentity
          address={user.address}
          usernameHint={user.hasUsername ? user.name : null}
          avatarCidHint={user.avatarCid}
          size={isTopThree ? 'md' : 'sm'}
          nameColor="white"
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
          color="gray.200"
          overflowWrap="anywhere"
          fontVariantNumeric="tabular-nums"
        >
          <Text color="white" fontWeight="semibold">{user.token} {tokenLabel}</Text>
          <Text>{user.totalTasksCompleted} {user.totalTasksCompleted === 1 ? 'task' : 'tasks'}</Text>
          <Text>{user.totalVotes} {user.totalVotes === 1 ? 'vote' : 'votes'}</Text>
        </HStack>
      </VStack>
      <IconButton
        aria-label={`View details for ${user.name}`}
        aria-haspopup="dialog"
        icon={<FiChevronRight />}
        onClick={openDetails}
        color="white"
        variant="ghost"
        _hover={{ bg: 'whiteAlpha.200' }}
        _active={{ bg: 'whiteAlpha.300' }}
      />
    </HStack>
  );
}

export default LeaderboardCard;
