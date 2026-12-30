import { useRouter } from 'next/router';
import { creationProject } from '@/components/TaskManager/taskCreationPolicy';
import TaskDragProvider from '@/components/TaskManager/TaskDragProvider';
// Mobile Task Board: one column at a time, navigated by the fixed
// ColumnTabBar (primary) or horizontal swipe (shortcut). The board
// itself reserves space for the bar so the column never paints behind
// it; the FAB clears the bar + iOS home indicator on top of that.

import { useRef, useMemo, forwardRef, useImperativeHandle } from 'react';
import { Box, VStack, IconButton } from '@chakra-ui/react';
import { AddIcon } from '@chakra-ui/icons';
import TaskColumn from './TaskColumn';
import ColumnTabBar from './ColumnTabBar';
import { useSwipeNavigation } from '../../hooks/useSwipeNavigation';
import { columnStyle, taskInset, TAB_BAR_HEIGHT_PX } from '@/components/TaskManager/styles/taskBoardStyles';
import { useProjectContext } from '@/context/ProjectContext';
import { isClaimExpired } from '@/util/deadlineUtils';
import { useNow } from '@/hooks/useNow';
const SAFE_INSET = 'env(safe-area-inset-bottom, 0px)';
const TAB_BAR_RESERVE = `calc(${TAB_BAR_HEIGHT_PX}px + ${SAFE_INSET})`;
const FAB_BOTTOM = `calc(${TAB_BAR_RESERVE} + 16px)`;

const TaskBoardMobile = forwardRef(({
  taskColumns,
  projectName,
}, ref) => {
  const taskColumnsRef = useRef([]);

  const router = useRouter();
  const {
    activeIndex,
    setActiveIndex,
    touchHandlers,
    containerRef,
  } = useSwipeNavigation({
    itemCount: taskColumns?.length || 0,
    initialIndex: 0,
  });

  const { projectsData, getTaskActions } = useProjectContext();


  const currentProject = useMemo(() => {
    return creationProject(projectsData, router.query.projectId, projectName);
  }, [projectsData, projectName, router.query.projectId]);

  // CREATE on this project (or being one of its managers) — the same gate
  // `createTask` enforces on-chain.
  const canCreateTask = useMemo(
    () => !!currentProject && getTaskActions(null, currentProject).create.state === 'allowed',
    [currentProject, getTaskActions],
  );

  useImperativeHandle(ref, () => ({
    getActiveIndex: () => activeIndex,
    getColumnRef: (index) => taskColumnsRef.current[index],
  }), [activeIndex]);

  const currentColumn = taskColumns && taskColumns[activeIndex];
  const columnTitle = currentColumn?.title || '';
  const columnId = currentColumn?.id || '';

  // Expired claims also surface in the Open tab as claimable "reclaim" cards (v6).
  const now = useNow(30000);
  const takeoverTasks = useMemo(() => {
    if (columnId !== 'open') return [];
    const inProgress = (taskColumns || []).find((c) => c.id === 'inProgress');
    return (inProgress?.tasks || []).filter((t) => isClaimExpired(t, now));
  }, [taskColumns, columnId, now]);

  const handleAddTask = () => {
    taskColumnsRef.current[activeIndex]?.handleOpenAddTaskModal?.();
  };

  const showFab = columnTitle === 'Open' && canCreateTask;

  return (
    <Box
      w="100%"
      h={`calc(100% - ${TAB_BAR_RESERVE})`}
      position="relative"
      ref={containerRef}
      {...touchHandlers}
      style={{ touchAction: 'pan-y' }}
    >
      <VStack
        spacing={0}
        align="stretch"
        w="100%"
        h="100%"
      >
        {/* Keep the column inside the space above the tab bar. */}
        <Box
          px={taskInset}
          py={3}
          position="relative"
          flex="1"
          minH={0}
          display="flex"
          flexDirection="column"
        >
          <Box
            position="relative"
            zIndex={1}
            borderRadius="md"
            display="flex"
            flexDirection="column"
            flex="1"
            minH={0}
            sx={columnStyle}
          >
            <TaskColumn
              ref={el => taskColumnsRef.current[activeIndex] = el}
              title={columnTitle}
              tasks={currentColumn?.tasks || []}
              columnId={columnId}
              takeoverTasks={takeoverTasks}
              projectName={projectName}
              zIndex={1}
              isMobile={true}
            />
          </Box>
        </Box>
      </VStack>

      {showFab && (
        <IconButton
          icon={<AddIcon color="white" boxSize="1.25em" />}
          aria-label="Add task"
          onClick={handleAddTask}
          position="fixed"
          bottom={FAB_BOTTOM}
          right={4}
          boxSize="56px"
          borderRadius="full"
          bg="var(--commons-violet)"
          _hover={{ bg: 'purple.600' }}
          _active={{ bg: 'purple.700' }}
          boxShadow="md"
          zIndex={21}
        />
      )}

      <ColumnTabBar
        taskColumns={taskColumns}
        activeIndex={activeIndex}
        onSelect={setActiveIndex}
      />
    </Box>
  );
});

TaskBoardMobile.displayName = 'TaskBoardMobile';

const TaskBoardMobileWithDrag = forwardRef((props, ref) => (
  <TaskDragProvider><TaskBoardMobile {...props} ref={ref} /></TaskDragProvider>
));
TaskBoardMobileWithDrag.displayName = 'TaskBoardMobileWithDrag';

export default TaskBoardMobileWithDrag;
