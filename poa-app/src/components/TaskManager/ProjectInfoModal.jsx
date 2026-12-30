/**
 * ProjectInfoModal
 *
 * The project "info" view opened from the ⓘ button in ProjectHeader. A light, tabbed
 * overview of the selected project:
 *   - Overview   : activity stats, completion progress, status breakdown, description
 *   - Permissions: per-role task permissions (reuses the /team PermissionsMatrix)
 *   - Budget     : share cap + bounty token budgets + permission-gated "Edit budget"
 *
 * All data comes from `project` (the transformed selectedProject) plus the org `roles`
 * from useOrgStructure — no extra subgraph query is issued just to open this modal.
 */

import { useMemo } from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalCloseButton,
  Tabs,
  TabList,
  Tab,
  TabPanels,
  TabPanel,
  Box,
  Flex,
  HStack,
  VStack,
  Text,
  SimpleGrid,
  Icon,
  Button,
  Image,
  Link,
  Progress,
} from '@chakra-ui/react';
import { ExternalLinkIcon, EditIcon } from '@chakra-ui/icons';
import { FiCalendar } from 'react-icons/fi';

import { PermissionsMatrix } from '@/components/orgStructure/PermissionsMatrix';
import { useOrgStructure } from '@/hooks/useOrgStructure';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps } from '@/components/TaskManager/taskDialogStyles';
import { COLUMN_COLORS } from '@/util/taskUtils';
import { requireRawUint } from '@poa-box/core/amounts';
import { formatExactAmount } from '@/util/formatToken';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { getTokenByAddress } from '@/util/tokens';
import {
  buildProjectPermissionColumns,
  buildProjectPermissionsMatrix,
  deriveProjectStats,
} from '@/util/projectPermissions';

const norm = (h) => String(h ?? '').trim();

// Keep the order and colors used by the board.
const TASK_STATUSES = [
  ['open', 'Open'],
  ['inProgress', 'In progress'],
  ['inReview', 'In review'],
  ['completed', 'Completed'],
];

/** Circular fallback when a bounty token has no logo. */
function TokenDot({ symbol }) {
  return (
    <Box
      w="22px"
      h="22px"
      borderRadius="full"
      bg="var(--commons-line)"
      display="flex"
      alignItems="center"
      justifyContent="center"
    >
      <Text fontSize="xs" fontWeight="bold" color="var(--commons-muted)">
        {(symbol || '?').charAt(0)}
      </Text>
    </Box>
  );
}

const sectionLabelProps = {
  fontSize: 'sm',
  fontWeight: 'semibold',
  color: 'var(--commons-ink)',
};

const tabProps = {
  px: 1, minH: '44px', fontSize: 'sm', fontWeight: 600, flex: '1 1 auto',
  color: 'var(--commons-muted)',
  _selected: { color: 'var(--commons-violet)', borderColor: 'var(--commons-violet)' },
  _hover: { color: 'var(--commons-violet)' },
};

// Only the permissions tab needs the organization roster and its role matrix.
function ProjectPermissions({ project }) {
  const { roles = [], loading: orgLoading, error: orgStructureError } = useOrgStructure();

  const permissionsUnavailable = !!orgStructureError || project?.permissionsAvailable !== true;

  const permissionColumns = useMemo(() => buildProjectPermissionColumns(), []);
  const { permissionsMatrix, rolesWithGrants, hasAnyGrant, hasUnknown, overrideHatIds } = useMemo(
    () =>
      buildProjectPermissionsMatrix({
        roles,
        rolePermissions: project?.rolePermissions,
        globalRolePermissions: project?.globalRolePermissions,
      }),
    [roles, project?.rolePermissions, project?.globalRolePermissions],
  );

  const overrideNote = useMemo(() => {
    if (!overrideHatIds || overrideHatIds.size === 0) return '';
    return roles
      .filter((r) => overrideHatIds.has(norm(r.hatId)))
      .map((r) => r.name)
      .join(', ');
  }, [overrideHatIds, roles]);

  return (
    <VStack align="stretch" spacing={3}>
      <Text fontSize="sm" color="var(--commons-muted)">
        Roles without project permissions are hidden.
      </Text>

      {orgLoading ? (
        <PermissionsMatrix loading />
      ) : hasAnyGrant || hasUnknown || permissionsUnavailable ? (
        <>
          {(hasUnknown || permissionsUnavailable) && <Text fontSize="sm" color="orange.800">Some current permissions are unavailable.</Text>}
          <PermissionsMatrix
            roles={rolesWithGrants}
            permissionsMatrix={permissionsMatrix}
            permissionColumns={permissionColumns}
            loading={false}
          />
          {overrideNote && (
            <HStack spacing={2} align="start" color="var(--commons-muted)" fontSize="sm">
              <Box mt="3px" w={2} h={2} borderRadius="full" bg="var(--commons-violet)" flexShrink={0} />
              <Text>
                Project rules apply to {overrideNote}. Other roles use the organization’s permissions.
              </Text>
            </HStack>
          )}
        </>
      ) : (
        <Box py={3}>
          <Text color="var(--commons-muted)">
            No role permissions are currently granted for this project.
          </Text>
        </Box>
      )}
    </VStack>
  );
}

