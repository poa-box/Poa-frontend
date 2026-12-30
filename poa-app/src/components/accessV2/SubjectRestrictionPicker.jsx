import React from 'react';
import { Box, VStack, Text, Wrap, WrapItem, Checkbox } from '@chakra-ui/react';
import { useOrgAuthority, useAuthoritySubjects } from '@/hooks/accessV2';

// Group ids are selections in their own right. Expanding a group into roles
// here would change how future updates to that group affect eligibility.
function SubjectChoices({ label, choices, selected, onToggle }) {
  if (!choices.length) return null;
  return (
    <Box as="fieldset" minW={0}>
      <Text as="legend" fontSize="sm" fontWeight="600">{label}</Text>
      <Wrap spacing={2}>
        {choices.map(({ subjectId, name }) => (
          <WrapItem key={subjectId} minW={0}>
            <Checkbox
              isChecked={selected?.includes(subjectId)}
              onChange={() => onToggle(subjectId)}
              colorScheme="purple"
              minH="44px"
              w="full"
              size="md"
            >
              <Text as="span" fontSize="sm">{name}</Text>
            </Checkbox>
          </WrapItem>
        ))}
      </Wrap>
    </Box>
  );
}

export default function SubjectRestrictionPicker({ legacyRoles = [], selected = [], onToggle }) {
  const authority = useOrgAuthority();
  const { roles, groups } = useAuthoritySubjects();
  const options = authority.enabled ? roles
    : (legacyRoles || []).map(({ hatId, name }) => ({ subjectId: hatId, name }));
  return (
    <VStack align="stretch" spacing={3}>
      {authority.enabled && (
        <SubjectChoices label="Groups (all roles in each group)" choices={groups} selected={selected} onToggle={onToggle} />
      )}
      <SubjectChoices label="Individual roles" choices={options} selected={selected} onToggle={onToggle} />
      {authority.enabled && (
        <Text fontSize="sm" color="var(--commons-muted)">
          Only people who are members when voting opens can vote.
        </Text>
      )}
    </VStack>
  );
}
