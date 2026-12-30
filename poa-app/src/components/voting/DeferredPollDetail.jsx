import React, { createContext, useContext, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Button, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter, ModalCloseButton } from '@chakra-ui/react';

export const DialogLoadingContext = createContext(null);

export function DialogLoading({ error, retry, pastDelay }) {
  const dialog = useContext(DialogLoadingContext);
  if (!dialog?.isOpen || (!error && !pastDelay)) return null;
  return (
    <Modal isOpen onClose={dialog.onClose} isCentered>
      <ModalOverlay />
      <ModalContent bg="gray.800" color="white">
        <ModalHeader>{dialog.title}</ModalHeader>
        <ModalCloseButton />
        <ModalBody role={error ? 'alert' : 'status'} aria-live="polite">
          {error ? 'Couldn’t load this window.' : 'Loading…'}
        </ModalBody>
        <ModalFooter gap={3}>
          <Button variant="ghost" onClick={dialog.onClose}>Close</Button>
          {error && <Button onClick={retry}>Try again</Button>}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

const PollDetail = dynamic(() => import("@/components/voting/PollDetail").then((module) => module.PollDetail), { loading: DialogLoading });

// Keep the dialog and its scoped data hooks off the initial board and archive.
// Retain it after the first open so a close doesn't interrupt an active action.
export function DeferredPollDetail(props) {
  const [mounted, setMounted] = useState(false);
  const { isOpen, onClose } = props;
  useEffect(() => { if (isOpen) setMounted(true); }, [isOpen]);
  if (!isOpen && !mounted) return null;
  return (
    <DialogLoadingContext.Provider value={{ isOpen, onClose, title: 'Vote details' }}>
      <PollDetail {...props} />
    </DialogLoadingContext.Provider>
  );
}