function budgetLabel(cap, decimals, tokenLabel) {
  try {
    const raw = requireRawUint(cap);
    if (tokenLabel) return raw === '0' ? 'Unlimited' : `${formatExactAmount(raw, decimals)} ${tokenLabel}`;
    if (raw === '0') return 'Disabled';
    return raw === '340282366920938463463374607431768211455' ? 'Unlimited' : formatExactAmount(raw, decimals);
  } catch { return 'Unavailable'; }
}

const ProjectInfoModal = ({
  isOpen,
  onClose,
  project,
  projectName,
  tokenLabel = DEFAULT_TOKEN_LABEL,
  canEditBudget = false,
  onEditBudget,
}) => {
  const stats = useMemo(() => deriveProjectStats(project, { tokenLabel }), [project, tokenLabel]);
  const createdLabel = useMemo(() => {
    const ts = parseInt(stats.createdAt, 10);
    if (!Number.isFinite(ts) || ts <= 0) return '';
    return new Date(ts * 1000).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }, [stats.createdAt]);

  const description = project?.description || '';
  // A zero project cap means unlimited, unlike a zero extra reward cap.
  const projectBudget = budgetLabel(project?.cap, 18, tokenLabel);
  const bountyCaps = project?.bountyCaps || [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="4xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>
        <ModalHeader>{projectName}</ModalHeader>
        <ModalCloseButton />
        <ModalBody pt={0}>
          <Tabs variant="line" isLazy lazyBehavior="keepMounted">
            <TabList borderColor="var(--commons-line)" mb={5}>
              <Tab {...tabProps}>Overview</Tab>
              <Tab {...tabProps}>Permissions</Tab>
              <Tab {...tabProps}>Budget</Tab>
            </TabList>
            <TabPanels minH={{ md: 'min(280px, 36dvh)' }}>
              <TabPanel p={0}>
                <VStack align="stretch" spacing={5}>
                  <Box>
                    <HStack justify="space-between" flexWrap="wrap" mb={2}>
                      <Text {...sectionLabelProps}>
                        {stats.totalTasks ? `${stats.completed} of ${stats.totalTasks} tasks completed` : 'No tasks yet'}
                      </Text>
                      {stats.totalTasks > 0 && (
                        <Text fontSize="sm" fontWeight={600} color="var(--commons-violet)">{stats.completionPct}%</Text>
                      )}
                    </HStack>
                    <Progress
                      aria-label="Tasks completed" value={stats.completionPct} size="sm" borderRadius="full"
                      bg="#eeeaf7" sx={{ '& > div': { background: 'var(--commons-violet)' } }}
                    />
                    <SimpleGrid columns={{ base: 2, md: 4 }} spacingX={5} spacingY={2} mt={4}>
                      {TASK_STATUSES.map(([id, label]) => (
                        <HStack key={id} spacing={2} fontSize="sm">
                          <Box boxSize={2} borderRadius="full" flexShrink={0} bg={COLUMN_COLORS[id]} />
                          <Text color="var(--commons-muted)">{label}</Text>
                          <Text fontWeight={600}>{stats[id]}</Text>
                        </HStack>
                      ))}
                    </SimpleGrid>
                  </Box>
                  <Flex gap={6} wrap="wrap" py={4} borderBlock="1px solid var(--commons-line)">
                    <Box flex="1 1 120px">
                      <Text color="var(--commons-muted)" fontSize="sm">Contributors</Text>
                      <Text fontWeight={600} fontSize="xl">{stats.contributors}</Text>
                    </Box>
                    <Box flex="1 1 120px">
                      <Text color="var(--commons-muted)" fontSize="sm">{tokenLabel} paid</Text>
                      <Text color="var(--commons-violet)" fontWeight={600} fontSize="xl">{stats.ptPaidOut}</Text>
                    </Box>
                  </Flex>
                  <Box>
                    <Text {...sectionLabelProps} mb={1}>About this project</Text>
                    <Text fontSize="sm" color="var(--commons-muted)" whiteSpace="pre-wrap" lineHeight="1.6">
                      {description || 'No description yet.'}
                    </Text>
                    {createdLabel && (
                      <HStack spacing={2} mt={3} color="var(--commons-muted)">
                        <Icon as={FiCalendar} boxSize={4} aria-hidden />
                        <Text fontSize="sm">Created {createdLabel}</Text>
                      </HStack>
                    )}
                  </Box>
                </VStack>
              </TabPanel>

              {/* ---------------- Permissions ---------------- */}
              <TabPanel p={0} sx={{
                // Fit the eight project permissions beside the role name.
                '& table': { tableLayout: 'fixed' },
                '& th': { minWidth: 0, px: 1, letterSpacing: 'normal', color: 'var(--commons-muted)' },
                '& th:first-of-type': { width: '132px', px: 3 },
                '& th p': { whiteSpace: 'normal', lineHeight: 1.35 },
                '& th svg': { display: 'none' },
                '& td': { px: 1 },
                '& td:first-of-type': { px: 3 },
              }}>
                <ProjectPermissions project={project} />
              </TabPanel>

              {/* ---------------- Budget ---------------- */}
              <TabPanel p={0}>
                <VStack align="stretch" spacing={4}>
                  <Flex justify="space-between" align="start" gap={3} wrap="wrap">
                    <Box>
                      <Text {...sectionLabelProps} mb={1}>{tokenLabel} budget cap</Text>
                      <Text fontSize="lg" fontWeight="bold" color="var(--commons-violet)">
                        {projectBudget}
                      </Text>
                      {stats.ptPaidOutNum > 0 && (
                        <Text fontSize="sm" color="var(--commons-muted)" mt={1}>
                          {stats.ptPaidOut} {tokenLabel} paid so far
                        </Text>
                      )}
                    </Box>
                    {canEditBudget && (
                      <Button {...commonsPrimaryProps} size="sm" leftIcon={<EditIcon />} onClick={onEditBudget}>
                        Edit budget
                      </Button>
                    )}
                  </Flex>

                  {bountyCaps.length > 0 && (
                    <Box pt={4} borderTop="1px solid var(--commons-line)">
                      <Text {...sectionLabelProps} mb={3}>
                        Extra reward limits
                      </Text>
                      <VStack align="stretch" spacing={3}>
                        {bountyCaps.map((bc) => {
                          const tokenInfo = getTokenByAddress(bc.token);
                          const formattedCap = budgetLabel(bc.cap, tokenInfo.decimals);
                          return (
                            <HStack key={bc.token} justify="space-between" flexWrap="wrap">
                              <HStack spacing={2}>
                                {tokenInfo.logo ? (
                                  <Image
                                    src={tokenInfo.logo}
                                    alt={tokenInfo.symbol}
                                    boxSize="22px"
                                    borderRadius="full"
                                    fallback={<TokenDot symbol={tokenInfo.symbol} />}
                                  />
                                ) : (
                                  <TokenDot symbol={tokenInfo.symbol} />
                                )}
                                <Text fontSize="sm" color="var(--commons-ink)" fontWeight="medium">
                                  {tokenInfo.symbol}
                                </Text>
                                {tokenInfo.projectUrl && (
                                  <Link aria-label={`About ${tokenInfo.symbol}`} href={tokenInfo.projectUrl} isExternal onClick={(e) => e.stopPropagation()}>
                                    <ExternalLinkIcon boxSize={4} color="var(--commons-link)" />
                                  </Link>
                                )}
                              </HStack>
                              <Text fontSize="sm" color="var(--commons-ink)" fontWeight="semibold">
                                {formattedCap}
                              </Text>
                            </HStack>
                          );
                        })}
                      </VStack>
                    </Box>
                  )}

                  {!canEditBudget && (
                    <Text fontSize="sm" color="var(--commons-muted)">
                      Editing budgets requires a role with the Budget permission.
                    </Text>
                  )}
                </VStack>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default ProjectInfoModal;
