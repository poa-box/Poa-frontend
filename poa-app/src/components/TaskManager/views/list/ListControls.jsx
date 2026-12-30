import { Select, Stack } from '@chakra-ui/react';

export const SORT_OPTIONS = [
  { id: 'created_desc', label: 'Newest first' },
  { id: 'created_asc', label: 'Oldest first' },
  { id: 'difficulty_desc', label: 'Hardest first' },
  { id: 'payout_desc', label: 'Highest payout' },
  { id: 'hours_desc', label: 'Most hours' },
  { id: 'due_asc', label: 'Due soonest' },
  { id: 'status', label: 'Status order' },
];

export const GROUP_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'status', label: 'Status' },
  { id: 'difficulty', label: 'Difficulty' },
  { id: 'assignee', label: 'Assignee' },
  { id: 'project', label: 'Project' },
];

const selectStyle = {
  size: 'sm',
  bg: 'white',
  color: 'var(--commons-ink)',
  borderColor: 'gray.300',
  borderRadius: 'md',
  focusBorderColor: 'var(--commons-link)',
  _hover: { borderColor: 'gray.500' },
  minW: 0,
};

const ListControls = ({ sortId, onSortChange, groupId, onGroupChange }) => (
  <Stack
    direction={{ base: 'column', sm: 'row' }}
    spacing={2}
    align="center"
    flex={{ base: '1', lg: 'initial' }}
    w={{ base: '100%', lg: 'auto' }}
    minW={0}
  >
    <Select
      {...selectStyle}
      value={sortId}
      onChange={(e) => onSortChange(e.target.value)}
      w={{ base: '100%', lg: '200px' }}
      aria-label="Sort tasks"
    >
      {SORT_OPTIONS.map((o) => (
        <option key={o.id} value={o.id}>
          {`Sort: ${o.label}`}
        </option>
      ))}
    </Select>

    <Select
      {...selectStyle}
      value={groupId}
      onChange={(e) => onGroupChange(e.target.value)}
      w={{ base: '100%', lg: '180px' }}
      aria-label="Group tasks"
    >
      {GROUP_OPTIONS.map((o) => (
        <option key={o.id} value={o.id}>
          {`Group: ${o.label}`}
        </option>
      ))}
    </Select>
  </Stack>
);

export default ListControls;
