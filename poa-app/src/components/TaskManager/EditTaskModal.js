import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import React, { useState, useMemo, useRef } from 'react';
import {
  Button,
  FormControl,
  FormLabel,
  Input,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalOverlay,
  Select,
  HStack,
  VStack,
  Switch,
  Box,
  Text,
  Textarea,
  SimpleGrid,
  InputGroup,
  InputRightAddon,
  Image,
  Link,
} from '@chakra-ui/react';
import { ExternalLinkIcon } from '@chakra-ui/icons';
import { getBountyTokenOptions, BOUNTY_TOKENS, hasBounty as checkHasBounty } from '@/util/tokens';
import { usePOContext } from '@/context/POContext';
import EstTimePicker from '@/components/TaskManager/EstTimePicker';
import DeadlineFields from '@/components/TaskManager/DeadlineFields';
import { localDateStrToEndOfDaySec, secToLocalDateStr, toSec } from '@/util/deadlineUtils';

// `allowDelete` defaults to true to preserve the pre-claim path. For post-claim editing
// (TaskManager v5 EDIT_FULL) the parent should pass `false` because `cancelTask` reverts
// `BadStatus` once a task leaves UNCLAIMED.
//
// `metadataOnly` defaults to false. When true the modal hides + disables the bounty
// section because the underlying call (TaskManager v5 `updateTaskMetadata`) only writes
// title + metadataHash. EDIT_META-only callers are routed here from TaskCardModal so
// they can't even attempt a payout/bounty edit that the contract would revert.
const EditTaskModal = ({
  isOpen,
  onClose,
  onEditTask,
  onDeleteTask,
  task,
  allowDelete = true,
  metadataOnly = false,
}) => {
  const { orgChainId, tokenLabel = DEFAULT_TOKEN_LABEL, taskPayoutHoursOnly } = usePOContext();
  const tokenOptions = useMemo(() => getBountyTokenOptions(orgChainId), [orgChainId]);
  const openedTask = useRef(task);

  const [name, setName] = useState(task.name);
  const [description, setDescription] = useState(task.description);
  const [difficulty, setDifficulty] = useState(task.difficulty);
  const [estHours, setEstimatedHours] = useState(task.estHours);

  // Bounty state - initialize from task if bounty exists
  const taskHasBounty = checkHasBounty(task.bountyToken, task.bountyPayoutRaw);
  const [hasBounty, setHasBounty] = useState(taskHasBounty);
  const [bountyToken, setBountyToken] = useState(
    taskHasBounty ? task.bountyToken : (tokenOptions[0]?.address || '')
  );
  const [bountyAmount, setBountyAmount] = useState(
    taskHasBounty ? (task.bountyPayoutExact ?? task.bountyPayout) : ''
  );

  // Deadlines (v6) — initialize from the task's current values.
  const taskWindowSec = toSec(task.completionWindow) || 0;
  const taskAbsSec = toSec(task.absoluteDeadline);
  const taskDueSec = toSec(task.dueDate);
  const [hasDeadlines, setHasDeadlines] = useState(!!(taskDueSec || taskAbsSec || taskWindowSec));
  const initialDueDateStr = taskDueSec ? secToLocalDateStr(taskDueSec) : taskAbsSec ? secToLocalDateStr(taskAbsSec) : '';
  const [dueDateStr, setDueDateStr] = useState(initialDueDateStr);
  const [enforceOnChain, setEnforceOnChain] = useState(taskAbsSec !== null);
  const [completionWindowSec, setCompletionWindowSec] = useState(taskWindowSec);

  const handleEditTask = () => {
    const dueSec = hasDeadlines && dueDateStr ? localDateStrToEndOfDaySec(dueDateStr) : null;
    onEditTask({
      ...task,
      metadataHash: openedTask.current.metadataHash,
      submissionHash: openedTask.current.submissionHash,
      name,
      description,
      difficulty,
      estHours,
      bountyToken: hasBounty ? bountyToken : BOUNTY_TOKENS.NONE.address,
      bountyAmount: hasBounty ? bountyAmount : '0',
      dueDate: dueSec,
      // metadataOnly callers route to updateTaskMetadata — on-chain knobs stay
      // whatever they were (the service never sees these fields on that path).
      absoluteDeadline: hasDeadlines && enforceOnChain && dueSec
        ? (dueDateStr === initialDueDateStr && taskAbsSec !== null ? taskAbsSec : dueSec) : 0,
      completionWindow: hasDeadlines ? completionWindowSec : 0,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>

        <ModalHeader>
          Edit task
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody>
          <VStack spacing={6} align="stretch">
            {/* Task Details Section */}
            <Box>
              <VStack spacing={4} align="stretch">
                <FormControl>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">Task name</FormLabel>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </FormControl>
                <FormControl>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">Description</FormLabel>
                  <Textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    minH="100px"
                  />
                </FormControl>
              </VStack>
            </Box>

            {/* Effort Section */}
            <Box>
              <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={4}>
                <FormControl>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">Difficulty</FormLabel>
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
                <FormControl>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">
                    {taskPayoutHoursOnly ? 'Estimated time' : 'Estimated hours'}
                  </FormLabel>
                  {taskPayoutHoursOnly ? (
                    <EstTimePicker
                      value={estHours}
                      onChange={setEstimatedHours}
                    />
                  ) : (
                    <Input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={estHours}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (isNaN(val)) {
                          setEstimatedHours(0.5);
                        } else {
                          setEstimatedHours(val);
                        }
                      }}
                      onBlur={(e) => {
                        const val = parseFloat(e.target.value);
                        if (val <= 0.5) {
                          setEstimatedHours(0.5);
                        } else {
                          setEstimatedHours(Math.round(val * 2) / 2);
                        }
                      }}
                    />
                  )}
                </FormControl>
              </SimpleGrid>
            </Box>

            {/* Extra reward Section — hidden entirely in metadata-only mode so the editor
                isn't confused into thinking they can change a payout they can't write. */}
            {!metadataOnly && (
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
                  border="1px solid"
                  borderColor="var(--commons-line)"
                >
                  <SimpleGrid columns={{ base: 1, sm: 2 }} spacing={3}>
                    <FormControl>
                      <FormLabel color="var(--commons-muted)" fontSize="xs">Currency</FormLabel>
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
                              {token.symbol} - {token.name}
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
                    <FormControl>
                      <FormLabel color="var(--commons-muted)" fontSize="xs">Amount</FormLabel>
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
                          {tokenOptions.find(t => t.address === bountyToken)?.symbol || 'Currency'}
                        </InputRightAddon>
                      </InputGroup>
                    </FormControl>
                  </SimpleGrid>
                  <Text fontSize="xs" color="var(--commons-muted)" mt={3}>
                    This extra reward is paid in addition to {tokenLabel}
                  </Text>
                </Box>
              )}
            </Box>
            )}
            {/* Deadlines Section (v6). EDIT_META callers can change only the soft due
                date (metadata); the on-chain knobs need EDIT_FULL via updateTask. */}
            <DeadlineFields
              hasDeadlines={hasDeadlines}
              setHasDeadlines={setHasDeadlines}
              dueDateStr={dueDateStr}
              setDueDateStr={setDueDateStr}
              enforceOnChain={enforceOnChain}
              setEnforceOnChain={setEnforceOnChain}
              completionWindowSec={completionWindowSec}
              setCompletionWindowSec={setCompletionWindowSec}
              metadataOnly={metadataOnly}
            />

            {metadataOnly && (
              <Box
                px={4}
                py={3}
                bg="#f6f7fc"
                borderRadius="lg"
                border="1px dashed"
                borderColor="var(--commons-line)"
              >
                <Text fontSize="xs" color="var(--commons-muted)">
                  Your role lets you edit the task details and displayed due date.
                  Rewards and enforced deadlines are locked.
                </Text>
              </Box>
            )}
          </VStack>
        </ModalBody>

        <ModalFooter>
          <HStack spacing={3} w="100%" flexWrap="wrap" justify={allowDelete ? 'space-between' : 'flex-end'}>
            {allowDelete && (
              <Button
                colorScheme="red"
                variant="outline"
                size="sm"
                onClick={() => onDeleteTask(task.id)}
              >
                Delete task
              </Button>
            )}
            <HStack spacing={2} ms="auto" flexWrap="wrap">
              <Button
                {...taskSecondaryProps} onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                {...commonsPrimaryProps}
                onClick={handleEditTask}
                isDisabled={taskPayoutHoursOnly && !(Number(estHours) > 0)}
              >
                Save changes
              </Button>
            </HStack>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default EditTaskModal;
