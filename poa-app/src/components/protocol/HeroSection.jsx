import React from 'react';
import Link from 'next/link';
import { Box, Container, Flex, Heading, SimpleGrid, Text } from '@chakra-ui/react';

const figures = [
  ['totalOrgs', 'Organizations'],
  ['totalAccounts', 'Accounts'],
  ['chainsActive', 'Networks reporting'],
  ['totalBeacons', 'Beacon types'],
  ['totalUserOps', 'Sponsored transactions'],
];

const HeroSection = ({ aggregated, isLoading }) => (
  <Box bg="#1a1030" pt={{ base: 24, md: 28 }} pb={8} color="white" textAlign="center">
    <Container maxW="6xl">
      <Heading as="h1" fontSize={{ base: '2xl', md: '4xl' }} fontWeight="600" mb={3}>
        Poa protocol activity
      </Heading>
      <Text color="whiteAlpha.900" maxW="64ch" mx="auto" lineHeight="1.6">
        Track organizations, the solidarity fund, sponsored transactions and upgrades across supported networks.
        Updates may be delayed. Unavailable sources are listed separately.
      </Text>
      <SimpleGrid as="dl" columns={{ base: 2, md: 5 }} gap={4} my={6} aria-busy={isLoading}>
        {figures.map(([key, label]) => (
          <Flex key={key} direction="column-reverse" justify="flex-end" gridColumn={{ base: key === 'totalUserOps' ? '1 / -1' : 'auto', md: 'auto' }}>
            <Text as="dt" fontSize="sm" color="whiteAlpha.900">{label}</Text>
            <Text as="dd" m={0} fontSize="2xl" fontWeight="600" sx={{ fontVariantNumeric: 'tabular-nums' }} overflowWrap="anywhere">
              {isLoading ? '…' : (aggregated[key] ?? '—')}
            </Text>
          </Flex>
        ))}
      </SimpleGrid>
      <Flex justify="center" wrap="wrap" columnGap={5} color="#C4B5FD" fontSize="sm">
        <Box as={Link} href="/docs/what-is-poa" py={3} textDecoration="underline">Introduction to Poa</Box>
        <Box as={Link} href="/docs/TheGraph" py={3} textDecoration="underline">How Poa collects this data</Box>
      </Flex>
    </Container>
  </Box>
);

export default HeroSection;
