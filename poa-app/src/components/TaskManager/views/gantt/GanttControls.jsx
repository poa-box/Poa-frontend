import { HStack, Button, Tooltip } from '@chakra-ui/react';

const ZOOMS = [
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: 'all', label: 'All' },
];

const GanttControls = ({ zoom, onZoomChange, onJumpToday }) => (
  <HStack spacing={2}>
    <HStack
      spacing={0}
      bg="gray.100"
      border="1px solid var(--commons-line)"
      borderRadius="md"
      p="2px"
      role="tablist"
      aria-label="Time zoom"
    >
      {ZOOMS.map((z) => {
        const active = zoom === z.id;
        return (
          <Button
            key={z.id}
            role="tab"
            aria-selected={active}
            size="xs"
            variant="ghost"
            onClick={() => onZoomChange(z.id)}
            bg={active ? 'white' : 'transparent'}
            color={active ? 'var(--commons-violet)' : 'var(--commons-muted)'}
            _hover={{
              bg: 'white', color: 'var(--commons-violet)',
            }}
            borderRadius="md"
            fontWeight={active ? '600' : '500'}
            fontSize="xs"
            px={2.5}
            h="32px"
            minW="auto"
          >
            {z.label}
          </Button>
        );
      })}
    </HStack>

    <Tooltip label="Jump to today" placement="bottom" hasArrow openDelay={400}>
      <Button
        size="xs"
        variant="ghost"
        onClick={onJumpToday}
        color="var(--commons-ink)"
        bg="gray.100"
        border="1px solid var(--commons-line)"
        borderRadius="md"
        _hover={{ bg: 'gray.200' }}
        fontSize="xs"
        px={3}
        h="36px"
      >
        Today
      </Button>
    </Tooltip>
  </HStack>
);

export default GanttControls;
