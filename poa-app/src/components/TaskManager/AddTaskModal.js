import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps, taskFieldToggle } from '@/components/TaskManager/taskDialogStyles';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import DeadlineFields from '@/components/TaskManager/DeadlineFields';
import { localDateStrToEndOfDaySec, secToLocalDateStr } from '@/util/deadlineUtils';
import {
  Button,
  ButtonGroup,
  Checkbox,
  FormControl,
  FormLabel,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  ModalFooter,
  VStack,
  HStack,
  Select,
  Spacer,
  Textarea,
  useToast,
  InputGroup,
  InputRightAddon,
  Switch,
  Text,
  Box,
  Tooltip,
  IconButton,
  SimpleGrid,
  Image,
  Link,
} from '@chakra-ui/react';
import { InfoIcon, CloseIcon, ExternalLinkIcon } from '@chakra-ui/icons';
import { getBountyTokenOptions, BOUNTY_TOKENS } from '@/util/tokens';
import { usePOContext } from '@/context/POContext';
import { UserSearchInput } from '@/components/common';
import UserIdentity from '@/components/common/UserIdentity';
import { calculatePayout, DIFFICULTY_CONFIG, normalizeHourlyRate, formatEstTime } from '@/util/taskUtils';
import DraftRow from '@/components/TaskManager/DraftRow';
import EstTimePicker from '@/components/TaskManager/EstTimePicker';
import { useKeepFieldsPref } from '@/hooks/useTaskDrafts';

const ModeToggle = ({ mode, onChange }) => (
  <ButtonGroup size="sm" isAttached variant="outline" alignSelf="flex-start">
    <Button
      {...taskFieldToggle(mode === 'quick')}
      onClick={() => onChange('quick')}
    >
      Add immediately
    </Button>
    <Button
      {...taskFieldToggle(mode === 'draft')}
      onClick={() => onChange('draft')}
    >
      Save as draft
    </Button>
  </ButtonGroup>
);

const DraftsPanel = ({
  drafts,
  editingDraftId,
  onEditDraft,
  onDeleteDraft,
  onSubmitDrafts,
  isSubmittingDrafts,
  isSubmissionBlocked,
  tokenLabel,
}) => {
  const { taskPayoutHoursOnly, taskPayoutHourlyRate } = usePOContext();
  const totalPayout = useMemo(
    () => drafts.reduce(
      (sum, d) => sum + calculatePayout(d.difficulty, d.estHours, { hoursOnly: taskPayoutHoursOnly, hourlyRate: taskPayoutHourlyRate }),
      0
    ),
    [drafts, taskPayoutHoursOnly, taskPayoutHourlyRate]
  );

  return (
    <VStack
      align="stretch"
      spacing={3}
      h="100%"
      p={4}
      borderRadius="lg"
      bg="#f6f7fc"
      border="1px solid"
      borderColor="var(--commons-line)"
    >
      <HStack justify="space-between" align="baseline">
        <Text color="var(--commons-ink)" fontSize="sm" fontWeight="bold">
          Drafts ({drafts.length})
        </Text>
        {drafts.length > 0 && (
          <Text color="var(--commons-link)" fontSize="xs">
            {totalPayout} {tokenLabel} total
          </Text>
        )}
      </HStack>

      <Box flex="1" overflowY="auto" maxH="60vh" minH="120px">
        {drafts.length === 0 ? (
          <Text color="var(--commons-muted)" fontSize="xs" textAlign="center" mt={6} px={2}>
            Drafts will appear here. Create them together when you&apos;re ready.
          </Text>
        ) : (
          <VStack align="stretch" spacing={2}>
            {drafts.map((d) => (
              <DraftRow
                key={d.draftId}
                draft={d}
                onEdit={onEditDraft}
                onDelete={onDeleteDraft}
                isActive={d.draftId === editingDraftId}
                compact
              />
            ))}
          </VStack>
        )}
      </Box>

      <Button
        {...commonsPrimaryProps}
        onClick={onSubmitDrafts}
        isDisabled={isSubmissionBlocked || drafts.length === 0 || isSubmittingDrafts}
        isLoading={isSubmittingDrafts}
        loadingText="Submitting..."
      >
        Submit {drafts.length} draft{drafts.length === 1 ? '' : 's'}
      </Button>
    </VStack>
  );
};

