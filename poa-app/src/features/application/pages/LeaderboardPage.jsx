import React, { useState } from 'react';
import {
  Box,
  Heading,
  VStack,
  Text,
  Skeleton,
} from '@chakra-ui/react';

import { useIdentities } from '@/context/IdentityContext';
import { usePOContext } from '@/context/POContext';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import LeaderboardCard from '@/components/leaderboard/LeaderboardCard';
import LeaderboardUserModal from '@/components/leaderboard/LeaderboardUserModal';
import TopThreePodium from '@/components/leaderboard/TopThreePodium';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';

const Leaderboard = () => {
  const orgGate = useOrgGate();

  const { leaderboardDisplayData: data = [], orgId, orgChainId, roleNames, poContextLoading, loading, error } = usePOContext();
  const [selection, setSelection] = useState(null);
  const handleUserClick = (user) => setSelection({ orgId, orgChainId, address: user.address });
  // Keep rank, totals, and profile aligned with the refreshed list.
  const selectedIndex = selection && selection.orgId === orgId && selection.orgChainId === orgChainId
    ? data.findIndex(user => user.address === selection.address)
    : -1;
  const selectedUser = data[selectedIndex];

  const identities = useIdentities(orgGate ? [] : data.map(user => user.address));
  const topThree = data.slice(0, 3);
  const remaining = data.slice(3);

  // No org to render: a dead end, not a pending state. After every hook.
  if (orgGate) return orgGate;
  return (
    <>
      <Navbar />
      <Box
        as="main"
        className="poa-commons"
        minH="calc(100vh - var(--commons-nav-height, 65px))"
        bg="white"
        color="var(--commons-ink)"
        px={{ base: 4, md: '4.6vw' }}
        pt={{ base: 6, md: 8 }}
        pb={12}
      >
        <VStack spacing={4} align="stretch" maxW="960px" mx="auto">
          <Heading as="h1" fontFamily="var(--commons-heading)" letterSpacing="-.04em" fontSize="clamp(30px, 3vw, 44px)">
            Leaderboard
          </Heading>
          {error && (
            <Text role="status" color="var(--commons-muted)">
              {data.length ? 'Could not refresh the leaderboard.' : 'Leaderboard unavailable. Refresh the page to try again.'}
            </Text>
          )}
          {!data.length && !error && (
            loading || poContextLoading ? (
              <VStack role="status" aria-label="Loading contributors" w="100%" spacing={2}>
                {[1, 2, 3].map(rank => <Skeleton key={rank} w="100%" h="82px" borderRadius="lg" />)}
              </VStack>
            ) : (
              <Text color="var(--commons-muted)">No contributors to show yet.</Text>
            )
          )}
          <TopThreePodium
            users={topThree}
            identities={identities}
            onUserClick={handleUserClick}
            hasMoreUsers={remaining.length > 0}
          />
          {remaining.length > 0 && (
            <VStack w="100%" spacing={0}>
              {remaining.map((user, idx) => (
                <LeaderboardCard
                  key={user.id} user={user} rank={idx + 4} onClick={handleUserClick}
                  batchIdentity={identities.get(user.address?.toLowerCase())}
                />
              ))}
            </VStack>
          )}
        </VStack>

        {/* User Detail Modal */}
        <LeaderboardUserModal
          isOpen={!!selectedUser}
          onClose={() => setSelection(null)}
          user={selectedUser}
          rank={selectedIndex + 1}
          identity={identities.get(selectedUser?.address?.toLowerCase())}
          roleNames={roleNames}
        />
      </Box>
    </>
  );
};

export default Leaderboard;
