import { useRouter } from 'next/router';
import { useAuth } from '@/context/authState';
import { creationProject } from '@/components/TaskManager/taskCreationPolicy';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AddIcon } from '@chakra-ui/icons';
import { Button, Flex, IconButton, Tooltip } from '@chakra-ui/react';
import { useTaskBoard } from '@/context/TaskBoardContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useTaskDrafts } from '@/hooks/useTaskDrafts';
import { AddTaskModal } from '@/components/TaskManager/deferredTaskDialogs';

// Owns the "create a task" concern for the List view. Mirrors the create/draft
// wiring on the Board's Open column (see TaskColumn.js:33-210) so the List has
// full feature parity (quick + draft modes) while reusing the same AddTaskModal
// and the same TaskBoardContext.addTask path.
//
// IMPORTANT: this depends on useTaskBoard(), so it must only be mounted inside a
// TaskBoardProvider (i.e. a project-scoped list). The cross-project "All Tasks"
// list (AllTasksView) renders ListView with no provider, so it never mounts this
// — the buttons below return null when there is no surrounding context.
const TaskCreationContext = createContext(null);

export const useTaskCreationCtx = () => useContext(TaskCreationContext);

export function TaskCreationProvider({ projectName, creationHandoff, children }) {
  const router = useRouter();
  const { addTask, addTaskBatch } = useTaskBoard();
  const { projectsData, getTaskActions } = useProjectContext();
  const {
    draftsForProject,
    addDraft,
    replaceDraft,
    removeDraft,
    clearProjectDrafts,
  } = useTaskDrafts();

  const [isOpen, setIsOpen] = useState(false);
  const [handoffScope, setHandoffScope] = useState(null);
  const [mode, setMode] = useState('quick');
  const [isSubmittingDrafts, setIsSubmittingDrafts] = useState(false);


  const currentProject = useMemo(
    () => creationProject(projectsData, router.query.projectId, projectName),
    [projectsData, projectName, router.query.projectId],
  );
  // Same resolution as TaskColumn's gate: the contract's `_checkPerm` — the
  // per-hat mask (project shadows global) OR being one of this project's managers.
  const perms = useMemo(
    () => getTaskActions(null, currentProject),
    [currentProject, getTaskActions],
  );
  const currentProjectId = currentProject?.id;
  const projectDrafts = useMemo(
    () => (currentProjectId ? draftsForProject(currentProjectId) : []),
    [currentProjectId, draftsForProject],
  );

  const canCreate = !!currentProject && perms.create.state === 'allowed';
  const open = useCallback(() => {
    if (!canCreate) return;
    setMode('quick');
    setIsOpen(true);
  }, [canCreate]);

  const toolbarTrigger = useRef(null);
  const { consume, scopeKey } = creationHandoff || {};
  useEffect(() => {
    if (currentProjectId && consume?.(currentProjectId)) {
      // The workspace trigger has unmounted. Give the modal a focus return
      // point in the destination List before opening it.
      toolbarTrigger.current?.focus({ preventScroll: true });
      setHandoffScope(scopeKey);
      open();
    }
  }, [consume, scopeKey, currentProjectId, open]);

  // A board refresh can temporarily make the evidence unknown. Preserve the
  // open form in the same scope while its submission controls are disabled.
  const handoffIsCurrent = !handoffScope || (handoffScope === scopeKey && perms.create.state !== 'denied');
  useEffect(() => {
    if (!handoffIsCurrent) {
      setIsOpen(false);
      setHandoffScope(null);
    }
  }, [handoffIsCurrent]);

  const close = () => {
    setIsOpen(false);
    setHandoffScope(null);
  };

  const canUseForm = isOpen && handoffIsCurrent;

  const handleAddTask = (updatedTask) => {
    if (!canUseForm || !canCreate) return;
    // Close immediately for optimistic UX; addTask handles payout calc,
    // optimistic update, the on-chain tx and notifications. Fire-and-forget —
    // new tasks always land in the project's Open column.
    close();
    addTask(updatedTask, 'open').catch((error) => {
      console.error('Error adding task:', error);
    });
  };

  const handleSaveDraft = (taskData, editingDraftId) => {
    if (!canUseForm || !currentProjectId) return;
    if (editingDraftId) {
      replaceDraft(editingDraftId, taskData);
    } else {
      addDraft(taskData, currentProjectId);
    }
  };

  const handleSubmitDrafts = async () => {
    if (!canUseForm || !canCreate || !currentProjectId || projectDrafts.length === 0) return;
    setIsSubmittingDrafts(true);
    try {
      const result = await addTaskBatch(projectDrafts, currentProjectId, 'open');
      if (result?.success) {
        clearProjectDrafts(currentProjectId);
        close();
        setMode('quick');
      }
    } finally {
      setIsSubmittingDrafts(false);
    }
  };

  const ctxValue = useMemo(() => ({ canCreate, open, toolbarTrigger, creationState: perms.create.state }), [canCreate, open, perms.create.state]);

  return (
    <TaskCreationContext.Provider value={ctxValue}>
      {children}
      {handoffIsCurrent && (
        <AddTaskModal
          // createAndAssignTask needs CREATE and ASSIGN together (see TaskColumn).
          projectName={currentProject?.name || currentProject?.title}
          canAssign={perms.createAndAssign.state === 'allowed'}
          submissionBlockedMessage={canCreate ? undefined : perms.create.state === 'unknown'
            ? 'Checking permissions…' : 'Task creation is unavailable.'}
          isOpen={isOpen}
          onClose={close}
          onAddTask={handleAddTask}
          mode={mode}
          onModeChange={setMode}
          drafts={projectDrafts}
          onSaveDraft={currentProjectId ? handleSaveDraft : undefined}
          onDeleteDraft={canUseForm ? removeDraft : undefined}
          onSubmitDrafts={handleSubmitDrafts}
          isSubmittingDrafts={isSubmittingDrafts}
        />
      )}
    </TaskCreationContext.Provider>
  );
}

