import { Box, Text, Button, HStack, Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton, ModalBody, ModalFooter } from '@chakra-ui/react';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
import TaskEffort from '@/components/TaskManager/TaskEffort';

export default function ExampleTaskModal({ isOpen, onClose, tokenLabel = DEFAULT_TOKEN_LABEL }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="2xl" isCentered scrollBehavior="inside" zIndex={10001}>
      <ModalOverlay bg="transparent" />
      <ModalContent {...taskDialogProps} data-tour="example-task-modal">
        <ModalHeader>Design the org logo</ModalHeader>
        <ModalCloseButton />
        <ModalBody>
          <Text lineHeight="6" fontSize="sm">
            Create a logo that represents the organization. It should be clean, modern, and work well at small sizes. Consider the org&apos;s mission and values when designing.
          </Text>
          <HStack spacing={3} mt={3}>
            <TaskEffort difficulty="Easy" duration="2 hrs" />
          </HStack>
        </ModalBody>
        <ModalFooter>
          <Box flexGrow={1}>
            <Text fontSize="xs" color="var(--commons-muted)">Reward</Text>
            <Text fontWeight="bold" color="var(--commons-violet)">10 {tokenLabel}</Text>
          </Box>
          <Button {...taskSecondaryProps} size="sm" isDisabled>Share</Button>
          <Button {...commonsPrimaryProps} size="sm" isDisabled>Claim</Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
