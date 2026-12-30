import { taskOpenProps } from '@/components/TaskManager/taskOpenProps';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import React from 'react';
import { Box, Text, HStack, Badge, Flex, Tooltip, Image } from '@chakra-ui/react';
import UserIdentity from '@/components/common/UserIdentity';
import { useDrag } from 'react-dnd';
import { useRouter } from 'next/router';
import { TimeIcon, CheckIcon, InfoIcon, WarningIcon, RepeatIcon } from '@chakra-ui/icons';
import { hasBounty as checkHasBounty, getTokenByAddress } from '../../util/tokens';
import { usePOContext } from '../../context/POContext';
import { useOrgName } from '../../hooks/useOrgName';
import { getDifficultyColor, formatEstTime, DIFFICULTY_DOTS, COLUMN_COLORS } from '@/util/taskUtils';
import {
  dueDateSec,
  effectiveDeadlineSec,
  isClaimExpired,
  isOverdueSoft,
  formatRemaining,
  formatDeadlineDate,
  formatWindow,
  toSec,
  deadlineSeverity,
  SEVERITY_SCHEME,
} from '@/util/deadlineUtils';
import { useNow } from '@/hooks/useNow';
import { useTaskIndicators } from '@/hooks/useTaskIndicators';

// `isTakeoverGhost`: render-only mirror of an expired-claimed task shown in the
// Open column. Not draggable; its URL opens the shared board modal using the
// real task's column, including when that column isn't mounted on mobile.
const TaskCard = ({ task, columnId, isMobile, isTakeoverGhost = false }) => {
  const poContext = usePOContext();
  const tokenLabel = poContext?.tokenLabel || DEFAULT_TOKEN_LABEL;
  const { id, name, description, difficulty, estHours, claimedBy, claimerUsername, projectId, Payout, bountyToken, bountyPayout, bountyPayoutRaw, rejectionCount, releaseCount, requiresApplication, applicants } = task;
  // Orgs that pay by hours only enter/track time in 15-min steps, so show a
  // "1h 30m" duration instead of decimal "1.5 hrs".
  const estLabel = estHours == null ? null : poContext?.taskPayoutHoursOnly
    ? formatEstTime(estHours)
    : `${estHours} hr${Number(estHours) !== 1 ? 's' : ''}`;

  // Deadlines (v6): one chip max per card — priority takeover > countdown > due date.
  const now = useNow(30000);
  const claimExpired = columnId === 'inProgress' && isClaimExpired(task, now);
  const claimDeadlineSec = columnId === 'inProgress' ? effectiveDeadlineSec(task) : null;
  const due = dueDateSec(task);
  const softOverdue = isOverdueSoft(task, now);

  // "Mine" / "needs my review" accents — same resolution the filter chips and
  // My Work view use. The takeover ghost's dashed border wins over the teal ring.
  const { isMine, needsMyReview } = useTaskIndicators(task, columnId);

  const router = useRouter();
  const userDAO = useOrgName();
  // Use the stable isMobile prop from parent (passed through TaskColumn)
  // This prevents flash when components remount during project switches
  // isMobile prop should always be provided from TaskColumn
  const isCardMobile = isMobile ?? false;

  // Spread the existing query: rebuilding it from scratch dropped `view`, `q`
  // and `filters`, so opening a card from the Board silently reset the view
  // mode and cleared any active search/filter. Matches TaskRow / TaskBar.
  const openTask = () => {
    const safeProjectId = encodeURIComponent(decodeURIComponent(projectId));
    router.push({
      pathname: `/tasks/`,
      query: { ...router.query, org: userDAO, task: id, projectId: safeProjectId },
    }, undefined, { shallow: true });
  };

  const { onContainerClick, titleProps } = taskOpenProps(openTask, `Open task: ${name || id}`);

  const [{ isDragging }, drag] = useDrag(() => ({
    type: 'task',
    item: { id, columnId, name, description, difficulty, estHours, claimedBy, claimerUsername, Payout, submission: task.submission, projectId, dueDate: task.dueDate, absoluteDeadline: task.absoluteDeadline, completionWindow: task.completionWindow, claimDeadline: task.claimDeadline, assignedAt: task.assignedAt },
    canDrag: () => !task.isIndexing && !isTakeoverGhost,
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  }));

  const badgeStyle = {
    fontSize: '0.7rem', fontWeight: '600', px: 1.5, py: 0.5, borderRadius: 'md', textTransform: 'none',
  };

  return (
    <Box
      data-tour="task-card"
      ref={drag}
      onClick={onContainerClick}
      position="relative"
      bg="white"
      borderRadius="lg"
      p={3}
      mb={2}
      cursor={task.isIndexing || isTakeoverGhost ? 'pointer' : 'grab'}
      opacity={isDragging ? 0.7 : 1}
      boxShadow="0 1px 2px #14192814"
      _hover={{ boxShadow: '0 2px 8px #14192822' }}
      borderLeft="3px solid"
      borderLeftColor={COLUMN_COLORS[columnId]}
      outline={isTakeoverGhost ? '2px dashed #c26414' : isMine ? '2px solid #248868' : undefined}
      outlineOffset="-1px"
    >
      <Text
        {...titleProps}
        maxW="100%"
        fontWeight="650"
        fontSize="sm"
        color="var(--commons-ink)"
        mb={1.5}
        noOfLines={2}
        lineHeight="1.4"
        overflowWrap="anywhere"
        letterSpacing="-0.015em"
        _hover={{ color: 'var(--commons-violet)' }}
      >
        {name || id}
      </Text>
      {/* Description: 1 line on mobile to save vertical real estate */}
      {description && (
        <Text
          fontSize="0.8125rem"
          color="var(--commons-muted)"
          mb={isCardMobile ? 2.5 : 2}
          noOfLines={isCardMobile ? 1 : 2}
          lineHeight="1.4"
        >
          {description}
        </Text>
      )}
      {/* Info and tags with better layout */}
      <Flex direction="column" gap={isCardMobile ? 1.5 : 2}>
        {/* Difficulty and time indicators */}
        <Flex align="center" flexWrap="wrap" gap={3}>
          {difficulty && (
            <Flex align="center">
              <HStack spacing={1}>
                {[...Array(DIFFICULTY_DOTS[difficulty.toLowerCase().replace(" ", "")] || 1)].map((_, i) => (
                  <Box
                    key={i}
                    w={1.5}
                    h={1.5}
                    borderRadius="full"
                    bg={getDifficultyColor(difficulty)}
                  />
                ))}
              </HStack>
              <Text
                fontSize="xs"
                color="var(--commons-muted)"
                ml={1.5}
                fontWeight="medium"
                textTransform="capitalize"
              >
                {difficulty}
              </Text>
            </Flex>
          )}
          {estLabel && (
            <HStack spacing={1} align="center" color="var(--commons-muted)">
              <TimeIcon boxSize={3} />
              <Text fontSize="xs" fontWeight="medium">{estLabel}</Text>
            </HStack>
          )}
        </Flex>
        <Flex justify="space-between" align="center" flexWrap="wrap" gap={2} mt={isCardMobile ? 0 : 1}>
          <HStack spacing={1.5} flexWrap="wrap" minW={0}>
            {Payout != null && (
              <Text fontFamily="var(--commons-mono)" fontWeight="500" fontSize="sm" overflowWrap="anywhere"
                color={columnId === 'completed' ? 'green.700' : 'var(--commons-violet)'}>
                {Payout} {tokenLabel}
              </Text>
            )}
            {checkHasBounty(bountyToken, bountyPayoutRaw) && (() => {
              const tokenInfo = getTokenByAddress(bountyToken);
              return (
                <Tooltip label={`Extra reward: ${tokenInfo.name}`} placement="top">
                  <Flex align="center" minW={0}>
                    {tokenInfo.logo && (
                      <Image
                        src={tokenInfo.logo}
                        alt={tokenInfo.symbol}
                        boxSize="14px"
                        borderRadius="full"
                        mr={1}
                        fallback={<></>}
                      />
                    )}
                    <Text
                      fontWeight="bold"
                      color="green.700" overflowWrap="anywhere"
                      fontSize="xs"
                    >
                      +{bountyPayout} {tokenInfo.symbol}
                    </Text>
                  </Flex>
                </Tooltip>
              );
            })()}
          </HStack>
          <HStack spacing={1.5} flexWrap="wrap" rowGap={2}>
            {/* Needs-my-review accent — only when this In Review task sits in a
                project the current user can review (gated inside useTaskIndicators). */}
            {needsMyReview && (
              <Badge colorScheme="orange" {...badgeStyle}>
                Review
              </Badge>
            )}
            {columnId === 'completed' && (
              <Badge colorScheme="green" {...badgeStyle}>
                <CheckIcon mr={1} boxSize={2} />
                Completed
              </Badge>
            )}
            {rejectionCount > 0 && columnId !== 'completed' && (
              <Tooltip label={`Rejected ${rejectionCount} time${rejectionCount > 1 ? 's' : ''}`} placement="top">
                <Badge colorScheme="red" {...badgeStyle}>
                  <WarningIcon mr={1} boxSize={2} />
                  Rejected
                </Badge>
              </Tooltip>
            )}
            {/* Churn signal: a task that keeps coming back to the pool is
                usually mis-scoped or under-paid. Stays 0 (badge dark) on any
                endpoint that predates subgraph-pop #201. */}
            {releaseCount > 0 && columnId !== 'completed' && (
              <Tooltip
                label={`Returned to Open ${releaseCount} time${releaseCount > 1 ? 's' : ''}`}
                placement="top"
              >
                <Badge colorScheme="orange" {...badgeStyle}>
                  <RepeatIcon mr={1} boxSize={2} />
                  Dropped
                </Badge>
              </Tooltip>
            )}
            {requiresApplication && columnId === 'open' && applicants?.length > 0 && (
              <Tooltip label={`${applicants.length} applicant${applicants.length > 1 ? 's' : ''}`} placement="top">
                <Badge colorScheme="purple" {...badgeStyle}>
                  <InfoIcon mr={1} boxSize={2} />
                  {applicants.length} Applied
                </Badge>
              </Tooltip>
            )}
            {/* Time-limit chip: surfaced BEFORE claiming so people can judge the
                commitment (the countdown takes over once it's claimed). */}
            {columnId === 'open' && toSec(task.completionWindow) !== null && (
              <Tooltip
                label="Once claimed, you must submit within this time or the task opens up for takeover"
                placement="top"
              >
                <Badge colorScheme="purple" {...badgeStyle}>
                  <TimeIcon mr={1} boxSize={2} />
                  {formatWindow(task.completionWindow)} limit
                </Badge>
              </Tooltip>
            )}
            {/* Deadline chip (v6) — one max: takeover > countdown > due date */}
            {claimExpired ? (
              <Tooltip
                label="The claim window expired. Still in progress, but anyone can take this task over."
                placement="top"
              >
                <Badge colorScheme="orange" {...badgeStyle}>
                  <TimeIcon mr={1} boxSize={2} />
                  Open to takeover
                </Badge>
              </Tooltip>
            ) : claimDeadlineSec !== null && columnId === 'inProgress' ? (
              <Tooltip label={`Submit by ${formatDeadlineDate(claimDeadlineSec)}`} placement="top">
                <Badge
                  colorScheme={SEVERITY_SCHEME[deadlineSeverity(claimDeadlineSec, now)] || 'gray'}
                  {...badgeStyle}
                >
                  <TimeIcon mr={1} boxSize={2} />
                  {formatRemaining(claimDeadlineSec, now)}
                </Badge>
              </Tooltip>
            ) : due !== null && columnId !== 'completed' ? (
              <Tooltip
                label={softOverdue ? 'Past its due date' : 'Due date (display-only unless enforced)'}
                placement="top"
              >
                <Badge colorScheme={softOverdue ? 'red' : 'gray'} {...badgeStyle}>
                  Due {formatDeadlineDate(due)}
                </Badge>
              </Tooltip>
            ) : null}
            {(claimedBy || claimerUsername) && (
              <UserIdentity
                address={claimedBy}
                usernameHint={claimerUsername}
                size="xs"
                showName={false}
              />
            )}
          </HStack>
        </Flex>
      </Flex>
    </Box>
  );
};

export default TaskCard;
