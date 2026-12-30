import React, { useState } from 'react';
import {
  Box,
  Heading,
  VStack,
  Text,
  Skeleton,
  useDisclosure,
} from '@chakra-ui/react';

import { usePOContext } from '@/context/POContext';
import { useOrgTheme } from '@/hooks/useOrgTheme';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import LeaderboardCard from '@/components/leaderboard/LeaderboardCard';
import LeaderboardUserModal from '@/components/leaderboard/LeaderboardUserModal';
import TopThreePodium from '@/components/leaderboard/TopThreePodium';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';

const Leaderboard = () => {
  const orgGate = useOrgGate();

  const { leaderboardDisplayData: data = [], roleNames, poContextLoading, loading, error } = usePOContext();
  const { pageBackground, onBackground } = useOrgTheme();
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedRank, setSelectedRank] = useState(null);

  const { isOpen, onOpen, onClose } = useDisclosure();

  const handleUserClick = (user, rank) => {
    setSelectedUser(user);
    setSelectedRank(rank);
    onOpen();
  };

  const handleModalClose = () => {
    onClose();
    setSelectedUser(null);
    setSelectedRank(null);
  };

  const topThree = data.slice(0, 3);
  const remaining = data.slice(3);

  // No org to render: a dead end, not a pending state. After every hook.
  if (orgGate) return orgGate;
  return (
    <>
      <Navbar />
      <Box
        position="relative"
        zIndex={0}
        w="100%"
        minH="100vh"
        p={{ base: 4, md: 6 }}
        background={pageBackground()}
      >
        <VStack spacing={4} align="center">
          <Heading as="h1" size="lg" color={onBackground}>Leaderboard</Heading>
          {error && (
            <Text role="status" color={onBackground}>
              {data.length ? 'Could not refresh the leaderboard.' : 'Leaderboard unavailable. Refresh the page to try again.'}
            </Text>
          )}
          {!data.length && !error && (
            loading || poContextLoading ? (
              <VStack role="status" aria-label="Loading contributors" w="100%" maxW="800px" spacing={3}>
                {[1, 2, 3].map(rank => <Skeleton key={rank} w="100%" h="100px" borderRadius="lg" />)}
              </VStack>
            ) : (
              <Text color={onBackground}>No contributors to show yet.</Text>
            )
          )}
          <TopThreePodium
            users={topThree}
            onUserClick={handleUserClick}
            hasMoreUsers={remaining.length > 0}
          />
          {remaining.length > 0 && (
            <VStack w="100%" maxW="800px" spacing={2}>
              {remaining.map((user, idx) => (
                <LeaderboardCard key={user.id} user={user} rank={idx + 4} onClick={handleUserClick} />
              ))}
            </VStack>
          )}
        </VStack>

        {/* User Detail Modal */}
        <LeaderboardUserModal
          isOpen={isOpen}
          onClose={handleModalClose}
          user={selectedUser}
          rank={selectedRank}
          roleNames={roleNames}
        />
      </Box>
    </>
  );
};

export default Leaderboard;
