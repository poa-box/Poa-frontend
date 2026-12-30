/**
 * SignupModal Component
 * Modal for new user registration via UniversalAccountRegistry.
 * Reuses useDeployerUsername for validation and availability checking.
 */

import React, { useState, useCallback } from 'react';
import {
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  Button,
  FormControl,
  FormLabel,
  FormErrorMessage,
  FormHelperText,
  Input,
  InputGroup,
  InputRightElement,
  VStack,
  Text,
  Icon,
} from '@chakra-ui/react';
import { commonsDialogProps, commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { CheckIcon, WarningIcon } from '@chakra-ui/icons';
import PulseLoader from "@/components/shared/PulseLoader";
import { useAuth } from '@/context/authState';
import { useAccount } from '@/context/WalletContext';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { useDeployerUsername } from '@/features/deployer/hooks/useDeployerUsername';

// Closed join dialogs must not trigger another account or username lookup.
export default function SignupModal({ isOpen, onClose, executeWithNotification }) {
  return isOpen ? <SignupForAccount executeWithNotification={executeWithNotification} onClose={onClose} /> : null;
}

function SignupForAccount({ onClose, executeWithNotification }) {
  const { accountAddress, isAuthHydrated } = useAuth();
  const { address } = useAccount();
  const account = accountAddress || address;
  if (isAuthHydrated === false || !account) {
    return (
      <Modal isOpen onClose={onClose} isCentered>
        <ModalOverlay bg="rgba(15,21,40,.42)" />
        <ModalContent {...commonsDialogProps}>
          <ModalHeader pr={14}>Create your Poa account</ModalHeader>
          <ModalCloseButton />
          <ModalBody role="status" pb={5}>
            {isAuthHydrated === false ? 'Checking your account…' : 'Please reconnect to create your account.'}
          </ModalBody>
        </ModalContent>
      </Modal>
    );
  }
  return <Registration executeWithNotification={executeWithNotification} key={account.toLowerCase()} onClose={onClose} />;
}

function Registration({ onClose, executeWithNotification }) {
  const { user: userService } = useWeb3Services();
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Use the existing deployer username hook for validation
  const {
    existingUsername,
    isLoading: isLoadingExisting,
    existingError,
    retry,
    inputUsername,
    setInputUsername,
    validationState,
    availabilityFailed,
    isReady,
    finalUsername,
  } = useDeployerUsername();

  const handleSubmit = useCallback(async event => {
    event.preventDefault();
    if (existingUsername || !userService || !isReady || !finalUsername || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const result = await executeWithNotification(
        () => userService.createNewUser(finalUsername),
        {
          pendingMessage: 'Creating your account…',
          successMessage: `Welcome to Poa, ${finalUsername}!`,
          refreshEvent: 'user:created',
        }
      );
      if (result.success) onClose();
    } finally {
      setIsSubmitting(false);
    }
  }, [userService, executeWithNotification, isReady, isSubmitting, finalUsername, existingUsername, onClose]);

  // Determine input state for styling
  const getInputState = () => {
    if (!inputUsername) return 'default';
    if (validationState.isChecking) return 'checking';
    if (validationState.error) return 'error';
    if (validationState.isValid) return 'valid';
    return 'default';
  };

  const inputState = getInputState();

  return (
    <Modal isOpen onClose={onClose} isCentered scrollBehavior="inside"
      closeOnEsc={!isSubmitting} closeOnOverlayClick={!isSubmitting}>
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent {...commonsDialogProps} as="form" onSubmit={handleSubmit} overflow="hidden">
        <ModalHeader bg="#f1edff" pr={14}>
          {existingUsername ? 'Your Poa account' : 'Create your Poa account'}
        </ModalHeader>
        <ModalCloseButton isDisabled={isSubmitting} />
        <ModalBody py={5}>
          {isLoadingExisting ? (
            <VStack py={4} role="status">
              <PulseLoader size="lg" color="var(--commons-violet)" label="" />
              <Text color="var(--commons-muted)">Checking your account…</Text>
            </VStack>
          ) : existingError ? (
            <Text role="alert" color="red.700">{existingError}</Text>
          ) : existingUsername ? (
            <Text>You already have an account as <strong>{existingUsername}</strong>.</Text>
          ) : (
            <FormControl isInvalid={inputState === 'error'}>
              <FormLabel>Username</FormLabel>
              <Text color="var(--commons-muted)" fontSize="sm" mb={3}>
                This name appears in all your Poa organizations.
              </Text>
              <InputGroup>
                <Input
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={inputUsername}
                  onChange={e => setInputUsername(e.target.value)}
                  isDisabled={isSubmitting}
                />
                <InputRightElement pointerEvents="none">
                  {inputState === 'checking' && <PulseLoader size="sm" color="var(--commons-link)" label="Checking availability" />}
                  {inputState === 'valid' && <Icon as={CheckIcon} color="green.700" />}
                  {inputState === 'error' && <Icon as={WarningIcon} color="red.700" />}
                </InputRightElement>
              </InputGroup>
              {inputState === 'error' ? (
                <FormErrorMessage>{validationState.error}</FormErrorMessage>
              ) : (
                <FormHelperText aria-live="polite" color="var(--commons-muted)">
                  {inputState === 'valid' ? `${finalUsername} is available.` : 'Use 3–32 letters, numbers or underscores.'}
                </FormHelperText>
              )}
            </FormControl>
          )}
        </ModalBody>
        <ModalFooter gap={3} borderTop="1px solid var(--commons-line)">
          {existingUsername ? (
            <Button {...commonsPrimaryProps} type="button" onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="ghost" type="button" onClick={onClose} isDisabled={isSubmitting}>Cancel</Button>
              {existingError || availabilityFailed ? (
                <Button {...commonsPrimaryProps} type="button" onClick={retry}>Try again</Button>
              ) : (
                <Button {...commonsPrimaryProps} type="submit" isLoading={isSubmitting}
                  loadingText="Creating…" isDisabled={!isReady || !userService || isSubmitting}>
                  Create account
                </Button>
              )}
            </>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
