import TaskEffort from '@/components/TaskManager/TaskEffort';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
import React, { useState } from 'react';
import {
  Button,
  FormControl,
  FormLabel,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalHeader,
  ModalOverlay,
  ModalFooter,
  VStack,
  HStack,
  Textarea,
  Text,
  Box,
  Spacer,
  Image,
  useToast,
} from '@chakra-ui/react';
import { hasBounty as checkHasBounty, getTokenByAddress } from '@/util/tokens';
import { usePOContext } from '@/context/POContext';
import { formatEstTime } from '@/util/taskUtils';

const TaskApplicationModal = ({ isOpen, onClose, onApply, task }) => {
  const toast = useToast();
  const { tokenLabel = DEFAULT_TOKEN_LABEL, taskPayoutHoursOnly } = usePOContext() || {};
  const [loading, setLoading] = useState(false);

  const [notes, setNotes] = useState('');
  const [experience, setExperience] = useState('');

  const resetForm = () => {
    setNotes('');
    setExperience('');
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleSubmit = async () => {
    if (!notes.trim()) {
      toast({
        title: 'Application Notes Required',
        description: 'Please explain why you want to work on this task',
        status: 'error',
        duration: 3000,
      });
      return;
    }

    setLoading(true);

    try {
      const applicationData = {
        notes: notes.trim(),
        experience: experience.trim(),
        appliedAt: new Date().toISOString(),
      };

      await onApply(applicationData);
      resetForm();
    } catch (error) {
      console.error('Error submitting application:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={handleClose} size="xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>

        <ModalHeader>
          Apply for task
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody>
          <VStack spacing={5} align="stretch">
            {/* Task Context Card */}
            {task && (
              <Box borderBottom="1px solid var(--commons-line)" pb={4}>
                <Text fontSize="md" color="var(--commons-ink)" fontWeight="semibold" mb={1}>
                  {task.name}
                </Text>
                {task.description && (
                  <Text fontSize="sm" color="var(--commons-muted)" noOfLines={3} mb={2}>
                    {task.description}
                  </Text>
                )}
                <HStack flexWrap="wrap" spacing={3}>
                  <TaskEffort
                    difficulty={task.difficulty || 'Unknown'}
                    duration={taskPayoutHoursOnly ? formatEstTime(task.estHours || 0) : `${task.estHours || '0'} hrs`}
                  />
                  <Spacer />
                  <Text fontSize="sm" color="var(--commons-violet)" fontWeight="bold">
                    {task.Payout} {tokenLabel}
                  </Text>
                  {checkHasBounty(task.bountyToken, task.bountyPayoutRaw) && (() => {
                    const tokenInfo = getTokenByAddress(task.bountyToken);
                    return (
                      <HStack spacing={1}>
                        {tokenInfo.logo && (
                          <Image
                            src={tokenInfo.logo}
                            alt={tokenInfo.symbol}
                            boxSize="14px"
                            borderRadius="full"
                            fallback={<></>}
                          />
                        )}
                        <Text fontSize="sm" color="green.800" fontWeight="bold">
                          + {task.bountyPayout} {tokenInfo.symbol}
                        </Text>
                      </HStack>
                    );
                  })()}
                </HStack>
              </Box>
            )}

            {/* Application Form */}
            <Box>
              <Text fontSize="sm" color="var(--commons-muted)" mb={4}>
                A manager will review your application before assigning the task.
              </Text>

              <VStack spacing={4} align="stretch">
                <FormControl isRequired>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">
                    Why do you want to work on this task?
                  </FormLabel>
                  <Textarea
                    placeholder="Explain your interest and approach..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={4}
                  />
                </FormControl>

                <FormControl>
                  <FormLabel color="var(--commons-ink)" fontSize="sm">
                    Relevant experience (optional)
                  </FormLabel>
                  <Textarea
                    placeholder="Describe any relevant experience or skills..."
                    value={experience}
                    onChange={(e) => setExperience(e.target.value)}
                    rows={3}
                  />
                </FormControl>
              </VStack>
            </Box>
          </VStack>
        </ModalBody>

        <ModalFooter>
          <HStack flexWrap="wrap" spacing={3} w="100%" justify="flex-end">
            <Button
              {...taskSecondaryProps} onClick={handleClose}
            >
              Cancel
            </Button>
            <Button
              {...commonsPrimaryProps}
              onClick={handleSubmit}
              isLoading={loading}
              loadingText="Submitting..."
            >
              Send application
            </Button>
          </HStack>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default TaskApplicationModal;
