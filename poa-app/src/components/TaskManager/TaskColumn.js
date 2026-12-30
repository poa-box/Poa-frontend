import { creationProject } from '@/components/TaskManager/taskCreationPolicy';
import React, { useState, useEffect, useRef, useMemo, forwardRef, useImperativeHandle } from 'react';
import { AddIcon } from '@chakra-ui/icons';
import { Box, Heading, IconButton, Flex, Text } from '@chakra-ui/react';
import { useDrop } from 'react-dnd';
import TaskCard from './TaskCard';
import { useTaskBoard } from '../../context/TaskBoardContext';
import { AddTaskModal } from '@/components/TaskManager/deferredTaskDialogs';
import { useAuth } from '@/context/authState';
import {usePOContext} from '@/context/POContext';
import { useToast } from '@chakra-ui/react';
import { useRouter } from 'next/router';
import { useProjectContext } from '@/context/ProjectContext';
import { useUserContext } from '@/context/UserContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useTaskDrafts } from '@/hooks/useTaskDrafts';
import { COLUMN_COLORS } from '@/util/taskUtils';
import { PERMISSION_MESSAGES } from '@/util/permissions';
import { nowMs } from '@/util/deadlineUtils';
import { useTaskFilters } from './views/useTaskFilters';
import { FilteredEmptyState } from './views/TaskFilterBar';


const emptyStateMessages = {
  open: 'No open tasks',
  inProgress: 'No tasks in progress',
  inReview: 'No tasks awaiting review',
  completed: 'No completed tasks',
};

