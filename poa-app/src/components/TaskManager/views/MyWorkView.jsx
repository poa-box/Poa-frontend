import { useMemo } from 'react';
import { taskInset } from '@/components/TaskManager/styles/taskBoardStyles';
import {
  Box,
  Button,
  Flex,
  Heading,
  Text,
  VStack,
  useBreakpointValue,
} from '@chakra-ui/react';
import TaskViewHeader from '@/components/TaskManager/TaskViewHeader';
import { FiBriefcase } from 'react-icons/fi';
import { useRouter } from 'next/router';
import { useAuth } from '@/context/authState';
import { useUserContext } from '@/context/UserContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useOrgName } from '@/hooks/useOrgName';
import { useAllProjectsFlatTasks } from './useFlatTasks';
import { ALL_TASKS_ID } from '../taskViewIds';
import TaskRow from './list/TaskRow';
import {
  isTaskMine,
  hasPendingApplication,
} from '@/util/taskIndicators';
import { effectiveDeadlineSec, dueDateSec } from '@/util/deadlineUtils';

// "My Work" — a personal, cross-project surface. Groups every task that is on
// the current user's plate into List-style sections (reusing TaskRow). Mounts in
// place of the per-project board when the URL is `?projectId=__mine__`, so it
// never depends on a single-project context — it reads ProjectContext directly.

const toNum = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

// Effective deadline for urgency sort: enforced claim deadline, else soft due
// date, else "no deadline" → sorts last.
const deadlineKey = (t) => {
  const enforced = effectiveDeadlineSec(t);
  if (enforced !== null) return enforced;
  const due = dueDateSec(t);
  return due !== null ? due : Infinity;
};

const MyWorkView = ({ isDesktop = true, sidebarVisible, toggleSidebar, newTaskAction }) => {
  const router = useRouter();
  const rowIsMobile = useBreakpointValue({ base: true, md: false }, { ssr: false });
  const org = useOrgName();
  const tasks = useAllProjectsFlatTasks();
  const { projectsData, getTaskActions, hasReviewCapability } = useProjectContext();
  const { accountAddress } = useAuth() || {};
  const {
    address: ctxAddress,
    graphUsername,
  } = useUserContext() || {};

  const address = accountAddress || ctxAddress || '';

  const projectById = useMemo(() => {
    const m = new Map();
    (projectsData || []).forEach((p) => {
      if (p) m.set(p.id, p);
    });
    return m;
  }, [projectsData]);

  const canReviewAnywhere = useMemo(
    () => (projectsData || []).some(project => hasReviewCapability(project)),
    [projectsData, hasReviewCapability],
  );

  const { sections, activeCount, needsYouCount } = useMemo(() => {
    const mine = (t) => isTaskMine(t, address, graphUsername);

    const inProgress = tasks
      .filter((t) => t.columnId === 'inProgress' && mine(t))
      .sort((a, b) => deadlineKey(a) - deadlineKey(b));

    const waitingReview = tasks.filter((t) => t.columnId === 'inReview' && mine(t));

    // Only computed (and only rendered) when the user can review somewhere.
    // Excludes tasks the user submitted themselves.
    const needsReview = canReviewAnywhere
      ? tasks.filter(
          (t) =>
            t.columnId === 'inReview' &&
            !mine(t) &&
            getTaskActions(t, projectById.get(t.projectId)).complete.state === 'allowed',
        )
      : [];

    const myApplications = tasks.filter(
      (t) => t.columnId === 'open' && hasPendingApplication(t, address, graphUsername),
    );

    const recentlyCompleted = tasks
      .filter((t) => t.columnId === 'completed' && mine(t))
      .sort((a, b) => toNum(b.completedAt || b.createdAt) - toNum(a.completedAt || a.createdAt))
      .slice(0, 5);

    const list = [
      { key: 'inProgress', title: 'In progress', tasks: inProgress },
      { key: 'waiting', title: 'Waiting on review', tasks: waitingReview },
      { key: 'needsReview', title: 'Needs your review', tasks: needsReview },
      { key: 'applications', title: 'My applications', tasks: myApplications },
      { key: 'completed', title: 'Recently completed', tasks: recentlyCompleted },
    ].filter((s) => s.tasks.length > 0);

    return { sections: list, activeCount: inProgress.length, needsYouCount: needsReview.length };
  }, [tasks, address, graphUsername, canReviewAnywhere, projectById, getTaskActions]);

  const subtitleParts = [`${activeCount} active`];
  if (needsYouCount > 0) subtitleParts.push(`${needsYouCount} needs you`);
  const subtitle = subtitleParts.join(' · ');

  const browseOpenHref = `/tasks?projectId=${ALL_TASKS_ID}&org=${encodeURIComponent(org)}&view=list&filters=open`;

  return (
    <VStack w="100%" align="stretch" h="100%" spacing={0}>
      {isDesktop && (
        <TaskViewHeader title="My Work" subtitle={subtitle} sidebarVisible={sidebarVisible} toggleSidebar={toggleSidebar}>
          {newTaskAction}
        </TaskViewHeader>
      )}

      <Box
        flex="1"
        minH={0}
        width="100%"
        overflow="auto"
        px={taskInset}
        pt={{ base: 1, md: 2 }}
        pb={3}
        sx={{
          '&::-webkit-scrollbar': { width: '6px' },
          '&::-webkit-scrollbar-thumb': {
            background: '#ccd0dc',
            borderRadius: '3px',
          },
        }}
      >
        <Box py={3} minH="200px">
          {sections.length === 0 ? (
            <Flex direction="column" align="center" justify="center" textAlign="center" gap={4} py={12} px={4}>
              <FiBriefcase size={28} color="var(--commons-muted)" />
              <Text color="var(--commons-muted)" fontWeight="600">
                No tasks or reviews yet.
              </Text>
              <Button
                colorScheme="purple"
                size="sm"
                onClick={() => router.push(browseOpenHref)}
              >
                Browse open tasks
              </Button>
            </Flex>
          ) : (
            sections.map((section) => (
              <Box key={section.key} mb={5}>
                <Heading
                  size="sm"
                  color="var(--commons-ink)"
                  mb={2}
                  pb={1}
                  borderBottom="1px solid"
                  borderColor="var(--commons-line)"
                  display="flex"
                  alignItems="baseline"
                  gap={2}
                >
                  {section.title}
                  <Text as="span" fontSize="xs" color="var(--commons-muted)" fontWeight="400">
                    {section.tasks.length}
                  </Text>
                </Heading>
                {section.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} showProject isMobile={rowIsMobile} />
                ))}
              </Box>
            ))
          )}
        </Box>
      </Box>
    </VStack>
  );
};

export default MyWorkView;
