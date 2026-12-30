import { useId, useMemo, useState } from 'react';
import {
  Box, Button, Flex, IconButton, Input, InputGroup, InputLeftElement, InputRightElement, Text,
} from '@chakra-ui/react';
import { SearchIcon, SmallCloseIcon } from '@chakra-ui/icons';
import { FiSliders } from 'react-icons/fi';
import { FILTER_CHIPS, useTaskFilters } from '@/components/TaskManager/views/useTaskFilters';
import { taskInset } from '@/components/TaskManager/styles/taskBoardStyles';

const TaskFilterBar = ({ tasks = [] }) => {
  const {
    q, setQ, activeFilters, toggleFilter, predicate, clearAll, isFiltering, canReviewAnywhere,
  } = useTaskFilters();
  const [expanded, setExpanded] = useState(false);
  const filterId = useId();
  const chips = FILTER_CHIPS.filter((chip) => !chip.reviewGated || canReviewAnywhere);
  const { matched, total } = useMemo(() => {
    const list = Array.isArray(tasks) ? tasks : [];
    if (!isFiltering) return { matched: list.length, total: list.length };
    let count = 0;
    for (const task of list) if (predicate(task, task.columnId)) count += 1;
    return { matched: count, total: list.length };
  }, [tasks, predicate, isFiltering]);

  const renderFilter = (chip) => {
    const selected = activeFilters.has(chip.id);
    return (
      <Button key={chip.id} size="sm" variant="ghost" fontSize={{ base: 'xs', md: 'sm' }}
        color={selected ? 'var(--commons-violet)' : 'var(--commons-muted)'}
        bg={selected ? '#eee9fc' : 'transparent'} px={{ base: 1.5, md: 3 }} minH="36px"
        _hover={{ bg: selected ? '#e6defa' : 'gray.100' }}
        aria-pressed={selected} onClick={() => toggleFilter(chip.id)}>
        {chip.label}
      </Button>
    );
  };

  return (
    <Box px={taskInset} w="full" flexShrink={0}>
      <Flex align="center" gap={2} py={{ base: 2, md: 3 }} wrap="wrap"
        borderBottom="1px solid var(--commons-line)">
        <InputGroup flex="1" minW="115px" size="sm">
          <InputLeftElement pointerEvents="none" h="full">
            <SearchIcon color="var(--commons-muted)" boxSize={3.5} />
          </InputLeftElement>
          <Input value={q} onChange={(e) => setQ(e.target.value)}
            placeholder="Search tasks" aria-label="Search tasks"
            h="40px" bg="white" color="var(--commons-ink)" fontSize={{ base: '0.8125rem', md: 'sm' }}
            border="1px solid transparent" borderRadius="md"
            _placeholder={{ color: 'var(--commons-muted)' }}
            _hover={{ borderColor: 'gray.300' }}
            focusBorderColor="var(--commons-link)" />
          {q && (
            <InputRightElement h="full">
              <IconButton aria-label="Clear search" icon={<SmallCloseIcon />} size="sm" variant="ghost"
                color="var(--commons-muted)" onClick={() => setQ('')} />
            </InputRightElement>
          )}
        </InputGroup>
        {chips.filter((chip) => chip.id === 'open').map(renderFilter)}
        <Button variant="ghost" size="sm" minH="36px" px={1} color="var(--commons-link)"
          aria-expanded={expanded} aria-controls={filterId} rightIcon={<FiSliders />}
          fontSize={{ base: 'xs', md: 'sm' }} onClick={() => setExpanded(!expanded)}>
          Filters
        </Button>

        {/* Leave active filters and their counts in view even when the chooser is closed. */}
        <Flex id={filterId} w="full" align="center" gap={2} wrap="wrap"
          display={expanded || isFiltering ? 'flex' : 'none'}>
          {chips.filter((chip) => chip.id !== 'open' && (expanded || activeFilters.has(chip.id))).map(renderFilter)}
          {isFiltering && (
            <>
              <Text role="status" ml="auto" fontSize="xs" color="var(--commons-muted)">
                {matched} of {total} tasks
              </Text>
              <Button size="sm" variant="ghost" color="var(--commons-link)" onClick={clearAll}
                leftIcon={<SmallCloseIcon />}>
                Clear
              </Button>
            </>
          )}
        </Flex>
      </Flex>
    </Box>
  );
};

export const FilteredEmptyState = ({ onClear, compact = false }) => (
  <Flex direction="column" align="center" justify="center" textAlign="center" gap={3} py={compact ? 3 : 8} px={3}>
    <Text fontSize={compact ? 'sm' : 'md'} color="var(--commons-muted)">
      No tasks match your filters
    </Text>
    {onClear && (
      <Button size="sm" color="var(--commons-link)" variant="outline" onClick={onClear}>
        Clear filters
      </Button>
    )}
  </Flex>
);

export default TaskFilterBar;
