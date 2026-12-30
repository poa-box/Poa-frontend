import { useAccount, useSwitchChain } from '@/context/WalletContext';
import React, { useState, useCallback, useRef } from 'react';
import {
  Box,
  Button,
  Image,
  Modal,
  ModalOverlay,
  ModalContent,
  ModalHeader,
  ModalFooter,
  ModalBody,
  ModalCloseButton,
  RadioGroup,
  Radio,
  Stack,
  Text,
  useToast,
  useDisclosure
} from '@chakra-ui/react';
import { commonsDialogProps, commonsPrimaryProps, commonsChoiceGroupStyles } from '@/components/shared/commonsDialog';
import { ArrowForwardIcon, CheckIcon } from '@chakra-ui/icons';

import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { learningActionStyle } from '@/components/eduHub/educationStyles';
import { useAuth } from '@/context/authState';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { getNetworkByChainId } from '@/config/networks';
import { assertTaskHostScope, taskHostScopeKey } from '@/lib/tasks/hostScope';
import { moduleRewardLabel } from '@/lib/tasks/educationForm';

const QuizModal = ({ executeWithNotification, module, isCompleted = false, primary = false }) => {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [selectedAnswerIndex, setSelectedAnswerIndex] = useState('');
  return (
    <>
      <Button
        size="sm"
        h="40px"
        px={2.5}
        borderRadius="lg"
        variant="ghost"
        color={isCompleted ? 'green.700' : 'var(--commons-link)'}
        rightIcon={isCompleted ? <CheckIcon boxSize={3} /> : <ArrowForwardIcon />}
        onClick={onOpen}
        isDisabled={isCompleted}
        _hover={{ bg: 'blue.50' }}
        _active={{ bg: 'blue.100' }}
        {...(primary && learningActionStyle)}
        _disabled={{ opacity: 1, cursor: 'default', borderColor: 'transparent' }}
      >
        {isCompleted ? 'Completed' : 'Take quiz'}
      </Button>

      {isOpen && (
        <QuizDialog
          executeWithNotification={executeWithNotification}
          module={module}
          onClose={onClose}
          selectedAnswerIndex={selectedAnswerIndex}
          setSelectedAnswerIndex={setSelectedAnswerIndex}
        />
      )}
    </>
  );
};

