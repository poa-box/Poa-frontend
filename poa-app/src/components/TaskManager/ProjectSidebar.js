import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
import React, { useState, useCallback, useMemo, useRef } from 'react';
import TaskDragProvider from '@/components/TaskManager/TaskDragProvider';
import {
  Box,
  VStack,
  Heading,
  Button,
  Input,
  Flex,
  Text,
  Divider,
  InputGroup,
  InputRightElement,
  Tooltip,
  IconButton,
  useToast,
  Select, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter,
} from '@chakra-ui/react';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { railWidth, projectRowStyle, workspaceHeight } from '@/components/TaskManager/styles/taskBoardStyles';
import DraggableProject from './DraggableProject';
import FolderedProjectList from './FolderedProjectList';
import PulseLoader from '@/components/shared/PulseLoader';
import TrashBin from './TrashBin';
import { usePOContext } from '@/context/POContext';
import { useUserContext } from '@/context/UserContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useAuth } from '@/context/authState';
import { AddIcon, SearchIcon, ChevronLeftIcon, EditIcon } from '@chakra-ui/icons';
import { FiLayers, FiBriefcase } from 'react-icons/fi';
import { PERMISSION_MESSAGES } from '@/util/permissions';
import { isTaskMine } from '@/util/taskIndicators';

