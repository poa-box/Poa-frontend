import React from 'react';
import { Box, HStack, Text, Icon } from '@chakra-ui/react';
import {
  FiChevronRight,
  FiLock,
  FiHelpCircle,
  FiDollarSign,
  FiUserCheck,
  FiUserMinus,
  FiPlusCircle,
  FiSettings,
} from 'react-icons/fi';
import { BINDING_TYPES } from '@/components/voting/create/wizardSteps';

export const INTENT_OPTIONS = [
  {
    type: 'normal',
    icon: FiHelpCircle,
    title: 'Ask the group a question',
    description: 'One vote per eligible member. The result is advisory.',
    binding: false,
  },
  {
    type: 'transferFunds',
    icon: FiDollarSign,
    title: 'Send money from the treasury',
    description: 'Pay a recipient or fund task rewards.',
    // A payout RUNS on-chain when it passes, so it is binding: it submits to
    // Blended voting (the only contract that can execute) and is gated on the
    // binding-creator permission. See wizardSteps.BINDING_TYPES.
    binding: true,
  },
  {
    type: 'election',
    icon: FiUserCheck,
    title: 'Elect someone to a role',
    description: 'Choose candidates for members to vote on.',
    binding: true,
  },
  {
    type: 'removeRoleMembers',
    icon: FiUserMinus,
    title: 'Remove people from a role',
    description: 'Select whose role should end.',
    binding: true,
    v2Only: true,
  },
  {
    type: 'createRole',
    icon: FiPlusCircle,
    title: 'Create a new role',
    description: 'Add a role and set what it can do.',
    // ACCESS V2 only: the same intent also creates a GROUP (a bundle of permissions roles go
    // into), because on an authority org that is one screen and one proposal. The legacy copy is
    // untouched — a legacy org has no groups to make.
    v2Title: 'Create a role or group',
    v2Description: 'Add a role or group and set what it can do.',
    binding: true,
  },
  {
    type: 'setter',
    icon: FiSettings,
    title: "Change the group's rules",
    description: 'Update voting rules, permissions or settings.',
    binding: true,
  },
];

// The section and the routing must never disagree: a card marked non-binding
// that submits a batch would be gated on the wrong creator permission and sent
// to a contract that cannot execute it.
for (const option of INTENT_OPTIONS) {
  if (option.binding !== BINDING_TYPES.has(option.type)) {
    throw new Error(`IntentGallery: "${option.type}" binding flag disagrees with wizardSteps.BINDING_TYPES`);
  }
}

function IntentRow({ option, onSelect, accessV2, unavailable, disabled }) {
  const title = (accessV2 && option.v2Title) || option.title;
  const description = (accessV2 && option.v2Description) || option.description;
  const locked = disabled || unavailable;
  return (
    <HStack
      as="button"
      type="button"
      w="full"
      spacing={3}
      py={3}
      textAlign="left"
      borderTop="1px solid var(--commons-line)"
      aria-disabled={locked}
      onClick={() => { if (!locked) onSelect(option.type); }}
      cursor={locked ? 'not-allowed' : 'pointer'}
      color={locked ? 'var(--commons-muted)' : 'var(--commons-ink)'}
      _hover={locked ? undefined : { bg: '#f7f8fd', color: 'var(--commons-link)' }}
      _focusVisible={{ outline: '2px solid var(--commons-link)', outlineOffset: 1 }}
    >
      <Icon as={option.icon} boxSize={5} flexShrink={0} color={locked ? 'var(--commons-muted)' : 'var(--commons-violet)'} aria-hidden />
      <Box as="span" minW={0} flex={1}>
        <Text as="span" display="block" fontWeight={650} fontSize="15px">{title}</Text>
        <Text as="span" display="block" color="var(--commons-muted)" fontSize="13px" mt="2px">
          {unavailable ? 'Available when this organization switches to the new roles system.' : description}
        </Text>
      </Box>
      <Icon as={locked ? FiLock : FiChevronRight} color={locked ? 'var(--commons-muted)' : 'var(--commons-link)'} boxSize={locked ? 4 : 5} flexShrink={0} aria-hidden />
    </HStack>
  );
}

// The creator sets can differ. Explain the permission once per section and
// leave the choices readable to someone who only has access to the other one.
export default function IntentGallery({ onSelect, canCreatePoll = true, canCreateProposal = true, creatorStatus, accessV2 = false }) {
  const accessV2Enabled = Boolean(accessV2);
  return [false, true].map(binding => {
    const disabled = binding ? !canCreateProposal : !canCreatePoll;
    const title = binding ? 'Binding proposals' : 'Poll';
    return (
      <Box key={title} as="section" aria-label={title}>
        <Text as="h3" fontFamily="var(--commons-heading)" fontWeight={680} fontSize="lg" letterSpacing="-.025em" mb={binding ? 0 : 2}>
          {title}
        </Text>
        {binding && (
          <Text color="var(--commons-muted)" fontSize="sm" mb={2}>
            The winning action can take effect when the votes are counted.
          </Text>
        )}
        {disabled && (
          <Text color="var(--commons-muted)" fontSize="sm" mb={2}>
            {creatorStatus || <>Your roles don’t allow you to start {binding ? 'binding votes' : 'polls'}. Ask an admin for access.</>}
          </Text>
        )}
        {INTENT_OPTIONS.filter(option => option.binding === binding).map(option => (
          <IntentRow
            key={option.type}
            option={option}
            onSelect={onSelect}
            disabled={disabled}
            unavailable={Boolean(option.v2Only && !accessV2Enabled)}
            accessV2={accessV2Enabled}
          />
        ))}
      </Box>
    );
  });
}
