import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { displayRawUnits } from '@/lib/graphql/protocolData';
import { Box, Container, Heading, Text, SimpleGrid, HStack, Badge, Table, Thead, Tbody, Tr, Th, Td, Link, Button, useDisclosure } from '@chakra-ui/react';
import { ExternalLinkIcon } from '@chakra-ui/icons';
import { motion } from 'framer-motion';
import { useAuth } from '@/context/authState';
const DonateModal = dynamic(() => import('@/components/protocol/ProtocolDonateModal'), { ssr: false });

const MotionBox = motion.create(Box);

const StatCard = ({ label, value, subtext, color = 'warmGray.800' }) => (
  <Box bg="white" border="1px solid" borderColor="warmGray.100" borderRadius="lg" p={4}>
    <Text fontSize="xs" color="warmGray.600" mb={1}>{label}</Text>
    <Text fontSize="xl" fontWeight="bold" color={color}>{value}</Text>
    {subtext && <Text fontSize="xs" color="warmGray.600" mt={1}>{subtext}</Text>}
  </Box>
);

const ChainSolidarityCard = ({ chain }) => {
  const solidarity = chain.solidarity;
  const grace = chain.grace;
  const events = chain.solidarityEvents || [];
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [donationOpened, setDonationOpened] = useState(false);
  const openDonation = () => { setDonationOpened(true); onOpen(); };
  const { isAuthenticated, isPasskeyUser } = useAuth();

  return (
    <Box bg="white" border="1px solid" borderColor="warmGray.100" borderRadius="xl" p={5}>
      <HStack mb={4} justify="space-between">
        <HStack>
          <Heading fontSize="md" fontWeight="700" color="warmGray.800">{chain.name}</Heading>
          <Badge
            bg={solidarity?.distributionPaused === false ? 'green.50' : 'warmGray.100'}
            color={solidarity?.distributionPaused === false ? 'green.700' : 'warmGray.600'}
            fontSize="2xs"
          >
            {solidarity?.distributionPaused === true ? 'Paused' : solidarity?.distributionPaused === false ? 'Active' : 'Unavailable'}
          </Badge>
        </HStack>
        {isAuthenticated && !isPasskeyUser && (
          <Button size="xs" colorScheme="green" variant="outline" onClick={openDonation}>
            Donate
          </Button>
        )}
      </HStack>
      {donationOpened && <DonateModal isOpen={isOpen} onClose={onClose} chain={chain} />}

      <SimpleGrid columns={{ base: 2, md: 3 }} spacing={3} mb={4}>
        <StatCard
          label="Fund Balance"
          value={solidarity?.balance != null ? `${solidarity.balance} ${chain.nativeCurrency}` : '—'}
          color="green.600"
        />
        <StatCard
          label="Total Fees Collected"
          value={solidarity?.totalFeesCollected != null ? `${solidarity.totalFeesCollected} ${chain.nativeCurrency}` : '—'}
          subtext="Cumulative from all orgs"
          color="amethyst.600"
        />
        <StatCard
          label="Total Orgs"
          value={chain.orgStats?.totalOrgs ?? '...'}
          subtext="Deployed organizations"
        />
        <StatCard
          label="Fee Rate"
          value={solidarity?.feePercentageBps != null ? `${(solidarity.feePercentageBps / 100).toFixed(1)}%` : '—'}
          subtext="Collected on gas"
        />
        <StatCard
          label="Grace Period"
          value={grace?.initialGraceDays != null ? `${grace.initialGraceDays} days` : '—'}
          subtext={grace?.maxSpendDuringGrace != null ? `Max ${grace.maxSpendDuringGrace} ${chain.nativeCurrency}` : ''}
        />
      </SimpleGrid>

      {chain.historyCoverage?.solidarity?.status === 'unavailable' && <Text fontSize="xs" color="warmGray.600">Recent activity is unavailable.</Text>}
      {events.length > 0 && (
        <Box>
          <Text fontSize="xs" fontWeight="600" color="warmGray.600" mb={2} textTransform="uppercase">
            Recent Activity
          </Text>
          <Box overflowX="auto" maxH="200px" overflowY="auto">
            <Table size="sm" variant="simple">
              <Thead>
                <Tr>
                  <Th color="warmGray.600" fontSize="2xs">Type</Th>
                  <Th color="warmGray.600" fontSize="2xs" isNumeric>Amount</Th>
                  <Th color="warmGray.600" fontSize="2xs">Date</Th>
                </Tr>
              </Thead>
              <Tbody>
                {events.slice(0, 10).map(e => (
                  <Tr key={e.id}>
                    <Td>
                      <Badge
                        fontSize="2xs"
                        bg={e.eventType === 'Donation' ? 'green.50' : e.eventType === 'FeeCollected' ? 'amethyst.50' : 'warmGray.50'}
                        color={e.eventType === 'Donation' ? 'green.700' : e.eventType === 'FeeCollected' ? 'amethyst.600' : 'warmGray.600'}
                      >
                        {e.eventType}
                      </Badge>
                    </Td>
                    <Td isNumeric fontSize="xs" fontFamily="mono">
                      {displayRawUnits(e.amount) ?? '—'}
                    </Td>
                    <Td fontSize="xs" color="warmGray.600">
                      <HStack spacing={1}>
                        <Text>{new Date(parseInt(e.eventAt) * 1000).toLocaleDateString()}</Text>
                        {e.transactionHash && (
                          <Link
                            href={`${chain.blockExplorer}/tx/${e.transactionHash}`}
                            aria-label={`View ${chain.name} fund activity ending in ${e.transactionHash.slice(-6)}`}
                            isExternal
                          >
                            <ExternalLinkIcon boxSize={3} color="warmGray.600" />
                          </Link>
                        )}
                      </HStack>
                    </Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        </Box>
      )}
    </Box>
  );
};

const SolidaritySection = ({ chains }) => (
  <Box as="section" py={{ base: 12, md: 16 }} bg="warmGray.50">
    <Container maxW="6xl">
      <MotionBox initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
        <Text fontSize="sm" fontWeight="600" color="warmGray.600" letterSpacing="0.08em" textTransform="uppercase" mb={2}>
          Solidarity Fund
        </Text>
        <Heading fontSize={{ base: 'xl', md: '2xl' }} fontWeight="700" color="warmGray.800" mb={2}>
          Shared Gas Sponsorship
        </Heading>
        <Text fontSize="sm" color="warmGray.600" mb={6}>
          The solidarity fund subsidizes gas costs for new organizations during their grace period. Funded by a small fee on all sponsored transactions.
        </Text>

        <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6}>
          {Object.values(chains).map(chain => (
            <ChainSolidarityCard key={chain.chainId} chain={chain} />
          ))}
        </SimpleGrid>
      </MotionBox>
    </Container>
  </Box>
);

export default SolidaritySection;
