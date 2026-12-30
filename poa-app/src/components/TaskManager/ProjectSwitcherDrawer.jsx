// The mobile project picker shares the desktop project list styling.

import { useMemo, useState } from 'react';
import { projectRowStyle } from '@/components/TaskManager/styles/taskBoardStyles';
import {
  Box,
  Drawer,
  DrawerOverlay,
  DrawerContent,
  DrawerCloseButton,
  DrawerHeader,
  DrawerBody,
  DrawerFooter,
  Button,
  Flex,
  Input,
  InputGroup,
  InputLeftElement,
  Text,
  Icon,
} from '@chakra-ui/react';
import { AddIcon, SearchIcon } from '@chakra-ui/icons';
import { FiLayers, FiBriefcase } from 'react-icons/fi';

const countProjectTasks = (project) => {
  if (!project?.columns) return 0;
  return project.columns.reduce((sum, col) => sum + (col.tasks?.length || 0), 0);
};

const SEARCH_THRESHOLD = 8;

const ProjectSwitcherDrawer = ({
  isOpen,
  onClose,
  projects,
  selectedProjectId,
  allTasksMode,
  myWorkMode,
  onSelectProject,
  onSelectAllTasks,
  onSelectMyWork,
  onCreateProject,
}) => {
  const [query, setQuery] = useState('');

  const filteredProjects = useMemo(() => {
    if (!query.trim()) return projects;
    const lower = query.toLowerCase();
    return projects.filter((p) =>
      (p.name || p.title || '').toLowerCase().includes(lower),
    );
  }, [projects, query]);

  const showSearch = projects.length > SEARCH_THRESHOLD;

  const handleSelectProject = (projectId) => {
    onSelectProject(projectId);
    onClose();
  };

  const handleSelectAllTasks = () => {
    onSelectAllTasks();
    onClose();
  };

  const handleSelectMyWork = () => {
    onSelectMyWork();
    onClose();
  };

  const handleCreateProject = () => {
    onCreateProject();
    onClose();
  };

  return (
    <Drawer isOpen={isOpen} onClose={onClose} placement="bottom" autoFocus={false}>
      <DrawerOverlay bg="blackAlpha.700" />
      <DrawerContent
        className="poa-commons" bg="white"
        borderTopRadius="2xl"
        maxH="85vh"
        color="var(--commons-ink)"
      >
        {/* Drag-handle affordance */}
        <Flex justify="center" pt={2} pb={1}>
          <Box w="36px" h="4px" borderRadius="full" bg="gray.300" />
        </Flex>

        <DrawerHeader fontSize="xl" fontFamily="var(--commons-heading)" px={6} pt={2}>
          Switch project
        </DrawerHeader>
        <DrawerCloseButton top={3} right={3} />

        <DrawerBody px={4} pt={0} pb={2}>
          {showSearch && (
            <InputGroup size="sm" mb={3}>
              <InputLeftElement>
                <SearchIcon color="var(--commons-muted)" boxSize={3} />
              </InputLeftElement>
              <Input
                aria-label="Search projects" placeholder="Search projects"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                mb={3}
                borderColor="gray.300"
                _placeholder={{ color: 'var(--commons-muted)' }}
                focusBorderColor="var(--commons-link)"
                borderRadius="md"
              />
            </InputGroup>
          )}

          {onSelectMyWork && (
            <Flex as="button" type="button" onClick={handleSelectMyWork} aria-pressed={myWorkMode}
              {...projectRowStyle(myWorkMode)} align="center" gap={2}>
              <Icon as={FiBriefcase} aria-hidden />
              My Work
            </Flex>
          )}
          <Flex as="button" type="button" onClick={handleSelectAllTasks} aria-pressed={allTasksMode}
            {...projectRowStyle(allTasksMode)} align="center" gap={2}>
            <Icon as={FiLayers} aria-hidden />
            All Tasks
          </Flex>

          {projects.length > 0 && <Text fontWeight="600" mt={4} mb={1} px={3}>Projects</Text>}
          {filteredProjects.length === 0 && projects.length > 0 && (
            <Text fontSize="sm" color="var(--commons-muted)" textAlign="center" py={4} overflowWrap="anywhere">
              No projects match &ldquo;{query}&rdquo;.
            </Text>
          )}

          {filteredProjects.map((project) => {
            const isSelected = !allTasksMode && !myWorkMode && project.id === selectedProjectId;
            return (
              <Flex key={project.id} as="button" type="button" {...projectRowStyle(isSelected)}
                aria-pressed={isSelected} onClick={() => handleSelectProject(project.id)}
                align="center" justify="space-between" gap={2}>
                <Text as="span" overflowWrap="anywhere">{project.name || project.title || 'Unnamed project'}</Text>
                <Text as="span" color="var(--commons-muted)">{countProjectTasks(project)}</Text>
              </Flex>
            );
          })}
        </DrawerBody>

        {onCreateProject && <DrawerFooter
          borderTop="1px solid var(--commons-line)"
          px={4}
          py={3}
        >
          <Button
            leftIcon={<AddIcon boxSize={3} />}
            colorScheme="purple"
            size="sm"
            w="100%"
            onClick={handleCreateProject}
          >
            Create new project
          </Button>
        </DrawerFooter>}
      </DrawerContent>
    </Drawer>
  );
};

export default ProjectSwitcherDrawer;