const ProjectSidebar = ({
  projects,
  selectedProject,
  onSelectProject,
  onOpenCreateModal,
  onToggleSidebar,
  folders = [],
  foldersReady = true,
  retryFolders,
  userIsOrganizer = false,
  onEditFolders,
  onSelectAllTasks,
  allTasksSelected = false,
  onSelectMyWork,
  myWorkSelected = false,
}) => {
  // Aggregate count is cheap — sidebar already imports ProjectContext.
  // Used to surface a "N tasks" hint on the All Tasks card so it doesn't
  // feel hollow next to project entries that show their own counts.
  const aggregatedTaskCount = useMemo(() => {
    let n = 0;
    for (const p of projects || []) {
      if (!p || !Array.isArray(p.columns)) continue;
      for (const c of p.columns) n += (c.tasks?.length || 0);
    }
    return n;
  }, [projects]);

  const [searchTerm, setSearchTerm] = useState('');
  const [manageMode, setManageMode] = useState(false);
  const [deleteSelection, setDeleteSelection] = useState('');
  const [pendingDelete, setPendingDelete] = useState(null);
  const { userData, graphUsername, userDataLoading } = useUserContext();
  const { projectsData, getTaskActions, projectCreator, assertProjectCreator } = useProjectContext();
  const { accountAddress } = useAuth() || {};
  const { task: taskService, executeWithNotification, isReady, getNotReadyMessage } = useWeb3();
  const toast = useToast();

  const { taskManagerContractAddress, orgId, subgraphUrl, orgChainId } = usePOContext();
  const actionRef = useRef(); actionRef.current = { getTaskActions,
    key: JSON.stringify([taskManagerContractAddress, orgId, subgraphUrl, orgChainId, accountAddress]) };

  // "My Work" hint counts: tasks assigned to me (in progress) + In Review tasks
  // I can review. Cheap — projectsData already carries columns + tasks.
  const { myWorkActive, myWorkNeedsYou } = useMemo(() => {
    const address = accountAddress || userData?.address || '';
    let active = 0;
    let needsYou = 0;
    for (const p of projectsData || []) {
      for (const c of p.columns || []) {
        for (const t of c.tasks || []) {
          if (c.id === 'inProgress' && isTaskMine(t, address, graphUsername)) {
            active += 1;
          } else if (
            c.id === 'inReview' &&
            !isTaskMine(t, address, graphUsername) &&
            getTaskActions(t, p).complete.state === 'allowed'
          ) {
            needsYou += 1;
          }
        }
      }
    }
    return { myWorkActive: active, myWorkNeedsYou: needsYou };
  }, [projectsData, accountAddress, userData, graphUsername, getTaskActions]);

  const myWorkSubtitle = !accountAddress || userDataLoading ? null :
    myWorkActive > 0 || myWorkNeedsYou > 0
      ? [`${myWorkActive} active`, myWorkNeedsYou > 0 ? `${myWorkNeedsYou} needs you` : null]
          .filter(Boolean)
          .join(' · ')
      : 'Nothing assigned yet';

  const canManageProjects = projectCreator?.state === 'known' && projectCreator.value;
  const projectLabel = project => project.name || project.title || projects.find(item => item.id === project.id)?.name || 'Unnamed project';
  const requestDelete = projectId => {
    const project = projectsData.find(item => item.id === projectId);
    if (manageMode && project) setPendingDelete({ ...project, name: projectLabel(project), scopeKey: actionRef.current.key });
  };


  const handleCreateProject = () => {
    if (canManageProjects) {
      assertProjectCreator();
      onOpenCreateModal();
    } else {
      toast({
        title: 'Permission Required',
        description: projectCreator?.state === 'known' ? PERMISSION_MESSAGES.REQUIRE_PROJECT_CREATOR : 'Current project permissions are unavailable. Please try again.',
        status: 'warning',
        duration: 4000,
        isClosable: true,
        position: 'top',
      });
    }
  };

  // Delete project using the new service
  const onDeleteProject = useCallback(async (projectId) => {
    const project = projectsData.find(project => project.id === projectId);
    if (!project) return;
    const capturedKey = actionRef.current.key;
    const deletion = actionRef.current.getTaskActions(null, project).deleteProject;
    if (deletion.state !== 'allowed') {
      toast({
        title: 'Permission Required',
        // deleteProject is _requireCreator() — a creator hat or the executor. Being a
        // project MANAGER does not help here, so don't use the create/claim copy.
        description: deletion.state === 'unknown' ? 'Current project permissions are unavailable. Please try again.' : PERMISSION_MESSAGES.REQUIRE_PROJECT_CREATOR,
        status: 'warning',
        duration: 4000,
        isClosable: true,
        position: 'top',
      });
      return;
    }

    if (!taskService || !isReady) {
      toast({ description: getNotReadyMessage(), status: 'info', duration: 4000, isClosable: true });
      return;
    }

    await executeWithNotification(
      () => {
        const assertCurrent = () => { if (actionRef.current.key !== capturedKey || actionRef.current.getTaskActions(null, project).deleteProject.state !== 'allowed') throw new Error('Project permissions changed. Please try again.'); };
        assertCurrent();
        return taskService.deleteProject(taskManagerContractAddress, projectId, { assertCurrent });
      },
      {
        pendingMessage: 'Deleting project...',
        successMessage: 'Project deleted successfully!',
        refreshEvent: 'project:deleted',
      }
    );
  }, [projectsData, taskService, isReady, getNotReadyMessage, executeWithNotification, taskManagerContractAddress, toast]);

  // Filter projects based on search term. Memoized so the array reference
  // stays stable between unrelated re-renders — without this, the child
  // FolderedProjectList sees a new `filteredProjects` prop on every parent
  // render and re-runs its visible-set memo unnecessarily.
  const filteredProjects = useMemo(() => {
    if (!searchTerm) return projects;
    const lower = searchTerm.toLowerCase();
    return projects.filter((project) => (project.name || project.title || 'Unnamed project').toLowerCase().includes(lower));
  }, [projects, searchTerm]);

  return (
    <Box as="aside" aria-label="Tasks" w={railWidth} h={workspaceHeight} bg="#f6f7fc"
      display="flex" flexDirection="column" overflowY="auto" overflowX="hidden"
      borderRight="1px solid var(--commons-line)" pt={3}>
      <Box px={3}>
        {onSelectMyWork && (
          <Flex as="button" type="button" {...projectRowStyle(myWorkSelected)} align="center"
            gap={3} aria-pressed={myWorkSelected} onClick={onSelectMyWork}>
            <FiBriefcase size={16} aria-hidden />
            <Box as="span">
              My Work
              {myWorkSubtitle && <Text as="span" display="block" fontSize="xs" color="var(--commons-muted)">{myWorkSubtitle}</Text>}
            </Box>
          </Flex>
        )}
        {onSelectAllTasks && (
          <Flex as="button" type="button" {...projectRowStyle(allTasksSelected)} align="center"
            gap={3} aria-pressed={allTasksSelected} onClick={onSelectAllTasks}>
            <FiLayers size={16} aria-hidden />
            All Tasks
            <Text as="span" ml="auto" color="var(--commons-muted)">{aggregatedTaskCount}</Text>
          </Flex>
        )}
      </Box>
      <Flex direction="column" pt={4} px={3} pb={1}>
        <Flex align="center" justify="space-between" mb={2} pl={3}>
          <Heading as="h2" fontSize="md" fontFamily="var(--commons-heading)" letterSpacing="-0.02em">
            Projects
          </Heading>
          <Flex align="center" gap={1} flexShrink={0}>
            {userIsOrganizer && onEditFolders && (
              <Tooltip
                label={folders.length > 0 ? 'Edit folders' : 'Create folders to organize projects'}
                placement="bottom"
                hasArrow
              >
                <IconButton
                  aria-label="Edit folders"
                  icon={<EditIcon />}
                  size="sm"
                  variant="ghost"
                  colorScheme="purple"
                  onClick={onEditFolders}
                />
              </Tooltip>
            )}

            {/* Collapse sidebar button */}
            <IconButton
              aria-label="Collapse sidebar"
              icon={<ChevronLeftIcon />}
              size="sm"
              variant="ghost"
              colorScheme="blue"
              onClick={onToggleSidebar}
              title="Collapse sidebar"
            />
          </Flex>
        </Flex>

        <InputGroup size="sm">
          <Input
            aria-label="Search projects"
            placeholder="Search projects"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            bg="white"
            borderColor="gray.300"
            borderRadius="md"
            _placeholder={{ color: 'var(--commons-muted)' }}
            focusBorderColor="var(--commons-link)"
          />
          <InputRightElement pointerEvents="none">
            <SearchIcon color="var(--commons-muted)" />
          </InputRightElement>
        </InputGroup>
      </Flex>

      {/* Projects list.
          - Until `foldersReady`, hold the layout with a small loader so we
            don't render the flat-list fallback and then snap into the
            folded view once the IPFS doc arrives.
          - No folders configured → flat list (matches pre-v4 sidebar).
          - Folders present → grouped via FolderedProjectList (existing
            DraggableProject component reused unchanged). */}
      <Box flexGrow={1} minH="100px" overflowY="auto" px={3} py={2}>
        {retryFolders && (
          <Box role="status" color="var(--commons-muted)" fontSize="sm" mb={2}>
            Couldn’t update folders.{' '}
            <Button size="sm" variant="link" color="var(--commons-link)" onClick={retryFolders}>Retry</Button>
          </Box>
        )}
        {!foldersReady ? (
          <VStack spacing={1} width="100%" align="center" pt={6}>
            <PulseLoader size="sm" color="purple.400" />
          </VStack>
        ) : filteredProjects.length === 0 ? (
          <VStack spacing={1} width="100%" align="center">
            <Text color="var(--commons-muted)" fontSize="sm" pt={4}>
              {searchTerm ? 'No projects match your search' : 'No projects available'}
            </Text>
          </VStack>
        ) : folders.length > 0 ? (
          <FolderedProjectList
            folders={folders}
            projects={projects}
            filteredProjects={filteredProjects}
            selectedProject={selectedProject}
            onSelectProject={onSelectProject}
            onDeleteProject={requestDelete}
            searchTerm={searchTerm}
          />
        ) : (
          <VStack spacing={1} width="100%" align="center">
            {filteredProjects.map((project) => {
              const isSelected = selectedProject && project.id === selectedProject.id;
              return (
                <DraggableProject
                  key={project.id}
                  project={project}
                  isSelected={isSelected}
                  onSelectProject={onSelectProject}
                  onDeleteProject={requestDelete}
                />
              );
            })}
          </VStack>
        )}
      </Box>

      <Divider borderColor="var(--commons-line)" mt={2} />

      {canManageProjects && <Box p={3}>
        <Button size="sm" variant="outline" width="100%" aria-pressed={manageMode}
          color="var(--commons-violet)" borderColor="purple.200"
          _hover={{ bg: 'purple.50' }}
          _focusVisible={{ outline: '2px solid', outlineColor: 'amethyst.700', outlineOffset: '2px' }}
          onClick={() => { setManageMode(value => !value); setDeleteSelection(''); }}>
          {manageMode ? 'Done managing' : 'Manage projects'}
        </Button>
        {manageMode && <VStack align="stretch" mt={3} spacing={2}>
          <Text fontSize="xs" color="var(--commons-ink)">Delete a project</Text>
          <Select size="sm" aria-label="Project to delete" value={deleteSelection} placeholder="Choose a project"
            color="var(--commons-ink)" bg="white" borderColor="gray.300"
            _hover={{ borderColor: 'gray.500' }}
            _focusVisible={{ borderColor: 'amethyst.700', boxShadow: '0 0 0 1px var(--chakra-colors-amethyst-200)' }}
            sx={{ option: { color: 'warmGray.900', background: 'white' } }}
            onChange={event => setDeleteSelection(event.target.value)}>
            {projectsData.filter(project => getTaskActions(null, project).deleteProject.state === 'allowed').map(project =>
              <option key={project.id} value={project.id}>{projectLabel(project)}</option>)}
          </Select>
          <Button size="sm" colorScheme="red" isDisabled={!deleteSelection}
            onClick={() => requestDelete(deleteSelection)}>Delete selected project</Button>
          <TrashBin />
        </VStack>}
      </Box>}
      <Modal isOpen={!!pendingDelete} onClose={() => setPendingDelete(null)} isCentered scrollBehavior="inside">
        <ModalOverlay bg="blackAlpha.600" />
        <ModalContent {...taskDialogProps}>
          <ModalHeader>Delete “{pendingDelete?.name}”?</ModalHeader>
          <ModalBody fontSize="sm" color="var(--commons-muted)">Deleting this project cannot be undone.</ModalBody>
          <ModalFooter gap={3}>
            <Button {...taskSecondaryProps} onClick={() => setPendingDelete(null)}>Cancel</Button>
            <Button colorScheme="red" bg="red.700" _hover={{ bg: 'red.800' }} onClick={() => {
              const pending = pendingDelete;
              setPendingDelete(null);
              if (pending?.scopeKey !== actionRef.current.key) return;
              return onDeleteProject(pending.id);
            }}>Delete project</Button>
          </ModalFooter>
        </ModalContent>
      </Modal>

      {/* Create project section */}
      {onOpenCreateModal && <Flex direction="column" p={3} pt={canManageProjects ? 0 : 3}>
        <Button
          data-tour="create-project-btn"
          onClick={handleCreateProject}
          width="100%"
          size="sm"
          minH="38px"
          color="white"
          bg="var(--commons-violet)"
          _hover={{ bg: 'purple.700' }}
          _active={{ bg: 'purple.800' }}
          leftIcon={<AddIcon />}
        >
          Create Project
        </Button>
      </Flex>}
    </Box>
  );
};

export default function ProjectSidebarWithDrag(props) {
  return <TaskDragProvider><ProjectSidebar {...props} /></TaskDragProvider>;
}
