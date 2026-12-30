import React, { useEffect } from 'react';
import {
  LightMode, Modal, ModalOverlay, ModalContent, ModalHeader, ModalCloseButton,
} from '@chakra-ui/react';
import { commonsDialogProps } from '@/components/shared/commonsDialog';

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
      <ModalOverlay bg="rgba(20, 25, 40, .45)" />
      <LightMode>
        <ModalContent {...commonsDialogProps}>
          <ModalHeader py={5} pl={{ base: 4, sm: 6 }} pr={14} borderBottom="1px solid var(--commons-line)">{title}</ModalHeader>
          <ModalCloseButton isDisabled={busy} top={3} right={3} />
          {children}
        </ModalContent>
      </LightMode>
    </Modal>
  );
}
