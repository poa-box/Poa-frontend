import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import React from 'react';
import {
  Badge,
  Box,
  HStack,
  IconButton,
  Text,
  VStack,
} from '@chakra-ui/react';
import { CloseIcon, EditIcon } from '@chakra-ui/icons';
import { calculatePayout, formatEstTime } from '@/util/taskUtils';
import { formatDeadlineDate, formatWindow } from '@/util/deadlineUtils';
import { getTokenByAddress, hasBounty } from '@/util/tokens';
import { usePOContext } from '@/context/POContext';
import { parseTokenAmount } from '@/util/formatToken';

const DraftRow = ({ draft, onEdit, onDelete, compact = false, isActive = false }) => {
  const { taskPayoutConfig, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext() || {};
  const payout = calculatePayout(draft.difficulty, draft.estHours, taskPayoutConfig);
  let rawBounty;
  try { rawBounty = parseTokenAmount(draft.bountyAmount, getTokenByAddress(draft.bountyToken).decimals); } catch { /* Invalid drafts do not show an amount. */ }
  const showBounty = hasBounty(draft.bountyToken, rawBounty);
  const bountyToken = showBounty ? getTokenByAddress(draft.bountyToken) : null;

  const clickable = !!onEdit;

  return (
    <HStack
      p={compact ? 2 : 3}
      borderRadius="md"
      bg={isActive ? '#f5f2ff' : 'white'}
      border="1px solid"
      borderColor={isActive ? 'purple.500' : 'var(--commons-line)'}
      _hover={clickable ? { bg: '#f5f2ff', borderColor: 'purple.400' } : undefined}
      align="start"
      spacing={2}
      cursor={clickable ? 'pointer' : 'default'}
      onClick={clickable ? () => onEdit(draft) : undefined}
    >
      <VStack
        align="start" spacing={1} flex={1} minW={0}
        role={clickable ? 'button' : undefined}
        tabIndex={clickable ? 0 : undefined}
        onKeyDown={clickable ? (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          onEdit(draft);
        } : undefined}
      >
        <Text color="var(--commons-ink)" fontSize={compact ? 'xs' : 'sm'} fontWeight="medium" noOfLines={1}>
          {draft.name || 'Untitled draft'}
        </Text>
        {!compact && draft.description && (
          <Text color="var(--commons-muted)" fontSize="xs" noOfLines={2}>
            {draft.description}
          </Text>
        )}
        <HStack spacing={1.5} flexWrap="wrap">
          <Badge colorScheme="purple" variant="subtle" fontSize="2xs">
            {payout} {tokenLabel}
          </Badge>
          <Badge colorScheme="gray" variant="subtle" fontSize="2xs">
            {taskPayoutConfig?.hoursOnly
              ? formatEstTime(draft.estHours)
              : `${draft.difficulty} · ${draft.estHours}h`}
          </Badge>
          {showBounty && (
            <Badge colorScheme="green" variant="subtle" fontSize="2xs">
              {draft.bountyAmount} {bountyToken?.symbol}
            </Badge>
          )}
          {draft.requiresApplication && (
            <Badge colorScheme="orange" variant="subtle" fontSize="2xs">
              Application required
            </Badge>
          )}
          {draft.dueDate && (
            <Badge colorScheme="yellow" variant="subtle" fontSize="2xs">
              due {formatDeadlineDate(draft.dueDate)}
              {draft.absoluteDeadline ? ' · hard' : ''}
            </Badge>
          )}
          {Number(draft.completionWindow) > 0 && (
            <Badge colorScheme="cyan" variant="subtle" fontSize="2xs">
              {formatWindow(draft.completionWindow)} limit
            </Badge>
          )}
        </HStack>
      </VStack>
      <Box onClick={(e) => e.stopPropagation()}>
        <HStack spacing={0.5}>
          {onEdit && !compact && (
            <IconButton
              icon={<EditIcon boxSize={3} />}
              aria-label="Edit draft"
              size="xs"
              variant="ghost"
              color="var(--commons-link)" minH="36px" minW="36px"
              onClick={() => onEdit(draft)}
            />
          )}
          {onDelete && (
            <IconButton
              icon={<CloseIcon boxSize={2} />}
              aria-label="Remove draft"
              size="xs"
              variant="ghost"
              color="var(--commons-link)" minH="36px" minW="36px"
              onClick={() => onDelete(draft.draftId)}
            />
          )}
        </HStack>
      </Box>
    </HStack>
  );
};

export default DraftRow;
