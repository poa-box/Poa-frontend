import React, { useEffect } from 'react';
import {
  DarkMode, Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton,
} from '@chakra-ui/react';

// Keep the title and actions visible when the keyboard shortens the viewport.
export default function TreasuryDialog({ isOpen, onClose, title, size = 'md', busy = false, autoClose = false, children }) {
  useEffect(() => {
    if (!isOpen || !autoClose) return;
    const timer = setTimeout(onClose, 1500);
    return () => clearTimeout(timer);
  }, [isOpen, autoClose, onClose]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size={size}
      isCentered
      scrollBehavior="inside"
      closeOnOverlayClick={!busy}
      closeOnEsc={!busy}
    >
      <ModalOverlay bg="blackAlpha.700" />
      <DarkMode>
        <ModalContent
          bg="gray.900"
          color="white"
          borderRadius="2xl"
          mx={3}
          my={4}
          maxH="calc(100dvh - 2rem)"
          overflowWrap="anywhere"
          sx={{
            colorScheme: 'dark',
            'input::placeholder': { color: 'gray.400', opacity: 1 },
            'input, select': { bg: 'whiteAlpha.50', borderColor: 'whiteAlpha.400', minW: 0 },
            'input:hover, select:hover': { borderColor: 'purple.300' },
            'button:focus-visible, a:focus-visible': { outline: '2px solid', outlineColor: 'purple.200', outlineOffset: '2px' },
          }}
        >
          <ModalHeader pr={12} borderBottomWidth="1px" borderColor="whiteAlpha.200">{title}</ModalHeader>
          <ModalCloseButton isDisabled={busy} />
          {children}
        </ModalContent>
      </DarkMode>
    </Modal>
  );
}