const TaskColumn = forwardRef(({ title, tasks, columnId, projectName, isMobile = false, takeoverTasks = [] }, ref) => {
  const router = useRouter();
  const userDAO = useOrgName();
  const { moveTask, addTask, addTaskBatch } = useTaskBoard();
  const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState('quick');
  const [isSubmittingDrafts, setIsSubmittingDrafts] = useState(false);
  const { draftsForProject, addDraft, replaceDraft, removeDraft, clearProjectDrafts } = useTaskDrafts();
  const { accountAddress: account, isAuthHydrated, isAuthenticated } = useAuth();
  const signedIn = isAuthHydrated === true && isAuthenticated === true;
  const { taskManagerContractAddress } = usePOContext();
  const { projectsData, getTaskActions } = useProjectContext();
  const toast = useToast();
  const { graphUsername } = useUserContext();
  // Shared filter predicate (search + quick-filter chips). Applied per-card at
  // render so the original task index stays correct for edit-by-index.
  const { predicate, isFiltering, clearAll } = useTaskFilters();

  // Get user's current hat IDs for permission checking

  // Find the current project's role permissions
  const currentProject = useMemo(() => {
    return creationProject(projectsData, router.query.projectId, projectName);
  }, [projectsData, projectName, router.query.projectId]);

  const currentProjectId = currentProject?.id;
  const projectDrafts = useMemo(
    () => (currentProjectId ? draftsForProject(currentProjectId) : []),
    [currentProjectId, draftsForProject]
  );

  const creationState = getTaskActions(null, currentProject).create.state;
  const canCreateTask = !!currentProject && creationState === 'allowed';

  const policyRef = useRef({ getTaskActions, currentProject });
  policyRef.current = { getTaskActions, currentProject };
  const dropAllowed = item => {
    const { currentProject: project, getTaskActions: decide } = policyRef.current;
    const transition = { open: 'inProgress', inProgress: 'inReview', inReview: 'completed' };
    if (transition[item.columnId] !== columnId) return false;
    const savedTask = project?.columns?.flatMap(column => column.tasks).find(task => task.id === item.id);
    const action = { inProgress: 'claim', inReview: 'submit', completed: 'complete' }[columnId];
    return decide(savedTask, project, nowMs())[action]?.state === 'allowed';
  };

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    handleOpenAddTaskModal: () => {
      if (title === 'Open') {
        if (canCreateTask) {
          setIsAddTaskModalOpen(true);
        } else {
          toast({
            title: 'Permission Required',
            description: PERMISSION_MESSAGES.REQUIRE_CREATE,
            status: 'warning',
            duration: 4000,
            isClosable: true,
            position: 'top',
          });
        }
      }
    }
  }), [title, canCreateTask, toast]);

  // Auto-open the AddTaskModal in draft mode when navigated here with
  // ?openDrafts=1 (set by NavBar's "Open <project> drafts" button). Only the
  // matching project's Open column responds; the flag is then stripped from
  // the URL so refreshes don't re-trigger.
  useEffect(() => {
    if (title !== 'Open') return;
    if (router.query.openDrafts !== '1') return;
    if (!currentProjectId || !canCreateTask) return;
    const queryProjectId = router.query.projectId
      ? decodeURIComponent(router.query.projectId)
      : null;
    if (queryProjectId && queryProjectId !== currentProjectId) return;

    setModalMode('draft');
    setIsAddTaskModalOpen(true);

    const { openDrafts: _drop, ...rest } = router.query;
    router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true });
  }, [router, title, currentProjectId, canCreateTask]);


  const handleCloseAddTaskModal = () => {
    setIsAddTaskModalOpen(false);
  };

  const handleAddTask = (updatedTask) => {
    if (title === 'Open') {
      // Close modal immediately for optimistic UX
      handleCloseAddTaskModal();

      // addTask from TaskBoardContext handles:
      // - Payout calculation
      // - Optimistic UI update
      // - Blockchain transaction via TaskService
      // - Notifications and error handling
      // Fire and forget - don't await, let it run in background
      addTask(updatedTask, 'open').catch(error => {
        console.error("Error adding task:", error);
      });
    }
  };

  const handleSaveDraft = (taskData, editingDraftId) => {
    if (!currentProjectId) return;
    if (editingDraftId) {
      replaceDraft(editingDraftId, taskData);
    } else {
      addDraft(taskData, currentProjectId);
    }
  };

  const handleSubmitDrafts = async () => {
    if (!currentProjectId || projectDrafts.length === 0) return;
    setIsSubmittingDrafts(true);
    try {
      const result = await addTaskBatch(projectDrafts, currentProjectId, columnId);
      if (result?.success) {
        clearProjectDrafts(currentProjectId);
        setIsAddTaskModalOpen(false);
        setModalMode('quick');
      }
    } finally {
      setIsSubmittingDrafts(false);
    }
  };



  // Enhanced drop behavior with debugging for tracing issues
  const [{ isOver, canDrop }, drop] = useDrop(() => ({
    accept: 'task',
    canDrop: dropAllowed,
    drop: async(item) => {
      if (!dropAllowed(item)) {
        toast({ title: 'Action unavailable', description: 'Wait for task details and your permissions, then try again.',
          status: 'warning', duration: 4000, isClosable: true });
        return;
      }

      // Only allow valid forward transitions:
      // open → inProgress (claim), inProgress → inReview (submit), inReview → completed (complete)
      const validTransitions = {
        'open': 'inProgress',
        'inProgress': 'inReview',
        'inReview': 'completed',
      };

      if (validTransitions[item.columnId] !== columnId) {
        toast({
          title: 'Action Not Allowed',
          description: item.columnId === 'completed'
            ? 'You cannot move tasks from the Completed column.'
            : 'Tasks can only move forward: Open → In Progress → In Review → Completed.',
          status: 'info',
          duration: 3000,
          isClosable: true,
          position: 'top',
        });
        return;
      }

      if (item.columnId !== columnId) {
        const newIndex = tasks?.length || 0;

        const claimedByValue = title === 'In Progress' ? account : item.claimedBy;
        const claimerUserValue = title === 'In Progress' ? graphUsername : item.claimerUsername;

        const draggedTask = {
          ...item,
          id: item.id,
          name: item.name,
          description: item.description,
          difficulty: item.difficulty,
          estHours: item.estHours,
          claimedBy: claimedByValue,
          claimerUsername: claimerUserValue,
        };

        // Use the task's actual projectId (from subgraph), not constructed from projectName
        const safeProjectId = item.projectId ? encodeURIComponent(decodeURIComponent(item.projectId)) : '';

        // Use the resolved userDAO to maintain consistency
        // Spread the existing query so a drag doesn't drop `view` / `q` /
        // `filters` and bounce the user out of the Board they just dragged in.
        router.push({
          pathname: `/tasks/`,
          query: {
            ...router.query,
            org: userDAO,
            projectId: safeProjectId,
            task: draggedTask.id
          }
        }, undefined, { shallow: true });

        try {
          await moveTask(draggedTask, item.columnId, columnId, newIndex, item.submission, claimedByValue);
          toast({
            title: "Task moved.",
            description: "Your task was successfully moved.",
            status: "success",
            duration: 3000,
            isClosable: true,
          });
        } catch (error) {
          console.error("Error moving task:", error);
          toast({
            title: "Error moving task.",
            description: "There was an issue moving the task. Please try again.",
            status: "error",
            duration: 3000,
            isClosable: true,
          });
        }
      }
    },
    collect: (monitor) => ({
      isOver: monitor.isOver(),
      canDrop: monitor.canDrop(),
    }),
  }));

  const handleOpenAddTaskModal = () => {
    if (title === 'Open') {
      if (canCreateTask) {
        setIsAddTaskModalOpen(true);
      } else {
        toast({
          title: 'Permission Required',
          description: PERMISSION_MESSAGES.REQUIRE_CREATE,
          status: 'warning',
          duration: 4000,
          isClosable: true,
          position: 'top',
        });
      }
    }
  };

  // Filtered visibility only decides what to paint. The shared modal resolves
  // edits against the complete source columns, preserving their real indexes.
  // Takeover ghosts are expired In Progress tasks mirrored into Open, so they
  // are matched against their real 'inProgress' column, not this column's id.
  const matchTask = (task) => !isFiltering || predicate(task, columnId);
  const matchTakeover = (task) => !isFiltering || predicate(task, 'inProgress');
  const visibleTaskCount = (tasks || []).filter(matchTask).length;
  const visibleTakeoverCount = (takeoverTasks || []).filter(matchTakeover).length;
  const hasVisible = visibleTaskCount > 0 || visibleTakeoverCount > 0;

  return (
    <Box
      ref={drop}
      w="100%"
      h="100%"
      minH={0}
      borderRadius="xl"
      bg={isOver && canDrop ? 'purple.100' : 'transparent'}
      outline={isOver && canDrop ? '2px dashed var(--commons-violet)' : undefined}
      outlineOffset="-2px"
      position="relative"
      zIndex={1}
      display="flex"
      flexDirection="column"
      data-column-id={columnId}
      data-column-title={title}
    >
      <Flex align="center" px={3.5} gap={2} minH="52px" flexShrink={0} wrap="wrap">
        <Box bg={COLUMN_COLORS[columnId]} borderRadius="full" boxSize={2} />
        <Heading as="h2" fontSize="sm" fontWeight="650" fontFamily="inherit">
          {title}
        </Heading>
        <Text fontSize="sm" color="var(--commons-muted)" ml="auto">
          {visibleTaskCount + visibleTakeoverCount}
        </Text>
        {title === 'Open' && signedIn && creationState === 'unknown' && <Text role="status" fontSize="xs">Task access unconfirmed</Text>}
        {!isMobile && title === 'Open' && canCreateTask && (
          <IconButton
            data-tour="add-task-btn"
            icon={<AddIcon />}
            aria-label="Add task"
            onClick={handleOpenAddTaskModal}
            size="sm"
            color="white"
            bg="var(--commons-violet)"
            _hover={{ bg: 'purple.700' }}
            _active={{ bg: 'purple.800' }}
          />
        )}
      </Flex>
      <Box
        minH={0}
        borderRadius="md"
        px={2.5}
        pt={1}
        pb={isMobile && canCreateTask && columnId === 'open' ? '76px' : 2}
        overflowY="auto"
        flex="1"
        width="100%"
        sx={{ scrollbarWidth: 'thin' }}
      >
        {hasVisible ? (
          <>
            {(tasks || []).map((task) =>
              matchTask(task) ? (
                <TaskCard
                  key={task.id}
                  task={task}
                  columnId={columnId}
                  isMobile={isMobile}
                />
              ) : null,
            )}
            {/* Expired claims surfaced as claimable from Open (v6 takeover): render-only
                mirrors — the task also remains in In Progress for its current holder.
                columnId is the task's REAL column so the chip/modal logic stays truthful. */}
            {takeoverTasks.map((task) =>
              matchTakeover(task) ? (
                <TaskCard
                  key={`takeover-${task.id}`}
                  task={task}
                  columnId="inProgress"
                  isTakeoverGhost
                  isMobile={isMobile}
                />
              ) : null,
            )}
          </>
        ) : isFiltering ? (
          <Flex justify="center" align="center" height="100%" width="100%">
            <FilteredEmptyState compact onClear={isMobile ? clearAll : undefined} />
          </Flex>
        ) : (
          <Text px={1} color="var(--commons-muted)" fontSize="sm">
            {emptyStateMessages[columnId] || 'No tasks'}
          </Text>
        )}
      </Box>

      {title === 'Open' && (
        <AddTaskModal
          // createAndAssignTask checks CREATE **and** ASSIGN together, so offering the
          // assignee field to a CREATE-only hat would lose the whole task, not just the
          // assignment.
          projectName={currentProject?.name || currentProject?.title}
          canAssign={getTaskActions(null, currentProject).createAndAssign.state === 'allowed'}
          isOpen={isAddTaskModalOpen}
          onClose={handleCloseAddTaskModal}
          onAddTask={handleAddTask}
          mode={modalMode}
          onModeChange={setModalMode}
          drafts={projectDrafts}
          onSaveDraft={currentProjectId ? handleSaveDraft : undefined}
          onDeleteDraft={removeDraft}
          onSubmitDrafts={handleSubmitDrafts}
          isSubmittingDrafts={isSubmittingDrafts}
        />
      )}
    </Box>
  );
});

TaskColumn.displayName = 'TaskColumn';

export default TaskColumn;


