import React, { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { Flex, Box, Heading, useMediaQuery, Text, Button, VStack, HStack, IconButton, useDisclosure, Badge } from '@chakra-ui/react';
import { AddIcon } from '@chakra-ui/icons';
import ProjectSidebar from '@/components/TaskManager/DeferredProjectSidebar';
import TaskBoard from './TaskBoard';
import MobileTopBar from './MobileTopBar';
import TaskProjectPicker from '@/components/TaskManager/TaskProjectPicker';
import { creationOptions } from '@/components/TaskManager/taskCreationPolicy';
import useTaskCreationHandoff from '@/components/TaskManager/useTaskCreationHandoff';
import { ProjectSwitcherDrawer, ExampleTaskModal } from '@/components/TaskManager/deferredTaskDialogs';
import { useFolderDoc } from '../folders/useFolderDoc';
import { TaskBoardProvider } from '../../context/TaskBoardContext';
import AllTasksView from './views/AllTasksView';
import MyWorkView from './views/MyWorkView';
import { ALL_TASKS_ID, MY_WORK_ID, getProjectNavigationQuery } from './taskViewIds';
import { useDataBaseContext} from '../../context/dataBaseContext';
import { useIPFScontext } from '../../context/ipfsContext';
import { useUserContext } from '../../context/UserContext';
import { useAuth } from '@/context/authState';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { useOrgTheme } from '@/hooks/useOrgTheme';
import { useTaskManagerV4State } from '@/hooks/useTaskManagerV4State';
import { usePOContext } from '@/context/POContext';
import { useProjectContext } from '@/context/ProjectContext';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { useOrgName } from '@/hooks/useOrgName';
import { useRouter } from 'next/router';
import { buildProjectMetadata, serializeProjectMetadata } from '@poa-box/core/metadata/task';
import { assertTaskHostScope, taskHostScopeKey } from '@/lib/tasks/hostScope';
import { SimpleGrid, Avatar } from '@chakra-ui/react';
import { TimeIcon } from '@chakra-ui/icons';
import { useTour } from '@/features/tour/TourContext';
import { glassLayerStyle as boardGlassStyle } from './styles/taskBoardStyles';

const CreateProjectModal = dynamic(() => import('@/components/TaskManager/CreateProjectModal'), { ssr: false });
const FolderTreeEditor = dynamic(() => import('@/components/folders/FolderTreeEditor'), { ssr: false });

// Re-export the URL sentinels (defined in the dependency-free ./taskViewIds leaf)
// so existing consumers keep importing them from MainLayout.
export { ALL_TASKS_ID, MY_WORK_ID } from './taskViewIds';

// --- Example task board shown during tour when no real projects exist ---

const DIFF_COLORS = { easy: '#68D391', medium: '#F6E05E', hard: '#F6AD55' };
const DIFF_DOTS = { easy: 1, medium: 2, hard: 3 };

const EXAMPLE_COLUMNS = [
  { id: 'open', title: 'Open', tasks: [
    { title: 'Design the org logo', desc: 'Create a logo that represents the organization', difficulty: 'easy', payout: '10', hours: 2 },
    { title: 'Write a welcome post', desc: 'Draft a welcome message for new members joining', difficulty: 'medium', payout: '25', hours: 3 },
  ]},
  { id: 'inProgress', title: 'In Progress', tasks: [
    { title: 'Set up social accounts', desc: 'Create Twitter and Discord for the org', difficulty: 'medium', payout: '15', hours: 2, assignee: 'alice' },
  ]},
  { id: 'inReview', title: 'In Review', tasks: [
    { title: 'Draft governance rules', desc: 'Write the initial proposal and voting rules', difficulty: 'hard', payout: '40', hours: 5, assignee: 'bob' },
  ]},
  { id: 'completed', title: 'Completed', tasks: [
    { title: 'Deploy the organization', desc: 'Set up the on-chain org contracts', difficulty: 'hard', payout: '50', hours: 1, assignee: 'you' },
  ]},
];

function ExampleTaskCard({ title, desc, difficulty, payout, hours, assignee, tokenLabel }) {
  const color = DIFF_COLORS[difficulty] || '#CBD5E0';
  const dots = DIFF_DOTS[difficulty] || 1;

  return (
    <Box
      data-tour="example-task-card"
      bg="ghostwhite"
      borderRadius="md"
      boxShadow="sm"
      p="8px"
      mb="16px"
      borderLeft={`3px solid ${color}`}
      cursor="default"
      _hover={{ boxShadow: 'md' }}
      transition="box-shadow 0.2s ease"
      position="relative"
    >
      <Badge
        position="absolute"
        top="6px"
        right="6px"
        colorScheme="purple"
        variant="subtle"
        fontSize="0.6rem"
        px={1.5}
        py={0}
        borderRadius="sm"
      >
        Example
      </Badge>
      <Text fontWeight="700" fontSize="0.85rem" color="#2D3748" mb={1.5} pr={12} noOfLines={2} lineHeight="tight" letterSpacing="tight">
        {title}
      </Text>
      <Text fontSize="0.75rem" color="#4A5568" mb={2} noOfLines={2} lineHeight="1.4">
        {desc}
      </Text>
      <Flex direction="column" gap={1.5}>
        <Flex justify="space-between" align="center">
          <HStack spacing={1}>
            {Array.from({ length: dots }).map((_, i) => (
              <Box key={i} w="6px" h="6px" borderRadius="full" bg={color} />
            ))}
            <Text fontSize="xs" color="gray.500" ml={1} fontWeight="medium">{difficulty}</Text>
          </HStack>
          <HStack spacing={1}>
            <TimeIcon boxSize={3} color="gray.400" />
            <Text fontSize="xs" color="gray.500" fontWeight="medium">{hours} hr{hours !== 1 ? 's' : ''}</Text>
          </HStack>
        </Flex>
        <Flex justify="space-between" align="center">
          <HStack spacing={1}>
            <Box bg="purple.50" px={2} py={0.5} borderRadius="full" display="flex" alignItems="center" gap="4px">
              <Text fontWeight="bold" color="purple.700" fontSize="xs">{payout} {tokenLabel}</Text>
            </Box>
          </HStack>
          {assignee && (
            <Avatar size="xs" name={assignee} bg="purple.500" color="white" />
          )}
        </Flex>
      </Flex>
    </Box>
  );
}

function ExampleTaskBoard({ tokenLabel }) {
  return (
    <Box width="100%" height="100%" pt={3} pb={0} mt={0} overflow="hidden">
      <SimpleGrid
        data-tour="task-board"
        columns={{ base: 1, md: 2, lg: 4 }}
        spacing={2}
        width="100%"
        height="100%"
        mb={0}
      >
        {EXAMPLE_COLUMNS.map(col => (
          <Box
            key={col.id}
            height={{ base: 'auto', md: '78vh' }}
            minH="400px"
            borderRadius="xl"
            position="relative"
            sx={boardGlassStyle}
            display="flex"
            flexDirection="column"
            alignItems="center"
            p={2}
            overflow="hidden"
          >
            <Box w="100%" h="100%">
              <Heading size="md" mb={3} mt={0} ml={3} color="white">
                {col.title}
              </Heading>
              <Box h="calc(100% - 3rem)" borderRadius="md" p={2} overflowY="auto"
                sx={{ '&::-webkit-scrollbar': { width: '4px' }, '&::-webkit-scrollbar-thumb': { background: 'rgba(255,255,255,0.2)', borderRadius: '24px' } }}
              >
                {col.tasks.length > 0 ? (
                  col.tasks.map((t, i) => <ExampleTaskCard key={i} {...t} tokenLabel={tokenLabel} />)
                ) : (
                  <Flex w="100%" minH="200px" direction="column" align="center" justify="center" p={4} textAlign="center"
                    bg="rgba(255,255,255,0.05)" borderRadius="8px" border="1px dashed rgba(255,255,255,0.2)"
                  >
                    <Text fontSize="sm" color="white" fontWeight="medium">{col.title}</Text>
                    <Text fontSize="xs" color="whiteAlpha.700">No tasks yet</Text>
                  </Flex>
                )}
              </Box>
            </Box>
          </Box>
        ))}
      </SimpleGrid>
    </Box>
  );
}

const MainLayout = () => {
  const {
    projects,
    selectedProject,
    setSelectedProject,
    handleUpdateColumns,
  } = useDataBaseContext();
  const { projectsData, projectsLoading, projectsError, assertProjectCreator, getTaskActions } = useProjectContext();

  const { accountAddress: account, isAuthHydrated, isAuthenticated } = useAuth();
  const { task: taskService, executeWithNotification, isReady, getNotReadyMessage } = useWeb3();
  const { orgId, orgChainId, subgraphUrl, taskManagerContractAddress, roleHatIds, roleNames, creatorHatIds, useTokenSymbol, participationTokenSymbol } = usePOContext();
  const creationScope = { orgId, chainId: orgChainId, endpoint: subgraphUrl, contract: taskManagerContractAddress,
    account, hydrated: isAuthHydrated };
  const creationScopeRef = useRef(creationScope);
  creationScopeRef.current = creationScope;
  // The tour's example board is a new member's first impression — it should teach
  // them this org's word for its shares, not the protocol's ticker.
  const tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol: participationTokenSymbol });
  const { userData } = useUserContext() || {};
  const { addToIpfs } = useIPFScontext();
  const router = useRouter();
  const userDAO = useOrgName();
  const { onBackground, onBackgroundMuted } = useOrgTheme();

  // v4 folder state — sourced via subgraph (POContext) once #177 deploys,
  // backed by a lens read against the TaskManager today. The hook handles
  // both transparently.
  const { foldersRoot, organizerHatIds, loading: v4Loading } = useTaskManagerV4State();
  const { doc: folderDoc, loading: docLoading, loadedRoot } = useFolderDoc(foldersRoot);
  const folders = folderDoc?.folders || [];

  // True once we've resolved BOTH the on-chain folders root and the
  // matching IPFS doc. Without this, a hard refresh briefly renders the
  // flat-list fallback (folders=[] during the lens+IPFS gap), then
  // snaps into FolderedProjectList once folders populate. The sidebar
  // uses this to show a transient loader instead of the wrong branch.
  const foldersReady =
    !v4Loading && !docLoading && (foldersRoot ? loadedRoot === foldersRoot : true);

  // Organizer-hat gate. Wearers of any hat in organizerHatIds (or the
  // executor) can call setFolders; we only show the inline edit affordance
  // to them. The contract is the actual security boundary.
  const userIsOrganizer = useMemo(() => {
    const userHatIds = userData?.hatIds || [];
    if (!userHatIds.length || !organizerHatIds.length) return false;
    const userSet = new Set(userHatIds.map((h) => String(h)));
    return organizerHatIds.some((id) => userSet.has(String(id)));
  }, [userData, organizerHatIds]);

  const folderEditor = useDisclosure();

  // TaskWorkspace mounts this layout only after its client-side project reads.
  // Chakra already reads the actual viewport synchronously here. Preserve that
  // initial result so mobile never paints a desktop sidebar/header first.
  const [isMobileQuery] = useMediaQuery('(max-width: 47.99em)', { ssr: false, fallback: false });
  const [isMobile, setIsMobile] = useState(isMobileQuery);

  // Keep the existing short debounce for subsequent viewport changes.
  useEffect(() => {
    if (isMobile === isMobileQuery) return;
    const timeoutId = setTimeout(() => setIsMobile(isMobileQuery), 50);
    return () => clearTimeout(timeoutId);
  }, [isMobileQuery, isMobile]);

  const projectDrawer = useDisclosure();
  const { isOpen: isProjectModalOpen, onOpen: onProjectModalOpen, onClose: onProjectModalClose } = useDisclosure();
  const [projectModalLoaded, setProjectModalLoaded] = useState(false);
  const [folderEditorLoaded, setFolderEditorLoaded] = useState(false);
  // Defer editor code until first use, then retain its existing close/reopen
  // lifecycle and any in-progress form or transaction state.
  useEffect(() => {
    if (isProjectModalOpen) setProjectModalLoaded(true);
    if (folderEditor.isOpen) setFolderEditorLoaded(true);
  }, [isProjectModalOpen, folderEditor.isOpen]);
  const [showHelp, setShowHelp] = useState(true);
  const { pendingAction, isActive: isTourActive, currentStepDef, nextStep: tourNextStep } = useTour();
  const currentStepId = currentStepDef?.id;
  const [tourDefaultProjectName, setTourDefaultProjectName] = useState('');
  const [tourDefaultProjectDesc, setTourDefaultProjectDesc] = useState('');

  // Pre-fill defaults when modal opens during tour's create-project step
  useEffect(() => {
    if (isProjectModalOpen && isTourActive && pendingAction === 'create-project') {
      setTourDefaultProjectName('My First Project');
      setTourDefaultProjectDesc('A place to organize tasks for your team.');
    }
  }, [isProjectModalOpen, isTourActive, pendingAction]);

  // State to track sidebar visibility
  const [sidebarVisible, setSidebarVisible] = useState(true);

  const handleSelectProject = (projectId) => {
     // Decode first to handle any prior encoding, then encode properly
     const safeProjectId = encodeURIComponent(decodeURIComponent(projectId));
     // Preserve the active view= so switching projects from a list/gantt
     // view doesn't flash the user back through Board. Cross-project surfaces
     // are the exception: All Tasks may have temporarily forced Board to List,
     // so restore the saved project preference instead of carrying that List.
     const projectQuery = getProjectNavigationQuery(router.query);
     const viewParam = projectQuery.view ? `&view=${encodeURIComponent(projectQuery.view)}` : '';

    router.push(`/tasks?projectId=${safeProjectId}&org=${encodeURIComponent(userDAO)}${viewParam}`);
    const selected = projects.find((project) => project.id === projectId);
    setSelectedProject(selected);
  };

  // Pushes the URL into "All Tasks" mode. The render branch below reads
  // router.query.projectId — not local state — so the URL is the single
  // source of truth and back/forward navigation works out of the box.
  // Gantt is the natural cross-project view; if the user is on Board (which
  // doesn't compose across projects), drop them to List on entry.
  const handleSelectAllTasks = () => {
    const currentView = router.query.view;
    const view = currentView === 'gantt' ? 'gantt' : 'list';
    router.push(`/tasks?projectId=${ALL_TASKS_ID}&org=${encodeURIComponent(userDAO)}&view=${view}`);
  };

  // "My Work" — personal cross-project view. Deep-linkable and back/forward
  // safe for the same reason as All Tasks: the URL is the source of truth.
  const handleSelectMyWork = () => {
    router.push(`/tasks?projectId=${MY_WORK_ID}&org=${encodeURIComponent(userDAO)}`);
  };

  const routeProjectId = router.query.projectId;
  const allTasksMode = routeProjectId === ALL_TASKS_ID;
  const myWorkMode = routeProjectId === MY_WORK_ID;
  // The route updates before the board selection. During that gap, the old
  // board must not host creation for the project named in the new URL.
  const activeProject = routeProjectId === undefined || routeProjectId === selectedProject?.id
    ? selectedProject : null;
  const taskCreationScopeKey = isAuthHydrated === true && isAuthenticated === true && account &&
    orgId && orgChainId && subgraphUrl && taskManagerContractAddress && userDAO
    ? taskHostScopeKey(creationScope) : null;
  const creationProjects = !projectsLoading && !projectsError ? projectsData : null;
  const creationHandoff = useTaskCreationHandoff({
    router, orgName: userDAO, scopeKey: taskCreationScopeKey, projects: creationProjects,
    getTaskActions, selectedProjectId: activeProject?.id,
  });
  const creationChoices = (allTasksMode || myWorkMode) && taskCreationScopeKey && creationProjects
    ? creationOptions(creationProjects, getTaskActions) : null;
  const newTaskAction = creationChoices?.eligible.length ? (
    <TaskProjectPicker
      key={JSON.stringify([taskCreationScopeKey, routeProjectId])}
      {...creationChoices}
      onSelectProject={creationHandoff.openInProject}
    />
  ) : null;

  // Create project using the new service
  const handleCreateProject = useCallback(async (projectData) => {
    if (!taskService || !isReady) throw new Error(getNotReadyMessage());

    assertProjectCreator();

    // Handle both simple string (for backwards compat) and full object
    const isSimpleCreate = typeof projectData === 'string';
    const projectName = isSimpleCreate ? projectData : projectData.name;

    // New projects inherit current authority permissions. Never refill the retired
    // role arrays from a legacy list; explicit old inputs are rejected by TaskService.
    const createProjectData = {
      name: projectName,
      metadataHash: '',
      cap: isSimpleCreate ? 0 : (projectData.cap || 0),
      managers: isSimpleCreate ? [] : (projectData.managers || []),
      createHats: isSimpleCreate ? [] : (projectData.createHats || []),
      claimHats: isSimpleCreate ? [] : (projectData.claimHats || []),
      reviewHats: isSimpleCreate ? [] : (projectData.reviewHats || []),
      assignHats: isSimpleCreate ? [] : (projectData.assignHats || []),
      bountyTokens: isSimpleCreate ? [] : (projectData.bountyTokens || []),
      bountyCaps: isSimpleCreate ? [] : (projectData.bountyCaps || []),
    };
    const captured = { ...creationScopeRef.current };
    const assertCurrent = () => { assertTaskHostScope(creationScopeRef.current, captured); assertProjectCreator(); };
    assertCurrent();
    taskService.prepareCreateProject(taskManagerContractAddress, createProjectData);
    if (!isSimpleCreate && projectData.description) {
      if (!addToIpfs) throw new Error('Project details are still loading. Please try again.');
      try {
        const result = await addToIpfs(serializeProjectMetadata(buildProjectMetadata(projectData.description)));
        assertCurrent();
        createProjectData.metadataHash = result.path;
      } catch {
        throw new Error('Project details could not be saved. Please try again.');
      }
    }

    return executeWithNotification(
      () => taskService.createProject(taskManagerContractAddress, createProjectData, { assertCurrent }),
      {
        pendingMessage: 'Creating project...',
        successMessage: 'Project created successfully!',
        refreshEvent: 'project:created',
      }
    );
  }, [taskService, isReady, getNotReadyMessage, executeWithNotification, taskManagerContractAddress, addToIpfs, assertProjectCreator]);

  // Toggle sidebar visibility
  const toggleSidebar = () => {
    setSidebarVisible(!sidebarVisible);
  };

  return (
    <>
      <Flex
        height={{ base: 'calc(100vh - 60px)', md: 'calc(100vh - 80px)' }}
        direction={{ base: "column", md: "row" }}
        position="relative"
        overflow="hidden"
        mb={0}
      >
        {/* Only show the sidebar on desktop and when visible */}
        {!isMobile && sidebarVisible && (
          <Box position="relative">
            <ProjectSidebar
              projects={projects}
              selectedProject={allTasksMode || myWorkMode ? null : selectedProject}
              onSelectProject={handleSelectProject}
              onOpenCreateModal={onProjectModalOpen}
              onToggleSidebar={toggleSidebar}
              folders={folders}
              foldersReady={foldersReady}
              userIsOrganizer={userIsOrganizer}
              onEditFolders={folderEditor.onOpen}
              onSelectAllTasks={handleSelectAllTasks}
              allTasksSelected={allTasksMode}
              onSelectMyWork={handleSelectMyWork}
              myWorkSelected={myWorkMode}
            />
          </Box>
        )}
        
        {/* Main content area. On mobile we keep overflow=hidden at this level
            so the fixed ColumnTabBar in TaskBoardMobile doesn't get overscrolled
            past — each inner view (board column / list view) manages its own
            scrollable region. */}
        <Box
          flex="1"
          position="relative"
          overflow="hidden"
          height={isMobile ? "100%" : "auto"}
          width="100%"
          zIndex={2}
          transition="transform 0.3s ease, box-shadow 0.3s ease, background 0.3s ease, border-color 0.3s ease"
          display="flex"
          flexDirection="column"
        >
          {/* Compact sticky mobile top bar — project name + view switcher. */}
          {/* Match the task data immediately; the editable project copy syncs
              in an effect and would otherwise insert this header a frame late. */}
          {isMobile && projectsData?.length > 0 && (
            <MobileTopBar
              variant={myWorkMode ? 'myWork' : allTasksMode ? 'allTasks' : 'project'}
              projectName={activeProject?.name}
              onOpen={projectDrawer.onOpen}
              allowBoard={!allTasksMode && !myWorkMode}
              newTaskAction={newTaskAction}
            />
          )}

          {myWorkMode ? (
            <Box flex="1" minH={0} width="100%" overflow={isMobile ? 'hidden' : 'auto'}>
              <MyWorkView
                isDesktop={!isMobile}
                newTaskAction={newTaskAction}
                sidebarVisible={sidebarVisible}
                toggleSidebar={toggleSidebar}
              />
            </Box>
          ) : allTasksMode ? (
            <Box flex="1" minH={0} width="100%" overflow={isMobile ? 'hidden' : 'auto'}>
              <AllTasksView
                isDesktop={!isMobile}
                newTaskAction={newTaskAction}
                sidebarVisible={sidebarVisible}
                toggleSidebar={toggleSidebar}
              />
            </Box>
          ) : activeProject ? (
            <Box flex="1" minH={0} width="100%" overflow={isMobile ? "hidden" : "auto"}>
              <TaskBoardProvider
                key={activeProject.id}
                projectId={activeProject.id}
                initialColumns={activeProject.columns}
                onUpdateColumns={handleUpdateColumns}
                account={account}
              >
                <TaskBoard
                  projectName={activeProject.name}
                  hideTitleBar={isMobile}
                  sidebarVisible={sidebarVisible}
                  toggleSidebar={toggleSidebar}
                  isDesktop={!isMobile}
                  creationHandoff={creationHandoff}
                />
              </TaskBoardProvider>
            </Box>
          ) : projects.length > 0 ? (
            <Box flex="1" width="100%">
              <Flex
                flexDirection="column"
                justifyContent="center"
                alignItems="center"
                height="100%"
                px={4}
                py={8}
                textAlign="center"
              >
                <Heading size="md" mb={2} color={onBackground}>Select a Project</Heading>
                <Text fontSize="md" mb={4} color={onBackgroundMuted}>Choose a project from the dropdown above to view tasks</Text>
              </Flex>
            </Box>
          ) : isTourActive && pendingAction !== 'create-project' && pendingAction !== 'create-task' ? (
            /* Tour is active with no projects — show example board */
            <Box flex="1" width="100%">
              <ExampleTaskBoard tokenLabel={tokenLabel} />
              <ExampleTaskModal
                tokenLabel={tokenLabel}
                isOpen={isTourActive && pendingAction === null && currentStepId === 'task-detail'}
                onClose={tourNextStep}
              />
            </Box>
          ) : (
            <Box flex="1" width="100%">
              <Flex
                flexDirection="column"
                justifyContent="center"
                alignItems="center"
                height="100%"
                px={4}
                py={8}
                textAlign="center"
              >
                <Heading size="md" mb={2} color={onBackground}>Create Your First Project</Heading>
                <Text fontSize="md" mb={4} color={onBackgroundMuted}>Get started by creating a project</Text>
                <Button
                  data-tour="create-project-mobile-btn"
                  colorScheme="purple"
                  onClick={onProjectModalOpen}
                  leftIcon={<AddIcon />}
                >
                  Create Project
                </Button>
              </Flex>
            </Box>
          )}
        </Box>
      </Flex>

      {/* Create Project Modal */}
      {(isProjectModalOpen || projectModalLoaded) && <CreateProjectModal
        isOpen={isProjectModalOpen}
        onClose={() => {
          setTourDefaultProjectName('');
          setTourDefaultProjectDesc('');
          onProjectModalClose();
        }}
        onCreateProject={handleCreateProject}
        roleHatIds={roleHatIds || []}
        roleNames={roleNames || {}}
        creatorHatIds={creatorHatIds || []}
        defaultName={tourDefaultProjectName}
        defaultDescription={tourDefaultProjectDesc}
      />}

      {/* Folder editor — opened from the sidebar header when the
          connected wallet wears an organizer hat. Mounted here so the
          modal survives sidebar collapse / mobile-mode swaps. */}
      {(folderEditor.isOpen || folderEditorLoaded) && <FolderTreeEditor
        isOpen={folderEditor.isOpen}
        onClose={folderEditor.onClose}
        foldersRoot={foldersRoot}
        organizerHatIds={organizerHatIds}
      />}

      {/* Mobile project switcher — bottom-sheet drawer. Mounted at the
          layout root so it survives the all-tasks ↔ project render swap. */}
      {isMobile && (
        <ProjectSwitcherDrawer
          isOpen={projectDrawer.isOpen}
          onClose={projectDrawer.onClose}
          projects={projects}
          selectedProjectId={selectedProject?.id}
          allTasksMode={allTasksMode}
          myWorkMode={myWorkMode}
          onSelectProject={handleSelectProject}
          onSelectAllTasks={handleSelectAllTasks}
          onSelectMyWork={handleSelectMyWork}
          onCreateProject={onProjectModalOpen}
        />
      )}
    </>
  );
};

export default MainLayout;
