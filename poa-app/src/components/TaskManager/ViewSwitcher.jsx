import { useEffect, useRef } from 'react';
import { HStack, Button, useToast } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { useViewMode } from './views/useViewMode';

const MODES = [
  { id: 'board', label: 'Board' },
  { id: 'list', label: 'List' },
  { id: 'gantt', label: 'Gantt' },
];

const ViewSwitcher = ({ isMobile = false, size = 'sm', allowBoard = true }) => {
  const allowGantt = !isMobile;
  const { viewMode, setViewMode } = useViewMode({ allowGantt, allowBoard });
  const router = useRouter();
  const toast = useToast();
  const tabs = useRef({});
  const fallbackToastShown = useRef(false);

  // If the URL explicitly asks for gantt but we're on mobile, fall back to
  // list and tell the user once (so a shared link doesn't silently swap).
  useEffect(() => {
    if (isMobile && router.query.view === 'gantt' && !fallbackToastShown.current) {
      fallbackToastShown.current = true;
      setViewMode('list');
      toast({
        title: 'Gantt view requires a larger screen',
        description: 'Showing the List view instead.',
        status: 'info',
        duration: 4000,
        isClosable: true,
        position: 'top',
      });
    }
  }, [isMobile, router.query.view, setViewMode, toast]);

  const visibleModes = MODES.filter((m) => {
    if (m.id === 'gantt' && !allowGantt) return false;
    if (m.id === 'board' && !allowBoard) return false;
    return true;
  });

  return (
    <HStack
      role="tablist"
      aria-label="Task view mode"
      spacing={0}
      bg="blackAlpha.100"
      borderRadius="lg"
      p="2px"
    >
      {visibleModes.map((m, index) => {
        const active = viewMode === m.id;
        return (
          <Button
            key={m.id}
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            ref={(node) => { tabs.current[m.id] = node; }}
            onKeyDown={(event) => {
              const count = visibleModes.length;
              let next;
              switch (event.key) {
                case 'ArrowLeft': next = (index + count - 1) % count; break;
                case 'ArrowRight': next = (index + 1) % count; break;
                case 'Home': next = 0; break;
                case 'End': next = count - 1; break;
                default: return;
              }
              event.preventDefault();
              const { id } = visibleModes[next];
              tabs.current[id]?.focus();
              if (next !== index) setViewMode(id);
            }}
            size={size}
            variant="ghost"
            onClick={() => setViewMode(m.id)}
            bg={active ? 'white' : 'transparent'}
            color={active ? 'var(--commons-violet)' : 'var(--commons-ink)'}
            _hover={{
              bg: active ? 'white' : 'whiteAlpha.700',
            }}
            _focusVisible={{
              boxShadow: 'inset 0 0 0 2px var(--commons-link)',
            }}
            borderRadius="md"
            fontWeight="600"
            fontSize="0.8125rem"
            px={3}
            h="32px"
            minW="auto"
            transition="background 0.15s ease, color 0.15s ease"
          >
            {m.label}
          </Button>
        );
      })}
    </HStack>
  );
};

export default ViewSwitcher;