const AddTaskModal = ({
  isOpen,
  onClose,
  onAddTask,
  projectName,
  submissionBlockedMessage,
  mode = 'quick',
  onModeChange,
  drafts = [],
  onSaveDraft,
  onDeleteDraft,
  onSubmitDrafts,
  isSubmittingDrafts = false,
  initialEditingDraftId = null,
  // Whether to offer an assignee. Naming one routes the submit through
  // `createAndAssignTask`, which requires CREATE **and** ASSIGN together — so
  // parents pass the conjunction (`perms.canCreateAndAssign`), not just ASSIGN.
  // This component has no project in scope; both mount points resolve one.
  canAssign = false,
}) => {
  const { orgChainId, tokenLabel = DEFAULT_TOKEN_LABEL, taskPayoutHoursOnly, taskPayoutHourlyRate } = usePOContext();
  const isDraftMode = mode === 'draft';
  const showAssign = !isDraftMode && canAssign;

  const tokenOptions = useMemo(() => getBountyTokenOptions(orgChainId), [orgChainId]);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [difficulty, setDifficulty] = useState('easy');
  const [estHours, setEstHours] = useState(0.5);
  const [hasBounty, setHasBounty] = useState(false);
  const [bountyToken, setBountyToken] = useState('');
  const [bountyAmount, setBountyAmount] = useState('');
  const [requiresApplication, setRequiresApplication] = useState(false);
  // Deadlines (v6): soft due date + optional on-chain enforcement + claim window
  const [hasDeadlines, setHasDeadlines] = useState(false);
  const [dueDateStr, setDueDateStr] = useState('');
  const [enforceOnChain, setEnforceOnChain] = useState(false);
  const [completionWindowSec, setCompletionWindowSec] = useState(0);
  const [selectedUser, setSelectedUser] = useState(null);
  const [loading, setLoading] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState(initialEditingDraftId);
  const [keepFields, setKeepFields] = useKeepFieldsPref();

  const toast = useToast();
  const advancedRef = useRef(null);

  const estimatedPayout = useMemo(
    () => calculatePayout(difficulty, estHours, { hoursOnly: taskPayoutHoursOnly, hourlyRate: taskPayoutHourlyRate }),
    [difficulty, estHours, taskPayoutHoursOnly, taskPayoutHourlyRate]
  );

  useEffect(() => {
    if (tokenOptions.length > 0 && !bountyToken) {
      setBountyToken(tokenOptions[0].address);
    }
  }, [tokenOptions, bountyToken]);

  const populateFromDraft = useCallback(
    (draft) => {
      if (!draft) return;
      setName(draft.name || '');
      setDescription(draft.description || '');
      setDifficulty(draft.difficulty || 'easy');
      setEstHours(draft.estHours ?? 0.5);
      const draftHasBounty =
        draft.bountyToken &&
        draft.bountyToken !== BOUNTY_TOKENS.NONE.address &&
        draft.bountyAmount &&
        Number(draft.bountyAmount) > 0;
      setHasBounty(!!draftHasBounty);
      if (draftHasBounty) {
        setBountyToken(draft.bountyToken);
        setBountyAmount(draft.bountyAmount);
      } else {
        // Reset to default token so a later bounty toggle doesn't surface
        // whatever token was selected for a previous draft.
        setBountyToken(tokenOptions[0]?.address || '');
        setBountyAmount('');
      }
      setRequiresApplication(!!draft.requiresApplication);
      // Old drafts predate deadlines and simply lack these keys.
      setHasDeadlines(!!(draft.dueDate || draft.completionWindow));
      setDueDateStr(draft.dueDate ? secToLocalDateStr(draft.dueDate) : '');
      setEnforceOnChain(!!draft.absoluteDeadline);
      setCompletionWindowSec(Number(draft.completionWindow) || 0);
      setSelectedUser(null);
    },
    [tokenOptions]
  );

  // When parent passes a NEW draft to edit, populate the form. Tracks the
  // last consumed initialEditingDraftId in a ref so internal clears (e.g.
  // the mode-change effect or handleCancelEdit) don't trigger re-population
  // — only a fresh value from the parent does.
  const consumedInitialEditingRef = useRef(null);
  useEffect(() => {
    if (
      initialEditingDraftId &&
      initialEditingDraftId !== consumedInitialEditingRef.current
    ) {
      const draft = drafts.find((d) => d.draftId === initialEditingDraftId);
      if (draft) {
        consumedInitialEditingRef.current = initialEditingDraftId;
        setEditingDraftId(initialEditingDraftId);
        populateFromDraft(draft);
      }
    }
  }, [initialEditingDraftId, drafts, populateFromDraft]);

  const resetForm = useCallback(() => {
    setName('');
    setDescription('');
    setDifficulty('easy');
    setEstHours(0.5);
    setHasBounty(false);
    setBountyToken(tokenOptions[0]?.address || '');
    setBountyAmount('');
    setRequiresApplication(false);
    setHasDeadlines(false);
    setDueDateStr('');
    setEnforceOnChain(false);
    setCompletionWindowSec(0);
    setSelectedUser(null);
    setEditingDraftId(null);
  }, [tokenOptions]);

  const resetNameAndDescriptionOnly = useCallback(() => {
    setName('');
    setDescription('');
    setSelectedUser(null);
    setEditingDraftId(null);
  }, []);

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const editingDraft = useMemo(
    () => (editingDraftId ? drafts.find((d) => d.draftId === editingDraftId) : null),
    [editingDraftId, drafts]
  );

  const buildTaskData = () => ({
    name,
    description,
    difficulty,
    estHours,
    bountyToken: hasBounty ? bountyToken : BOUNTY_TOKENS.NONE.address,
    bountyAmount: hasBounty ? bountyAmount : '0',
    requiresApplication,
    // Deadlines: a due date defaults to soft-only (metadata); enforcing also
    // writes absoluteDeadline (end-of-day local). Window = per-claim seconds.
    dueDate: hasDeadlines && dueDateStr ? localDateStrToEndOfDaySec(dueDateStr) : null,
    absoluteDeadline:
      hasDeadlines && enforceOnChain && dueDateStr
        ? localDateStrToEndOfDaySec(dueDateStr)
        : 0,
    completionWindow: hasDeadlines ? completionWindowSec : 0,
    assignTo: showAssign ? selectedUser?.address || null : null,
  });

  const handleSubmitQuick = async () => {
    if (submissionBlockedMessage) return;
    setLoading(true);
    try {
      const taskData = buildTaskData();
      resetForm();
      onAddTask(taskData);
    } catch (error) {
      console.error('Error adding task:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to add task',
        status: 'error',
        duration: 4000,
      });
    } finally {
      setLoading(false);
    }
  };

  const handleSaveDraft = () => {
    if (!onSaveDraft) return;
    try {
      const taskData = buildTaskData();
      onSaveDraft(taskData, editingDraftId);
      if (editingDraftId) {
        setEditingDraftId(null);
        resetForm();
        toast({
          title: 'Draft updated',
          status: 'success',
          duration: 1800,
          position: 'top',
        });
      } else if (keepFields) {
        resetNameAndDescriptionOnly();
      } else {
        resetForm();
      }
    } catch (error) {
      console.error('Error saving draft:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to save draft',
        status: 'error',
        duration: 4000,
      });
    }
  };

  const handleEditDraft = (draft) => {
    setEditingDraftId(draft.draftId);
    populateFromDraft(draft);
  };

  const handleCancelEdit = () => {
    setEditingDraftId(null);
    resetForm();
  };

  const handleDeleteDraft = (draftId) => {
    if (onDeleteDraft) onDeleteDraft(draftId);
    if (editingDraftId === draftId) {
      setEditingDraftId(null);
      resetForm();
    }
  };

  const handleSubmitDrafts = () => {
    if (!submissionBlockedMessage) onSubmitDrafts?.();
  };

  const truncateAddress = (address) => {
    if (!address) return '';
    return `${address.slice(0, 6)}...${address.slice(-4)}`;
  };

  const formInvalid =
    !name.trim() ||
    (taskPayoutHoursOnly && !(Number(estHours) > 0)) ||
    (hasBounty && (!bountyToken || !bountyAmount || Number(bountyAmount) <= 0));

  const invalidExtraReward = hasBounty && (!bountyToken || !bountyAmount || Number(bountyAmount) <= 0);

  const renderForm = () => (
    <VStack spacing={4} align="stretch">
      {isDraftMode && editingDraft && (
        <HStack
          justify="space-between"
          align="center"
          p={3}
          borderRadius="lg"
          bg="#f4f1fb"
          border="1px solid"
          borderColor="purple.500"
        >
          <Text fontSize="sm" color="var(--commons-violet)" noOfLines={1}>
            Editing draft &mdash; {editingDraft.name || 'Untitled'}
          </Text>
          <Link as="button" color="var(--commons-link)" fontSize="sm" onClick={handleCancelEdit}>
            Cancel edit
          </Link>
        </HStack>
      )}

      {/* Task Details Section */}
      <Box>
        <VStack spacing={4} align="stretch">
          <FormControl id="task-name">
            <FormLabel color="var(--commons-ink)" fontSize="sm">
              Task name
            </FormLabel>
            <Input
              type="text"
              placeholder="Enter task name..."
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </FormControl>
          <FormControl id="task-description">
            <FormLabel color="var(--commons-ink)" fontSize="sm">
              Description
            </FormLabel>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              minH="100px"
            />
          </FormControl>
        </VStack>
      </Box>

      {/* Effort & Payout Section */}
      <Box>
        <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={4} mb={4}>
          <FormControl id="task-difficulty">
            <FormLabel color="var(--commons-ink)" fontSize="sm">
              Difficulty
            </FormLabel>
            <Select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
              <option value="veryHard">Very Hard</option>
            </Select>
          </FormControl>

          <FormControl id="task-estimated-hours">
            <FormLabel color="var(--commons-ink)" fontSize="sm">
              {taskPayoutHoursOnly ? 'Estimated time' : 'Estimated hours'}
            </FormLabel>
            {taskPayoutHoursOnly ? (
              <EstTimePicker
                value={estHours}
                onChange={setEstHours}
              />
            ) : (
              <Input
                type="number"
                min="0.5"
                step="0.5"
                value={estHours}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setEstHours(isNaN(val) ? 0.5 : val);
                }}
                onBlur={(e) => {
                  const val = parseFloat(e.target.value);
                  setEstHours(val <= 0.5 ? 0.5 : Math.round(val * 2) / 2);
                }}
              />
            )}
          </FormControl>
        </SimpleGrid>

        <Box bg="#f6f4fe" borderRadius="lg" px={4} py={3}>
          <HStack justify="space-between" flexWrap="wrap">
            <Text fontSize="sm" fontWeight="semibold">Estimated reward</Text>
            <Text fontSize="md" fontWeight="bold" color="var(--commons-violet)">
              {estimatedPayout} {tokenLabel}
            </Text>
          </HStack>
          <Text fontSize="sm" color="var(--commons-muted)" mt={1}>
            {taskPayoutHoursOnly
              ? `${normalizeHourlyRate(taskPayoutHourlyRate)}/hr × ${formatEstTime(estHours)} · Based on time only`
              : `${DIFFICULTY_CONFIG[difficulty]?.base || 0} base + ${DIFFICULTY_CONFIG[difficulty]?.multiplier || 0}/hr × ${estHours} hrs`}
          </Text>
          <Text fontSize="sm" color="var(--commons-muted)">Paid after the work is approved.</Text>
        </Box>
      </Box>

      {invalidExtraReward && <Box role="status">
        <Text color="orange.800" fontSize="sm">Choose an extra reward currency and enter an amount greater than zero.</Text>
        <Button size="sm" variant="link" color="var(--commons-link)" onClick={() => {
          if (advancedRef.current) {
            advancedRef.current.open = true;
            advancedRef.current.querySelector(bountyToken ? '#bounty-amount' : '#bounty-token')?.focus();
          }
        }}>Review extra reward</Button>
      </Box>}
      <Text fontSize="sm" color="var(--commons-muted)">
        {requiresApplication ? 'Applications required' : 'Open claiming'}
        {showAssign && selectedUser ? ` · Assigned to ${selectedUser.username || 'selected member'}` : ''}
        {hasBounty ? ' · Extra reward included' : ''}
        {hasDeadlines ? ' · Timing rules set' : ''}
      </Text>
      <Box as="details" ref={advancedRef}>
        <Box as="summary" cursor="pointer" color="var(--commons-link)" py={2}>Assignment, extra rewards &amp; timing</Box>
        <VStack align="stretch" spacing={6} pt={3}>
      {/* Extra reward section */}
      <Box>
        <FormControl>
          <HStack justify="space-between" mb={hasBounty ? 3 : 0}>
            <HStack>
              <FormLabel fontSize="sm" mb={0} mr={0}>Extra reward</FormLabel>
              <Text fontSize="xs" color="var(--commons-muted)">
                {tokenOptions.length === 0 ? '(No reward currencies configured)' : '(Optional)'}
              </Text>
            </HStack>
            <Switch
              isChecked={hasBounty}
              onChange={(e) => setHasBounty(e.target.checked)}
              colorScheme="purple"
              isDisabled={tokenOptions.length === 0}
            />
          </HStack>
        </FormControl>

        {hasBounty && (
          <Box
            p={4}
            bg="#f6f7fc"
            borderRadius="lg"
          >
            <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
              <FormControl id="bounty-token">
                <FormLabel color="var(--commons-muted)" fontSize="xs">
                  Currency
                </FormLabel>
                <HStack spacing={2}>
                  {(() => {
                    const selected = tokenOptions.find(t => t.address === bountyToken);
                    return selected?.logo ? (
                      <Image src={selected.logo} alt={selected.symbol} boxSize="24px" borderRadius="full" fallback={<></>} />
                    ) : null;
                  })()}
                  <Select
                    value={bountyToken}
                    onChange={(e) => setBountyToken(e.target.value)}
                    size="sm"
                    flex={1}
                  >
                    {tokenOptions.map((token) => (
                      <option key={token.symbol} value={token.address}>
                        {token.symbol}
                      </option>
                    ))}
                  </Select>
                </HStack>
                {(() => {
                  const selected = tokenOptions.find(t => t.address === bountyToken);
                  if (!selected?.projectUrl) return null;
                  return (
                    <Link
                      href={selected.projectUrl}
                      isExternal
                      fontSize="xs"
                      color="var(--commons-link)"
                      mt={1}
                      display="inline-flex"
                      alignItems="center"
                      gap={1}
                      _hover={{ color: 'var(--commons-link)', textDecoration: 'underline' }}
                    >
                      {new URL(selected.projectUrl).hostname}
                      <ExternalLinkIcon boxSize={3} />
                    </Link>
                  );
                })()}
              </FormControl>
              <FormControl id="bounty-amount">
                <FormLabel color="var(--commons-muted)" fontSize="xs">
                  Amount
                </FormLabel>
                <InputGroup size="sm">
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={bountyAmount}
                    onChange={(e) => setBountyAmount(e.target.value)}
                  />
                  <InputRightAddon
                    bg="white"
                    borderColor="var(--commons-line)"
                    color="var(--commons-muted)"
                  >
                    {tokenOptions.find(
                      (t) => t.address === bountyToken
                    )?.symbol || 'Currency'}
                  </InputRightAddon>
                </InputGroup>
              </FormControl>
            </SimpleGrid>
            <Text fontSize="xs" color="var(--commons-muted)" mt={3}>
              This extra reward will be paid in addition to {tokenLabel}
            </Text>
          </Box>
        )}
      </Box>

      {/* Deadlines Section (v6) */}
      <DeadlineFields
        hasDeadlines={hasDeadlines}
        setHasDeadlines={setHasDeadlines}
        dueDateStr={dueDateStr}
        setDueDateStr={setDueDateStr}
        enforceOnChain={enforceOnChain}
        setEnforceOnChain={setEnforceOnChain}
        completionWindowSec={completionWindowSec}
        setCompletionWindowSec={setCompletionWindowSec}
        assigneeSelected={!!(showAssign && selectedUser)}
      />

      {/* Assignment Section */}
      <Box>
        <Text
          fontSize="xs"
          fontWeight="bold"
          color="var(--commons-violet)"
          mb={3}
        >
          Assignment
        </Text>

        {isDraftMode && canAssign && (
          <Text fontSize="xs" color="var(--commons-muted)" mb={3}>
            Assignment is kept for immediate creation and is not included in drafts. Use
            &quot;Add immediately&quot; if you need to assign a specific user.
          </Text>
        )}

        <VStack spacing={4} align="stretch">
          <FormControl>
            <HStack justify="space-between">
              <HStack spacing={1}>
                <FormLabel mb={0} color="var(--commons-muted)" fontSize="sm">
                  Require an application
                </FormLabel>
                <Tooltip
                  label="Members must apply and be approved before claiming this task"
                  placement="top"
                  bg="#263048"
                  color="white"
                  borderRadius="md"
                >
                  <InfoIcon color="var(--commons-muted)" boxSize={3} />
                </Tooltip>
              </HStack>
              <Switch
                isChecked={requiresApplication}
                onChange={(e) => setRequiresApplication(e.target.checked)}
                colorScheme="purple"
              />
            </HStack>
          </FormControl>

          {showAssign && (
            <FormControl id="task-assign-to">
              <HStack spacing={1} mb={2}>
                <FormLabel mb={0} color="var(--commons-muted)" fontSize="sm">
                  Assign to
                </FormLabel>
                <Text fontSize="xs" color="var(--commons-muted)">
                  (Optional)
                </Text>
                <Tooltip
                  label="Directly assign this task to a specific user"
                  placement="top"
                  bg="#263048"
                  color="white"
                  borderRadius="md"
                >
                  <InfoIcon color="var(--commons-muted)" boxSize={3} />
                </Tooltip>
              </HStack>

              {!selectedUser && (
                <UserSearchInput
                  variant="light" resultsPlacement="inline"
                  onSelect={setSelectedUser}
                  placeholder="Search by username..."
                  disabled={loading}
                />
              )}

              {selectedUser && (
                <HStack
                  p={3}
                  bg="#f4f1fb"
                  borderRadius="lg"
                  justify="space-between"
                  border="1px solid"
                  borderColor="purple.600"
                >
                  <HStack spacing={3}>
                    <UserIdentity
                      address={selectedUser.address}
                      usernameHint={selectedUser.username}
                      size="sm"
                      showName={false}
                      link={false}
                    />
                    <VStack align="start" spacing={0}>
                      <Text color="var(--commons-ink)" fontSize="sm" fontWeight="medium">
                        {selectedUser.username || 'No username'}
                      </Text>
                      <Text color="var(--commons-muted)" fontSize="xs" fontFamily="mono">
                        {truncateAddress(selectedUser.address)}
                      </Text>
                    </VStack>
                  </HStack>
                  <IconButton
                    icon={<CloseIcon />}
                    size="sm"
                    variant="ghost"
                    {...taskSecondaryProps}
                    onClick={() => setSelectedUser(null)}
                    aria-label="Clear selection"
                  />
                </HStack>
              )}

              <Text fontSize="xs" color="var(--commons-muted)" mt={2}>
                Leave empty for open claiming
              </Text>
            </FormControl>
          )}
        </VStack>
      </Box>
        </VStack>
      </Box>
    </VStack>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size={isDraftMode ? '5xl' : 'xl'}
      isCentered
      scrollBehavior="inside"
    >
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>

        <ModalHeader>
          <VStack align="stretch" spacing={3}>
            <Box>
              <Text>Create task</Text>
              {projectName && (
                <Text fontSize="sm" fontWeight="medium" color="var(--commons-muted)" noOfLines={2}
                  overflowWrap="anywhere" title={projectName}>
                  {projectName}
                </Text>
              )}
            </Box>
            {onSaveDraft && (
              <ModeToggle mode={mode} onChange={onModeChange} />
            )}
          </VStack>
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody>
          {submissionBlockedMessage && (
            <Text role="status" fontSize="sm" color="var(--commons-muted)" mb={3}>{submissionBlockedMessage}</Text>
          )}
          {isDraftMode && onSaveDraft ? (
            <SimpleGrid columns={{ base: 1, md: 2 }} spacing={6} alignItems="start">
              <Box>{renderForm()}</Box>
              <Box position={{ md: 'sticky' }} top={{ md: 0 }}>
                <DraftsPanel
                  drafts={drafts}
                  editingDraftId={editingDraftId}
                  onEditDraft={handleEditDraft}
                  onDeleteDraft={handleDeleteDraft}
                  onSubmitDrafts={handleSubmitDrafts}
                  isSubmittingDrafts={isSubmittingDrafts}
                  isSubmissionBlocked={!!submissionBlockedMessage}
                  tokenLabel={tokenLabel}
                />
              </Box>
            </SimpleGrid>
          ) : (
            renderForm()
          )}
        </ModalBody>

        <ModalFooter>
          <HStack spacing={2} w="100%" flexWrap="wrap">
            <Button
              {...taskSecondaryProps} onClick={handleClose}
            >
              Cancel
            </Button>
            <Spacer />
            {isDraftMode && onSaveDraft && !editingDraftId && (
              <Tooltip
                label="Reuse difficulty, hours, extra rewards and application settings for the next draft"
                placement="top"
                bg="#263048"
                color="white"
                borderRadius="md"
              >
                <Box order={{ base: -1, md: 0 }} w={{ base: '100%', md: 'auto' }}>
                  <Checkbox
                    isChecked={keepFields}
                    onChange={(e) => setKeepFields(e.target.checked)}
                    colorScheme="purple"
                    size="sm"
                    color="var(--commons-muted)"
                  >
                    <Text fontSize="sm">Keep settings between drafts</Text>
                  </Checkbox>
                </Box>
              </Tooltip>
            )}
            {isDraftMode && onSaveDraft ? (
              <Button
                {...commonsPrimaryProps}
                onClick={handleSaveDraft}
                isDisabled={formInvalid}
              >
                {editingDraftId ? 'Update draft' : 'Save as draft'}
              </Button>
            ) : (
              <Button
                {...commonsPrimaryProps}
                onClick={handleSubmitQuick}
                isLoading={loading}
                loadingText="Creating..."
                isDisabled={!!submissionBlockedMessage || formInvalid}
              >
                Create Task
              </Button>
            )}
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default AddTaskModal;
