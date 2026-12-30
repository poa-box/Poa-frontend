import React from 'react';
import {
  DarkMode,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalCloseButton,
  ModalBody,
  ModalFooter,
  Text,
} from '@chakra-ui/react';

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
      <ModalOverlay bg="blackAlpha.700" />
      <DarkMode>
        <ModalContent bg="gray.900" color="white" borderRadius="2xl" mx={3} my={4} maxH="calc(100dvh - 2rem)">
          <ModalHeader pr={12}>
            Edit profile
            <Text fontSize="sm" color="gray.300" fontWeight="normal" mt={1}>
              One profile for all your Poa organizations.
            </Text>
          </ModalHeader>
          <ModalCloseButton isDisabled={isSaving} />
          <ModalBody pb={5} sx={{ 'input::placeholder, textarea::placeholder': { color: 'gray.400', opacity: 1 } }}>
            {children}
          </ModalBody>
          <ModalFooter borderTopWidth="1px" borderColor="whiteAlpha.200">{actions}</ModalFooter>
        </ModalContent>
      </DarkMode>
    </Modal>
  );
}
