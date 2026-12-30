import React from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Text,
} from '@chakra-ui/react';
import { commonsDialogProps } from '@/components/shared/commonsDialog';

export default function EditProfileModal({ isOpen, onClose, isSaving, children, actions }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      isCentered
      scrollBehavior="inside"
      closeOnOverlayClick={!isSaving}
      closeOnEsc={!isSaving}
    >
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent {...commonsDialogProps} overflow="hidden">
        <ModalHeader pr={12} bg="#f1edff">
          Edit profile
          <Text fontSize="sm" color="var(--commons-muted)" fontWeight="normal" fontFamily="body" letterSpacing="normal" mt={1}>
            One profile for all your Poa organizations.
          </Text>
        </ModalHeader>
        <ModalCloseButton isDisabled={isSaving} />
        <ModalBody py={5}>
          {children}
        </ModalBody>
        <ModalFooter borderTopWidth="1px" borderColor="var(--commons-line)">{actions}</ModalFooter>
      </ModalContent>
    </Modal>
  );
}
