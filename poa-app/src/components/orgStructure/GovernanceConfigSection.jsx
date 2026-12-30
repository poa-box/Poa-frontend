/**
 * GovernanceConfigSection - Displays voting system configuration
 */

import React from 'react';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import {
  Box,
  SimpleGrid,
  VStack,
  HStack,
  Text,
  Heading,
  Icon,
  Skeleton,
} from '@chakra-ui/react';
import { FiUsers, FiLayers } from 'react-icons/fi';

function supportLabel(value) {
  const pct = Number(value);
  if (value == null || !String(value).trim() || !Number.isFinite(pct) || pct < 0 || pct > 100) {
    return 'Unavailable';
  }
  return pct === 0 ? 'Simple majority' : `Over ${pct}%`;
}

// Multiple voting classes can use the same method. Show their combined weight,
// keeping quadratic contributions separate from proportional ones.
function votingWeights(classes) {
  const totals = new Map();
  for (const cls of classes || []) {
    const pct = Number(cls?.slicePct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return [];
    if (!pct) continue;
    let method = 'Other voting methods';
    if (cls.strategy === 'DIRECT') method = 'Membership';
    if (cls.strategy === 'ERC20_BAL' || cls.strategy === 'PARTICIPATION') {
      method = cls.quadratic ? 'Contributions (quadratic)' : 'Contributions';
    }
    totals.set(method, (totals.get(method) || 0) + pct);
  }
  return Array.from(totals);
}

function VotingCard({ title, description, threshold, icon, colorScheme = 'purple', classWeights }) {
  return (
    <Box
      bg="white"
      border="1px solid"
      borderColor="warmGray.100"
      borderLeft="3px solid"
      borderLeftColor="amethyst.400"
      borderRadius="xl"
      p={5}
      height="100%"
      boxShadow="0 2px 4px rgba(0, 0, 0, 0.04)"
    >
      <VStack align="stretch" spacing={4} height="100%">
        {/* Header */}
        <HStack spacing={3}>
          <Box
            p={2}
            borderRadius="lg"
            bg={`${colorScheme}.50`}
          >
            <Icon as={icon} color={`${colorScheme}.500`} boxSize={5} />
          </Box>
          <Heading size="sm" color="warmGray.900">
            {title}
          </Heading>
        </HStack>

        <Text color="warmGray.600" fontSize="sm" flex={1}>
          {description}
        </Text>

        {classWeights?.length > 0 && (
          <VStack align="stretch" spacing={1}>
            <Text fontSize="xs" color="warmGray.600">Voting weight</Text>
            {classWeights.map(([method, weight]) => (
              <HStack key={method} justify="space-between" fontSize="sm">
                <Text color="warmGray.700">{method}</Text>
                <Text fontWeight="semibold">{weight}%</Text>
              </HStack>
            ))}
          </VStack>
        )}

        <HStack justify="space-between" flexWrap="wrap" fontSize="sm">
          <Text color="warmGray.600">Required support</Text>
          <Text fontWeight="semibold">{supportLabel(threshold)}</Text>
        </HStack>
      </VStack>
    </Box>
  );
}

export function GovernanceConfigSection({
  governance = {},
  tokenInfo = null,
  votingClasses = [],
  loading = false,
}) {
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { hybridVoting, directDemocracyVoting } = governance;

  if (loading) {
    return (
      <Box
        bg="rgba(255, 255, 255, 0.8)"
        border="1px solid"
        borderColor="warmGray.200"
        borderRadius="2xl"
        p={{ base: 4, md: 6 }}
        boxShadow="0 4px 24px rgba(0, 0, 0, 0.06)"
      >
        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
          <Skeleton height="180px" borderRadius="xl" />
          <Skeleton height="180px" borderRadius="xl" />
        </SimpleGrid>
      </Box>
    );
  }

  const hasVotingSystems = hybridVoting || directDemocracyVoting;

  if (!hasVotingSystems) {
    return (
      <Box
        bg="rgba(255, 255, 255, 0.8)"
        border="1px solid"
        borderColor="warmGray.200"
        borderRadius="2xl"
        p={{ base: 4, md: 6 }}
        boxShadow="0 4px 24px rgba(0, 0, 0, 0.06)"
        textAlign="center"
      >
        <Text color="warmGray.600">No voting systems configured</Text>
      </Box>
    );
  }

  return (
    <Box
      bg="rgba(255, 255, 255, 0.8)"
      border="1px solid"
      borderColor="warmGray.200"
      borderRadius="2xl"
      p={{ base: 4, md: 6 }}
      boxShadow="0 4px 24px rgba(0, 0, 0, 0.06)"
    >
      <SimpleGrid columns={{ base: 1, md: 2 }} spacing={4}>
        {/* Hybrid Voting */}
        {hybridVoting && (
          <VotingCard
            title="Binding votes"
            description="Members decide on proposals that can change the organization."
            threshold={hybridVoting.quorum}
            icon={FiLayers}
            colorScheme="purple"
            classWeights={votingWeights(votingClasses)}
          />
        )}

        {/* Direct Democracy */}
        {directDemocracyVoting && (
          <VotingCard
            title="Polls"
            description="Each eligible member has one vote. Polls are nonbinding."
            threshold={directDemocracyVoting.quorumPercentage}
            icon={FiUsers}
            colorScheme="blue"
          />
        )}
      </SimpleGrid>

      {/* Token Info */}
      {tokenInfo && (
        <Box mt={4}>
          <Box
            bg="warmGray.50"
            border="1px solid"
            borderColor="warmGray.200"
            borderRadius="xl"
            p={4}
          >
            <HStack justify="space-between" flexWrap="wrap" gap={4}>
              <VStack align="flex-start" spacing={0}>
                <Text fontSize="xs" color="warmGray.600">
                  {tokenLabel}
                </Text>
                <Text fontWeight="semibold" color="warmGray.900">
                  {tokenInfo.name}
                </Text>
              </VStack>

              <VStack align="flex-end" spacing={0}>
                <Text fontSize="xs" color="warmGray.600">
                  Total Supply
                </Text>
                <Text fontWeight="semibold" color="warmGray.900">
                  {tokenInfo.totalSupply} {tokenLabel}
                </Text>
              </VStack>
            </HStack>
          </Box>
        </Box>
      )}
    </Box>
  );
}

export default GovernanceConfigSection;