const purpleBtnSx = {
  bg: 'purple.500',
  color: 'white',
  _hover: { bg: 'purple.600' },
  _active: { bg: 'purple.700' },
};

// The scoped List shows a compact icon on mobile and a labelled button on desktop.
export function NewTaskButton({ isMobile = false }) {
  const ctx = useTaskCreationCtx();
  const { isAuthHydrated, isAuthenticated } = useAuth();
  if (!isAuthHydrated || !isAuthenticated) return null;
  if (ctx?.creationState === 'unknown') return <Flex role="status" fontSize="xs">Task access unconfirmed</Flex>;
  if (!ctx || !ctx.canCreate) return null;

  if (isMobile) {
    return (
      <Tooltip label="Add task" placement="top">
        <IconButton
          ref={ctx.toolbarTrigger}
          size="xs"
          aria-label="Add task"
          icon={<AddIcon boxSize={3} />}
          onClick={ctx.open}
          flexShrink={0}
          boxShadow="sm"
          {...purpleBtnSx}
        />
      </Tooltip>
    );
  }

  return (
    <Button
      ref={ctx.toolbarTrigger}
      size="sm"
      leftIcon={<AddIcon boxSize={3} />}
      onClick={ctx.open}
      flexShrink={0}
      boxShadow="sm"
      {...purpleBtnSx}
    >
      New Task
    </Button>
  );
}

// Prominent call-to-action shown beneath the empty-list message. Only rendered
// when the user can actually create, so it never dangles into a permission toast.
export function EmptyStateCreateButton() {
  const ctx = useTaskCreationCtx();
  if (!ctx || !ctx.canCreate) return null;

  return (
    <Flex justify="center" mt={5}>
      <Button leftIcon={<AddIcon boxSize={3} />} onClick={ctx.open} {...purpleBtnSx}>
        Create Task
      </Button>
    </Flex>
  );
}