function QuizDialog({ executeWithNotification, module, onClose, selectedAnswerIndex, setSelectedAnswerIndex }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { educationHubAddress, orgId, subgraphUrl, orgChainId, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { education, runtimeError, retryRuntime } = useWeb3Services();
  const { isPasskeyUser, accountAddress, isAuthHydrated } = useAuth();
  const scope = { contract: educationHubAddress, orgId, endpoint: subgraphUrl, chainId: orgChainId,
    account: accountAddress, hydrated: isAuthHydrated, projectId: module.id };
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const { chain: connectedChain } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const toast = useToast();

  const submitHint = !isAuthHydrated
    ? 'Checking your account…'
    : !accountAddress
      ? 'Sign in to submit your answer.'
      : !education
        ? runtimeError ? 'Couldn’t load the quiz controls.' : 'Preparing your quiz…'
        : null;

  const handleSubmit = useCallback(async () => {
    if (selectedAnswerIndex === '' || !education || !isAuthHydrated || !accountAddress) return;
    const captured = { ...scopeRef.current };
    const assertCurrent = () => assertTaskHostScope(scopeRef.current, captured);
    setIsSubmitting(true);

    // Ensure EOA wallet is on the org's chain before transacting
    try {
      if (!isPasskeyUser && orgChainId && connectedChain?.id !== orgChainId) {
        const networkName = getNetworkByChainId(orgChainId)?.name || 'the correct network';
        toast({
          title: 'Switching network',
          description: `Switching to ${networkName}...`,
          status: 'info',
          duration: 3000,
        });
        await switchChainAsync({ chainId: orgChainId });
      }
    } catch (e) {
      toast({
        title: 'Network switch failed',
        description: 'Please switch to the correct network and try again.',
        status: 'error',
        duration: 5000,
      });
      setIsSubmitting(false);
      return;
    }

    const result = await executeWithNotification(
      () => education.completeModule(
        educationHubAddress,
        module.id,
        [parseInt(selectedAnswerIndex)],
        { assertCurrent }
      ),
      {
        pendingMessage: 'Submitting quiz answer...',
        successMessage: 'Quiz completed successfully!',
        errorMessage: 'Please choose an answer and try again.',
        refreshEvent: 'module:completed',
      }
    );

    if (!result.success) {
      // Check if it's an incorrect answer vs other error
      const errorMessage = result.error?.userMessage || '';
      if (errorMessage.includes('incorrect') || errorMessage.includes('wrong') || errorMessage.includes('InvalidAnswer')) {
        toast({
          title: "Incorrect Answer",
          description: "Please try again.",
          status: "error",
          duration: 5000,
          isClosable: true,
        });
      }
    }

    setIsSubmitting(false);
    if (result.success && taskHostScopeKey(scopeRef.current) === taskHostScopeKey(captured)) onClose();
  }, [selectedAnswerIndex, education, executeWithNotification, educationHubAddress, module.id, toast, onClose, isPasskeyUser, orgChainId, connectedChain, switchChainAsync, isAuthHydrated, accountAddress]);

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="lg"
      scrollBehavior="inside"
      isCentered
      closeOnOverlayClick={!isSubmitting}
      closeOnEsc={!isSubmitting}
    >
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent {...commonsDialogProps} overflow="hidden">
        <ModalHeader position="relative" bg="#f1edff" px={5} pr="115px" py={4} minH="70px">
          <Text>Take a quiz</Text>
          <Image src="/images/poa-graduate.webp" alt="" position="absolute" bottom={0} right="50px" width="68px" />
        </ModalHeader>
        <ModalCloseButton isDisabled={isSubmitting} />
        <ModalBody px={{ base: 4, md: 6 }} py={5}>
          <Text fontSize="sm" color="var(--commons-muted)">{module.name}</Text>
          <Text fontSize="sm" color="var(--commons-violet)" fontWeight="600" mb={5}>
            Completion reward · {moduleRewardLabel(module)} {tokenLabel}
          </Text>
          <Box as="fieldset" minW={0} border="0" p={0} m={0}>
            <Text as="legend" fontSize="lg" fontWeight="600" lineHeight="1.5" mb={2} overflowWrap="anywhere">
              {module.question}
            </Text>
            <Text fontSize="sm" color="var(--commons-muted)" mb={5}>Choose one answer.</Text>
            <RadioGroup sx={commonsChoiceGroupStyles} aria-label="Choose one answer" onChange={setSelectedAnswerIndex} value={selectedAnswerIndex} isDisabled={isSubmitting}>
              <Stack direction="column" spacing={2}>
                {module.answers?.map((answerObj) => (
                  <Radio key={answerObj.index} spacing={3} value={String(answerObj.index)}>
                    <Text as="span" fontSize="sm" lineHeight="1.5">{answerObj.answer}</Text>
                  </Radio>
                ))}
              </Stack>
            </RadioGroup>
          </Box>
          {submitHint && (
            <Text role="status" fontSize="sm" color="var(--commons-ink)" mt={4}>
              {submitHint}
              {accountAddress && isAuthHydrated && runtimeError && retryRuntime && (
                <Button variant="link" ml={2} color="var(--commons-violet)" onClick={retryRuntime}>Try again</Button>
              )}
            </Text>
          )}
        </ModalBody>

        <ModalFooter px={{ base: 4, md: 6 }} py={4} borderTop="1px solid var(--commons-line)" gap={2} flexWrap="wrap">
          <Button variant="ghost" fontSize="sm" px={2} onClick={onClose} isDisabled={isSubmitting}>
            Back to learning
          </Button>
          <Button
            {...commonsPrimaryProps}
            fontSize="sm"
            onClick={handleSubmit}
            isLoading={isSubmitting}
            loadingText="Submitting"
            isDisabled={!!submitHint || selectedAnswerIndex === ''}
          >
            Submit answer
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}

export default QuizModal;
