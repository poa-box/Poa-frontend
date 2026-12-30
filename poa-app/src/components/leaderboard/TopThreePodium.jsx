import React from 'react';
import { Text, VStack } from '@chakra-ui/react';
import LeaderboardCard from '@/components/leaderboard/LeaderboardCard';

function TopThreePodium({ users, identities, onUserClick, hasMoreUsers = false }) {
  if (!users?.length) return null;

  return (
    <VStack align="stretch" spacing={2} w="100%">
      {users.slice(0, 3).map((user, index) => (
        <LeaderboardCard
          key={user.id} user={user} rank={index + 1} onClick={onUserClick} isTopThree
          batchIdentity={identities?.get(user.address?.toLowerCase())}
        />
      ))}
      {hasMoreUsers && (
        <Text as="h2" pt={5} fontSize="xl" fontFamily="var(--commons-heading)" letterSpacing="-.03em" fontWeight="semibold">
          Other contributors
        </Text>
      )}
    </VStack>
  );
}

export default TopThreePodium;
