import React from 'react';
import { Text, VStack } from '@chakra-ui/react';
import LeaderboardCard from '@/components/leaderboard/LeaderboardCard';
import { useOrgTheme } from '@/hooks/useOrgTheme';

function TopThreePodium({ users, onUserClick, hasMoreUsers = false }) {
  const { onBackground } = useOrgTheme();
  if (!users?.length) return null;

  return (
    <VStack spacing={3} w="100%" maxW="800px">
      {users.slice(0, 3).map((user, index) => (
        <LeaderboardCard key={user.id} user={user} rank={index + 1} onClick={onUserClick} isTopThree />
      ))}
      {hasMoreUsers && (
        <Text as="h2" pt={2} fontSize="md" color={onBackground} fontWeight="semibold">
          Other contributors
        </Text>
      )}
    </VStack>
  );
}

export default TopThreePodium;
