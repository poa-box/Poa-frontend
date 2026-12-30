import React from 'react';
import {
  VStack,
  HStack,
  Box,
  Text,
} from '@chakra-ui/react';
import { utils } from 'ethers';
import { isBindingType } from '@/components/voting/create/wizardSteps';
import {
  TRANSFER_DESTINATION,
  BOUNTY_POOL_LABEL,
  TRANSFER_OPTION_NAMES,
  BOUNTY_POOL_OPTION_NAMES,
  transferOptionNames,
} from '@/lib/voting/treasuryBatches';
import { formatVotingEnds } from '@/components/voting/create/DurationField';

/** The static Yes/No ballot a transferFunds payout is voted on — the SAME pair submitted on chain. */
export const TRANSFER_OPTIONS = TRANSFER_OPTION_NAMES;

/** The same ballot when the money goes to the task-reward pool instead of a person. */
export const BOUNTY_POOL_OPTIONS = BOUNTY_POOL_OPTION_NAMES;

/**
 * Choices as voters will see them, derived from the form state. transferFunds
 * has no editable options — it is always a static Yes/No ballot, and it is the
 * exact pair `useProposalForm` submits as the option names.
 */
export function deriveBallotOptions(proposal) {
  if (proposal?.type === 'transferFunds') return transferOptionNames(proposal.transferDestination);
  return (proposal?.options || []).filter(o => o.trim() !== '');
}

const Row = ({ label, children }) => (
  <Box>
    <Text fontSize="13px" color="var(--commons-muted)" mb={1}>{label}</Text>
    {children}
  </Box>
);

// Show the exact choices that will be submitted. A payout also includes its
// source and full recipient, so a member can check the address before signing.
export default function BallotReview({
  proposal,
  whoCanVoteLabel,
  symbol,
  nativeCurrencySymbol = 'ETH',
  options,
  outcome = null,
  children,
}) {
  const isTransfer = proposal.type === 'transferFunds';
  const isBinding = isBindingType(proposal.type);
  const payoutSymbol = symbol || nativeCurrencySymbol;
  const shownOptions = options || deriveBallotOptions(proposal);
  const recipient = proposal.transferAddress;
  const endsLabel = (formatVotingEnds(proposal.time) || 'Duration not set').replace(/^Voting ends /, '');

  return (
    <VStack spacing={4} align="stretch" fontSize="sm">
      <Box>
        <Text as="h3" fontSize="xl" fontWeight={650} lineHeight={1.3}>
          {proposal.name?.trim() || 'Untitled vote'}
        </Text>
        {proposal.description?.trim() && (
          <Text whiteSpace="pre-wrap" mt={2}>{proposal.description.trim()}</Text>
        )}
      </Box>

      {isTransfer && (
        <Row label="Payout">
          <Text>
            {proposal.transferDestination === TRANSFER_DESTINATION.BOUNTY_POOL ? 'Move' : 'Send'}{' '}
            <Text as="strong">{proposal.transferAmount || '0'} {payoutSymbol}</Text>{' '}
            to{' '}
            {proposal.transferDestination === TRANSFER_DESTINATION.BOUNTY_POOL ? (
              <>the {BOUNTY_POOL_LABEL}</>
            ) : (
              <Text as="span" fontFamily="var(--commons-mono)" overflowWrap="anywhere">
                {utils.isAddress(recipient || '') ? utils.getAddress(recipient) : recipient}
              </Text>
            )}
          </Text>
          {proposal.transferSourceLabel && (
            <Text color="var(--commons-muted)" mt={1}>Paid from {proposal.transferSourceLabel}</Text>
          )}
        </Row>
      )}

      <Row label="Ballot options">
        {shownOptions.map((opt, i) => (
          <HStack key={i} spacing={3} py={2} borderBottom="1px solid var(--commons-line)">
            <Box as="span" aria-hidden boxSize={3} borderRadius="full" border="1px solid var(--commons-muted)" flexShrink={0} />
            <Text>{opt}</Text>
          </HStack>
        ))}
        {shownOptions.length === 0 && <Text color="var(--commons-muted)">No options yet</Text>}
      </Row>

      {outcome}
      <HStack spacing={5} align="start" flexWrap="wrap" rowGap={3} justify="space-between">
        <Row label="Who can vote">{whoCanVoteLabel}</Row>
        <Row label="Voting ends">{endsLabel}</Row>
      </HStack>

      <Box bg="#f6f3fc" px={4} py={3} borderRadius="md">
        <Text fontWeight={650} color="var(--commons-violet)" mb={1}>
          {isBinding ? 'Binding proposal · Blended voting' : 'Poll · Direct democracy'}
        </Text>
        {isBinding ? (
          <>
            <Text>Counting the votes can put the winning action into effect.</Text>
            {children}
          </>
        ) : (
          <Text>Each eligible member has one vote. The poll records preferences without making changes.</Text>
        )}
      </Box>
    </VStack>
  );
}
