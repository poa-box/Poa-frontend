import { Suspense } from 'react';
import {
  Box,
  VStack,
} from '@chakra-ui/react';
import TaskViewHeader from '@/components/TaskManager/TaskViewHeader';
import { useProjectContext } from '@/context/ProjectContext';
import ViewSwitcher from '../ViewSwitcher';
import { ListView, GanttView, TaskViewLoading } from '@/components/TaskManager/views/lazyTaskViews';
import { useViewMode } from './useViewMode';
import { useAllProjectsFlatTasks } from './useFlatTasks';
import { TaskFilterProvider } from './useTaskFilters';
import TaskFilterBar from './TaskFilterBar';

// "All Tasks" view — a cross-project surface that aggregates every task
// from every project into a single List or Gantt. Mounts in place of
// TaskBoardProvider when the URL is `?projectId=__all__`, so it never
// depends on a single-project context. Board view is suppressed (the
// kanban shape doesn't compose across projects); clicking a row or bar
// transitions the user into that task's home project via the task's own
// projectId in the URL (the existing TaskRow / TaskBar openTask logic).
const AllTasksView = ({ isDesktop = true, sidebarVisible, toggleSidebar, newTaskAction }) => {
  const isMobile = !isDesktop;
  const tasks = useAllProjectsFlatTasks();
  const { projectsData } = useProjectContext();
  const { viewMode } = useViewMode({ allowGantt: !isMobile, allowBoard: false });

  const projectCount = Array.isArray(projectsData) ? projectsData.length : 0;
  const subtitle = `${tasks.length} task${tasks.length === 1 ? '' : 's'} across ${projectCount} project${projectCount === 1 ? '' : 's'}`;

  const renderView = () => {
    if (viewMode === 'gantt' && !isMobile) {
      return <GanttView projectName="All Tasks" tasks={tasks} />;
    }
    return <ListView projectName="All Tasks" tasks={tasks} />;
  };

  return (
    <TaskFilterProvider>
      <VStack w="100%" align="stretch" h="100%" minH={0} spacing={0}>
        {isDesktop && (
          <TaskViewHeader title="All Tasks" subtitle={subtitle} sidebarVisible={sidebarVisible} toggleSidebar={toggleSidebar}>
            <ViewSwitcher isMobile={false} allowBoard={false} />
            {newTaskAction}
          </TaskViewHeader>
        )}

        {/* Mobile All Tasks label + view switcher both live in the
            MainLayout-mounted MobileTopBar (variant="allTasks"). */}

        {/* Shared search + quick-filter bar — feeds List and Gantt here. */}
        <TaskFilterBar tasks={tasks} />

        <Box
          flex="1"
          minH={0}
          width="100%"
          overflow="hidden"
          mb={0}
        >
          <Suspense fallback={<TaskViewLoading />}>
            {renderView()}
          </Suspense>
        </Box>
      </VStack>
    </TaskFilterProvider>
  );
};

export default AllTasksView;
