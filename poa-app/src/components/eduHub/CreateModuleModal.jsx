import { useAccount, useSwitchChain } from '@/context/WalletContext';
import React, { useRef, useState } from 'react';
import {
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Grid,
  Image,
  Input,
  InputGroup,
  InputRightAddon,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Radio,
  RadioGroup,
  Stack,
  Text,
  Textarea,
  VisuallyHidden,
  useToast,
} from '@chakra-ui/react';
import { commonsDialogProps, commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { getNetworkByChainId } from '@/config/networks';
import { hasValidModuleReward, moduleResourceHref, prepareModuleForm } from '@/lib/tasks/educationForm';
import { assertTaskHostScope } from '@/lib/tasks/hostScope';

const labelStyle = {
  fontSize: 'sm',
  fontWeight: '500',
  color: 'var(--commons-ink)',
  mb: 2,
};

export default function CreateModuleModal({ isOpen, onClose, executeWithNotification }) {
  // Keep a cancelled draft, without loading signing services while browsing lessons.
  const draft = {
    moduleTitle: useState(''),
    moduleDescription: useState(''),
    moduleLink: useState(''),
    moduleQuestion: useState(''),
    payout: useState(''),
    answers: useState(['', '', '', '']),
    correctAnswerIndex: useState(null),
  };
  return isOpen ? <CreateModuleForm executeWithNotification={executeWithNotification} draft={draft} onClose={onClose} /> : null;
}

function CreateModuleForm({ draft, onClose, executeWithNotification }) {
  const { educationHubAddress, orgId, subgraphUrl, orgChainId, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { education, runtimeError, retryRuntime } = useWeb3Services();
  const { isPasskeyUser, accountAddress, isAuthHydrated } = useAuth();
  const scope = { contract: educationHubAddress, orgId, endpoint: subgraphUrl, chainId: orgChainId,
    account: accountAddress, hydrated: isAuthHydrated };
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const { chain: connectedChain } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const toast = useToast();
  const titleRef = useRef(null);
  const submittingRef = useRef(false);
  const [moduleTitle, setModuleTitle] = draft.moduleTitle;
  const [moduleDescription, setModuleDescription] = draft.moduleDescription;
  const [moduleLink, setModuleLink] = draft.moduleLink;
  const [moduleQuestion, setModuleQuestion] = draft.moduleQuestion;
  const [payout, setPayout] = draft.payout;
  const [answers, setAnswers] = draft.answers;
  const [correctAnswerIndex, setCorrectAnswerIndex] = draft.correctAnswerIndex;
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  const errors = {
    title: !moduleTitle.trim(),
    description: !moduleDescription.trim(),
    link: Boolean(moduleLink.trim()) && !moduleResourceHref(moduleLink),
    question: !moduleQuestion.trim(),
    payout: !hasValidModuleReward(payout),
    answers: answers.some((answer) => !answer.trim()),
    correctAnswer: !Number.isInteger(correctAnswerIndex)
      || correctAnswerIndex < 0
      || correctAnswerIndex >= answers.length,
  };

  const closeModal = () => {
    if (!submittingRef.current) onClose();
  };

  const handleCreate = async (event) => {
    event.preventDefault();
    if (submittingRef.current || !education || !educationHubAddress || !isAuthHydrated || !accountAddress) return;
    setShowErrors(true);
    if (Object.values(errors).some(Boolean)) {
      const [fieldName] = [
        ['module-title', errors.title],
        ['module-description', errors.description],
        ['module-link', errors.link],
        ['module-payout', errors.payout],
        ['module-question', errors.question],
        ...answers.map((answer, index) => [`module-answer-${index}`, !answer.trim()]),
        ['module-correct-answer', errors.correctAnswer],
      ].find(([, isInvalid]) => isInvalid);
      const field = event.currentTarget.querySelector(`[name="${fieldName}"]`);
      // Let inline errors render before bringing the first field into view.
      requestAnimationFrame(() => {
        field?.focus({ preventScroll: true });
        (field?.closest('label') || field)?.scrollIntoView({ block: 'nearest' });
      });
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    const captured = { ...scopeRef.current };
    const assertCurrent = () => assertTaskHostScope(scopeRef.current, captured);

    try {
      // EOA transactions must use the organization's network; passkeys route
      // through the smart-account service automatically.
      if (!isPasskeyUser && orgChainId && connectedChain?.id !== orgChainId) {
        const networkName = getNetworkByChainId(orgChainId)?.name || 'the correct network';
        toast({
          title: 'Switching network',
          description: `Switching to ${networkName}...`,
          status: 'info',
          duration: 3000,
        });
        try {
          await switchChainAsync({ chainId: orgChainId });
        } catch {
          toast({
            title: 'Network switch failed',
            description: 'Please switch to the correct network and try again.',
            status: 'error',
            duration: 5000,
          });
          return;
        }
      }

      assertCurrent();
      const formData = prepareModuleForm({ title: moduleTitle, description: moduleDescription, link: moduleLink,
        question: moduleQuestion, answers, correctAnswerIndex, payout });

      const result = await executeWithNotification(
        () => education.createModule(educationHubAddress, formData, { assertCurrent }),
        {
          pendingMessage: 'Creating education module...',
          successMessage: 'Module created successfully!',
          errorMessage: 'Please check the module details and try again.',
          refreshEvent: 'module:created',
        }
      );

      assertCurrent();
      if (result?.success) {
        setModuleTitle('');
        setModuleDescription('');
        setModuleLink('');
        setModuleQuestion('');
        setPayout('');
        setAnswers(['', '', '', '']);
        setCorrectAnswerIndex(null);
        setShowErrors(false);
        onClose();
      }
    } catch {
      toast({ title: 'Module could not be created', description: 'Reopen the module form and try again.', status: 'error' });
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={closeModal}
      initialFocusRef={titleRef}
      scrollBehavior="inside"
      closeOnOverlayClick={!isSubmitting}
      closeOnEsc={!isSubmitting}
      isCentered
    >
      <ModalOverlay bg="rgba(15,21,40,.42)" />
      <ModalContent
        as="form"
        onSubmit={handleCreate}
        noValidate
        maxW="760px"
        {...commonsDialogProps}
        overflow="hidden"
      >
        <ModalHeader bg="#f1edff" position="relative" pr="120px" py={5} flexShrink={0}>
          Create a module
          <Image src="/images/poa-graduate.webp" alt="" position="absolute" bottom={0} right="52px" width="64px" />
        </ModalHeader>
        <ModalCloseButton top={3} right={3} isDisabled={isSubmitting} />

        <ModalBody px={{ base: 5, md: 8 }} py={0} minH={0}>
          <Grid
            templateColumns={{ base: '1fr', md: '1fr 1fr' }}
            gap={{ base: 7, md: 8 }}
            borderTop="1px solid"
            borderColor="var(--commons-line)"
            pt={6}
            pb={7}
          >
            <Stack spacing={4}>
              <Text as="h3" fontFamily="var(--commons-heading)" fontWeight="650" fontSize="lg">Module details</Text>
              <FormControl isRequired isInvalid={showErrors && errors.title} isDisabled={isSubmitting}>
                <FormLabel {...labelStyle}>Title</FormLabel>
                <Input ref={titleRef} name="module-title" placeholder="Give your module a clear title" value={moduleTitle} onChange={(event) => setModuleTitle(event.target.value)} />
                <FormErrorMessage>Add a title.</FormErrorMessage>
              </FormControl>
              <FormControl isRequired isInvalid={showErrors && errors.description} isDisabled={isSubmitting}>
                <FormLabel {...labelStyle}>Description</FormLabel>
                <Textarea name="module-description" rows={3} resize="vertical" minH="96px" placeholder="What will people learn?" value={moduleDescription} onChange={(event) => setModuleDescription(event.target.value)} />
                <FormErrorMessage>Add a short description.</FormErrorMessage>
              </FormControl>
              <FormControl isInvalid={showErrors && errors.link} isDisabled={isSubmitting}>
                <FormLabel {...labelStyle}>Resource link <Text as="span" fontWeight="400" color="var(--commons-muted)">(optional)</Text></FormLabel>
                <Input name="module-link" type="url" placeholder="https://" value={moduleLink} onChange={(event) => setModuleLink(event.target.value)} />
                <FormErrorMessage>Use a full http:// or https:// link.</FormErrorMessage>
              </FormControl>
              <FormControl isRequired isInvalid={showErrors && errors.payout} isDisabled={isSubmitting}>
                <FormLabel {...labelStyle}>Completion reward</FormLabel>
                <InputGroup>
                  <Input name="module-payout" type="number" inputMode="decimal" min="0" step="any" minW={0} h="auto" minH={10} placeholder="0" value={payout} onChange={(event) => setPayout(event.target.value)} />
                  <InputRightAddon maxW="45%" h="auto" minH={10} py={2} px={3} bg="#f3f5fa" borderColor="#798398" fontSize="sm" color="var(--commons-muted)">
                    <Text noOfLines={2} whiteSpace="normal" overflowWrap="anywhere" title={tokenLabel}>{tokenLabel}</Text>
                  </InputRightAddon>
                </InputGroup>
                <FormErrorMessage>Enter a reward greater than zero.</FormErrorMessage>
                <FormHelperText fontSize="xs" color="var(--commons-muted)">Earned when someone answers correctly.</FormHelperText>
              </FormControl>
            </Stack>

            <Stack spacing={4} borderLeftWidth={{ base: 0, md: '1px' }} borderColor="var(--commons-line)" pl={{ md: 8 }}>
              <Text as="h3" fontFamily="var(--commons-heading)" fontWeight="650" fontSize="lg">Knowledge check</Text>
              <FormControl isRequired isInvalid={showErrors && errors.question} isDisabled={isSubmitting}>
                <FormLabel {...labelStyle}>Question</FormLabel>
                <Textarea name="module-question" rows={3} resize="vertical" minH="96px" placeholder="Ask one question about the resource" value={moduleQuestion} onChange={(event) => setModuleQuestion(event.target.value)} />
                <FormErrorMessage>Add a question.</FormErrorMessage>
              </FormControl>
              <FormControl as="fieldset" isRequired isInvalid={showErrors && (errors.answers || errors.correctAnswer)} isDisabled={isSubmitting}>
                <FormLabel as="legend" {...labelStyle}>Answers</FormLabel>
                <Text id="module-answer-help" fontSize="xs" color="var(--commons-muted)" mb={3}>
                  Add four options. Select the correct answer.
                </Text>
                <RadioGroup
                  name="module-correct-answer"
                  value={correctAnswerIndex === null ? '' : String(correctAnswerIndex)}
                  onChange={(value) => setCorrectAnswerIndex(Number(value))}
                  aria-label="Correct answer"
                  aria-describedby="module-answer-help"
                >
                  <Stack spacing={2}>
                    {answers.map((answer, index) => {
                      const letter = String.fromCharCode(65 + index);
                      const isSelected = correctAnswerIndex === index;
                      return (
                        <Flex
                          key={index}
                          align="center"
                          gap={3}
                          px={3}
                          minH="46px"
                          border="1px solid"
                          borderColor={isSelected ? 'var(--commons-violet)' : '#798398'}
                          bg={isSelected ? '#f4f0ff' : 'white'}
                          borderRadius="lg"
                          sx={{ '& .chakra-input': { bg: 'transparent', _focusVisible: { boxShadow: 'none' } } }}
                          _focusWithin={{ borderColor: 'purple.400', boxShadow: '0 0 0 1px var(--chakra-colors-purple-400)' }}
                        >
                          <Radio id={`module-correct-answer-${index}`} value={String(index)} colorScheme="purple" borderColor="#798398" isDisabled={isSubmitting}>
                            <Text as="span" aria-hidden="true" fontSize="xs" color={isSelected ? 'var(--commons-violet)' : 'var(--commons-muted)'}>{letter}</Text>
                            <VisuallyHidden>Mark answer {letter} as correct</VisuallyHidden>
                          </Radio>
                          <Input
                            id={`module-answer-${index}`}
                            name={`module-answer-${index}`}
                            variant="unstyled"
                            fontSize="sm"
                            minW={0}
                            py={3}
                            placeholder={`Answer ${letter}`}
                            _placeholder={{ color: 'var(--commons-muted)' }}
                            aria-label={`Answer ${letter}`}
                            aria-invalid={showErrors && !answer.trim()}
                            value={answer}
                            isDisabled={isSubmitting}
                            onChange={(event) => setAnswers((current) => current.map((item, itemIndex) => itemIndex === index ? event.target.value : item))}
                          />
                        </Flex>
                      );
                    })}
                  </Stack>
                </RadioGroup>
                <FormErrorMessage>
                  {errors.answers ? 'Fill in all four answers.' : 'Select the correct answer.'}
                </FormErrorMessage>
              </FormControl>
            </Stack>
          </Grid>
          {!education && isAuthHydrated && accountAddress && (
            <Text role="status" fontSize="sm" mt={3}>
              {runtimeError ? 'Couldn’t load the module controls.' : 'Preparing your module…'}
              {runtimeError && retryRuntime && (
                <Button variant="link" ml={2} color="var(--commons-violet)" onClick={retryRuntime}>Try again</Button>
              )}
            </Text>
          )}
        </ModalBody>

        <ModalFooter gap={3} px={{ base: 5, md: 8 }} py={5} bg="#f6f7fb" borderTop="1px solid" borderColor="var(--commons-line)" flexShrink={0}>
          <Button variant="ghost" color="var(--commons-muted)" onClick={closeModal} isDisabled={isSubmitting} fontSize="sm">Cancel</Button>
          <Button
            type="submit"
            {...commonsPrimaryProps}
            px={5}
            fontSize="sm"
            isLoading={isSubmitting}
            loadingText="Creating module"
            isDisabled={!education || !educationHubAddress || !isAuthHydrated || !accountAddress}
          >
            Create module
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
