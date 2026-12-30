import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import React, { useEffect, useRef } from 'react';
import {
  Box, Button, Center, Flex, Heading, HStack, Icon, Image, Link, SimpleGrid,
  Tab, TabList, TabPanel, TabPanels, Tabs, Text, VisuallyHidden, useDisclosure,
} from '@chakra-ui/react';
import { FiArrowRight, FiArrowUpRight, FiBookOpen, FiCheck, FiPlus } from 'react-icons/fi';
import { useRouter } from 'next/router';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import CommunityLoadingState from '@/components/shared/CommunityLoadingState';
import { educationCardStyle, learningActionStyle } from '@/components/eduHub/educationStyles';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import { usePOContext } from '@/context/POContext';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { useUserContext } from '@/context/UserContext';
import NextLink from 'next/link';
import { accountEntryUrl } from '@/lib/navigation/accountReturn';
import { useOrgName } from '@/hooks/useOrgName';
import { useEducationCreateGate } from '@/hooks/useEducationCreateGate';
import { useTour } from '@/features/tour';
import CreateModuleModal from '@/components/eduHub/CreateModuleModal';
import QuizModal from '@/components/eduHub/QuizModal';
import { quizReadiness } from '@/lib/education/quizReadiness';
import { hasValidModuleReward, moduleResourceHref, moduleRewardLabel } from '@/lib/tasks/educationForm';

function ModuleCard({ executeWithNotification, module, number, isCompleted, tokenLabel, onRetry, retrying, linkTarget }) {
  const readiness = quizReadiness(module, isCompleted);
  const resourceHref = moduleResourceHref(module.link);
  const hasActions = !isCompleted || !!resourceHref;

  return (
    <Flex as="article" {...educationCardStyle} direction="column" p={{ base: 4, md: 7 }} minW={0}>
      <Flex justify="space-between" align="center" gap={2} mb={4} wrap="wrap">
        <HStack spacing={2} fontSize="sm" color="var(--commons-muted)" fontWeight="600">
          <Icon as={FiBookOpen} aria-hidden />
          <Text>Module {String(number).padStart(2, '0')}</Text>
        </HStack>
        {isCompleted && (
          <HStack spacing={1} color="green.700" fontSize="sm">
            <Icon as={FiCheck} aria-hidden />
            <Text>Completed</Text>
          </HStack>
        )}
        <Text color="var(--commons-violet)" fontFamily="var(--commons-mono)" fontSize="sm" overflowWrap="anywhere">
          <VisuallyHidden>Reward </VisuallyHidden>
          {moduleRewardLabel(module)} {tokenLabel}
        </Text>
      </Flex>
      <Heading as="h2" ref={linkTarget} tabIndex={linkTarget ? -1 : undefined} scrollMarginTop="100px"
        fontFamily="var(--commons-heading)" fontSize={{ base: '2xl', lg: '3xl' }} lineHeight="1.25"
        letterSpacing="-0.04em" overflowWrap="anywhere">{module.name}</Heading>
      {(module.isIndexing || module.description) && (
        <Text color="var(--commons-muted)" fontSize={{ base: 'sm', md: 'md' }} lineHeight="1.55" mt={2} overflowWrap="anywhere">
          {module.isIndexing
            ? 'This module is getting ready. Its learning material will be available shortly.'
            : module.description}
        </Text>
      )}
      {hasActions && (
        <Flex align="center" gap={2} wrap="wrap" mt={6} pt={5}
          borderTop="1px solid" borderColor="var(--commons-line)">
          {resourceHref && readiness !== 'indexing' && (
            <Button
              as="a" href={resourceHref} target="_blank" rel="noopener noreferrer"
              aria-label={`${isCompleted ? 'Read again' : 'Start reading'} — ${module.name} (opens in a new tab)`}
              size="sm" h="40px" px={isCompleted ? 2 : 4} borderRadius="lg" rightIcon={<FiArrowUpRight />}
              {...(isCompleted
                ? { variant: 'ghost', color: 'var(--commons-link)', ml: -2, _hover: { bg: 'blue.50' } }
                : learningActionStyle)}
            >
              {isCompleted ? 'Read again' : 'Start reading'}
            </Button>
          )}
          {readiness === 'completed' ? null : readiness === 'unavailable' ? (
            <Box><Text fontSize="xs" color="var(--commons-muted)" mb={2}>Quiz unavailable</Text>
              {onRetry && (
                <Button size="sm" h="40px" variant="outline" color="var(--commons-link)" borderColor="currentColor"
                  _hover={{ bg: 'blue.50' }} onClick={onRetry} isLoading={retrying}>
                  Retry learning material
                </Button>
              )}
            </Box>
          ) : readiness === 'loading' || readiness === 'indexing' ? (
            <Text role="status" fontSize="sm" color="var(--commons-muted)" py={2}>
              {readiness === 'indexing' ? 'Preparing module' : 'Preparing quiz'}
            </Text>
          ) : <QuizModal executeWithNotification={executeWithNotification} module={module} primary={!resourceHref} />}
        </Flex>
      )}
    </Flex>
  );
}

export default function EducationHub() {
  const { poContextLoading, orgStatus, educationModules, educationModulesRead, educationHubEnabled, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { completedModules, completedModulesRead, isAccountReady, userDataLoading, address } = useUserContext();
  const signedOut = address === null && isAccountReady !== false && !userDataLoading;
  const libraryPending = !educationModulesRead?.complete || !Array.isArray(educationModules);
  const accountPending = !isAccountReady || !address || userDataLoading || libraryPending ||
    !completedModulesRead?.complete || !Array.isArray(completedModules);
  const readError = educationModulesRead?.error || completedModulesRead?.error;
  const retrying = educationModulesRead?.loading || completedModulesRead?.loading;
  // Indexed refresh runs after the dialog closes, so its owner stays mounted.
  const { executeWithNotification } = useTransactionWithNotification();
  const { canCreateModule } = useEducationCreateGate();
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { isActive: isTourActive } = useTour();
  const router = useRouter();
  const userDAO = useOrgName();
  const orgGate = useOrgGate();
  const allTab = useRef(null);

  useEffect(() => {
    if (orgStatus !== 'ready') return;
    if (!poContextLoading && !educationHubEnabled && userDAO && !isTourActive) {
      router.replace(`/dashboard/?org=${encodeURIComponent(userDAO)}`);
    }
  }, [orgStatus, poContextLoading, educationHubEnabled, userDAO, isTourActive, router]);

  const completedIds = new Set((completedModules || []).map((module) => String(module.moduleId)));
  const modules = (educationModules || []).map((module, index) => ({
    module,
    number: index + 1,
    isCompleted: completedIds.has(String(module.moduleId)),
  }));
  const totalCount = modules.length;
  const multiple = totalCount > 1;
  const completed = modules.filter(({ isCompleted }) => isCompleted);
  const hasRewards = modules.some(({ module }) => hasValidModuleReward(moduleRewardLabel(module)));
  const progressText = `${completed.length} of ${totalCount} completed`;
  const sortedModules = [...modules].sort((a, b) => Number(a.isCompleted) - Number(b.isCompleted));
  const filters = [
    { id: 'all', label: 'All modules', items: sortedModules },
    { id: 'to-learn', label: 'To learn', items: modules.filter((module) => !module.isCompleted) },
    { id: 'completed', label: 'Completed', items: completed },
  ];

  const progressUnavailable = signedOut || accountPending;
  const filterIndex = progressUnavailable ? 0 : Math.max(0, filters.findIndex(({ id }) => id === router.query?.filter));
  const setFilterIndex = (index) => {
    const filter = filters[index];
    if (!router.isReady || !filter || index === filterIndex || progressUnavailable) return;
    const query = { ...router.query };
    delete query.module;
    if (index === 0) delete query.filter;
    else query.filter = filter.id;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };

  // Dashboard links can point to a specific module, including one below the fold.
  // Don't jump back to it when a background refresh updates the learner's history.
  const requestedModule = router.query?.module;
  const targetId = typeof requestedModule === 'string' && requestedModule
    ? filters[filterIndex].items.find(({ module }) =>
      module.id === requestedModule || (module.moduleId != null && String(module.moduleId) === requestedModule))?.module.id
    : null;
  const linkedHeading = useRef(null);
  useEffect(() => {
    if (poContextLoading || !targetId || !linkedHeading.current) return;
    linkedHeading.current.focus({ preventScroll: true });
    linkedHeading.current.scrollIntoView({ block: 'start' });
  }, [poContextLoading, targetId]);

  if (orgGate) return orgGate;

  // With a longer library the progress bar sits next to the filters on desktop
  // and above the list on phones, so it never falls beneath dozens of modules.
  const progress = (
    <Box as="aside" gridArea="progress" aria-label="Your progress" alignSelf={multiple ? 'center' : 'start'}
      minW={multiple ? { md: '210px' } : 0}>
      {!multiple && (
        <Heading as="h2" fontFamily="var(--commons-heading)" fontSize={{ base: 'xl', md: '1.45rem' }}
          letterSpacing="-0.035em" lineHeight="1.25" py={3} borderBottom="1px solid"
          borderColor="var(--commons-line)" mb={3}>
          Your progress
        </Heading>
      )}
      {progressUnavailable ? (
        <Box role="status" color="var(--commons-muted)" fontSize={multiple ? 'sm' : 'md'}>
          {signedOut ? (
            <Link as={NextLink} href={accountEntryUrl(userDAO, router.asPath)}
              fontWeight="600" color="var(--commons-link)" display="inline-flex" alignItems="center" gap={2}>
              Sign in to see progress <FiArrowRight aria-hidden />
            </Link>
          ) : 'Progress pending'}
        </Box>
      ) : (
        <>
          <Text fontSize={multiple ? 'sm' : 'md'} fontWeight="600" mb={2}>{progressText}</Text>
          <Box role="progressbar" aria-label="Your learning progress" aria-valuetext={progressText}
            aria-valuemin={0} aria-valuemax={totalCount} aria-valuenow={completed.length}
            h="7px" bg="#eee9fc" borderRadius="full">
            <Box h="full" w={`${totalCount ? 100 * completed.length / totalCount : 0}%`} bg="var(--commons-violet)" borderRadius="full" />
          </Box>
        </>
      )}
    </Box>
  );

  return (
    <Box minH="100vh" bg="white">
      <Navbar />
      {poContextLoading ? (
        <Center minH="70vh" color="gray.800"><CommunityLoadingState label="Loading your learning space…" /></Center>
      ) : (
        <Box as="main" className="poa-commons" color="var(--commons-ink)" maxW="1440px" mx="auto"
          px={{ base: 5, md: '4.6vw' }} pt={{ base: 6, md: 8 }} pb={12} data-tour="education-hub-content">
          <Flex as="header" mb={6} align="center" position="relative" bg="#eee9fc" borderRadius="14px"
            minH={{ base: '122px', md: '134px' }} py={5} pl={{ base: 4, md: 8 }}
            pr={{ base: '29%', md: '26%' }} gap={4} wrap="wrap">
            <Box flex="1 1 300px" minW={0}>
              <Heading as="h1" fontFamily="var(--commons-heading)" fontSize={{ base: '1.6rem', md: '2.35rem' }}
                letterSpacing="-0.045em">Learn & Earn</Heading>
              {totalCount > 0 && (
                <Text mt={2} fontSize={{ base: 'sm', md: 'md' }} overflowWrap="anywhere">
                  {hasRewards ? `Earn ${tokenLabel} by passing a module’s quiz.` : 'Pass the quiz to complete each module.'}
                </Text>
              )}
            </Box>
            {canCreateModule && (
              <Button leftIcon={<FiPlus />} onClick={onOpen} size="sm" h="40px" {...learningActionStyle}>
                Add module
              </Button>
            )}
            <Image src="/images/poa-graduate.webp" alt="" position="absolute" bottom={0}
              right={{ base: '2%', md: '6%' }} w={{ base: '26%', md: '18%' }} maxW="124px" />
          </Flex>
          {(readError || educationModulesRead?.contentUnavailable) && (
            <Flex role="status" align="center" justify="space-between" gap={4} mb={5}>
              <Text color="var(--commons-muted)" fontSize="sm">{readError ? 'Some learning data is unavailable. Try again to refresh your library and progress.' : 'Some learning material is unavailable. Please try again.'}</Text>
              <Button size="sm" isLoading={retrying} isDisabled={retrying} loadingText="Trying again" onClick={() => {
                void educationModulesRead?.refetch();
                void completedModulesRead?.refetch();
              }}>Try again</Button>
            </Flex>
          )}
          {totalCount === 0 && libraryPending ? (
            <Center py={12}><Text color="var(--commons-muted)">{educationModulesRead?.loading ? 'Loading the learning library…' : 'The learning library is unavailable. Please try again.'}</Text></Center>
          ) : totalCount === 0 ? (
            <Box {...educationCardStyle} textAlign="center" p={6}>
              <Text>No learning modules yet.</Text>
            </Box>
          ) : (
            <Tabs index={filterIndex} onChange={setFilterIndex} variant="unstyled" isLazy
              display="grid" columnGap={{ md: '5vw' }} rowGap={multiple ? 3 : 5}
              gridTemplateColumns={{
                base: 'minmax(0, 1fr)',
                md: multiple ? 'minmax(0, 1fr) auto' : 'minmax(0, 1.55fr) minmax(0, 1fr)',
              }}
              gridTemplateAreas={{
                base: multiple ? '"progress" "filters" "modules"' : '"filters" "modules" "progress"',
                md: multiple ? '"filters progress" "modules modules"' : '"filters progress" "modules progress"',
              }}>
              {multiple && progress}
              <TabList gridArea="filters" gap={{ base: 3, md: 5 }} borderBottom="1px solid" borderColor="var(--commons-line)" aria-label="Filter learning modules" flexWrap="wrap">
                {filters.map((filter) => (
                  <Tab
                    key={filter.id}
                    ref={filter.id === 'all' ? allTab : undefined}
                    isDisabled={progressUnavailable && filter.id !== 'all'}
                    fontSize={{ base: '0.8125rem', md: 'sm' }} px={0} py={3} minH="52px"
                    fontWeight="600" color="var(--commons-muted)" borderBottom="3px solid transparent"
                    _disabled={{ opacity: 1, cursor: 'not-allowed', color: 'var(--commons-muted)' }}
                    _focusVisible={{ outline: '2px solid', outlineColor: 'var(--commons-link)', outlineOffset: '2px' }}
                    _selected={{ color: 'var(--commons-link)', borderColor: 'currentColor' }}
                    _hover={{ textDecoration: 'underline', textUnderlineOffset: '4px' }}
                  >
                    {filter.label}
                    <Text as="span" ml={{ base: 1.5, md: 2 }} fontSize="xs">
                      {libraryPending || (progressUnavailable && filter.id !== 'all') ? '—' : filter.items.length}
                    </Text>
                  </Tab>
                ))}
              </TabList>
              <TabPanels gridArea="modules">
                {filters.map((filter) => (
                  <TabPanel key={filter.id} p={0}>
                    {filter.items.length ? (
                      <SimpleGrid columns={{ base: 1, lg: multiple ? 2 : 1 }} spacing={4}>
                        {filter.items.map(({ module, number, isCompleted }) => (
                          <ModuleCard
                            executeWithNotification={executeWithNotification}
                            key={module.id}
                            linkTarget={targetId && module.id === targetId ? linkedHeading : undefined}
                            module={module}
                            number={number}
                            isCompleted={isCompleted}
                            tokenLabel={tokenLabel}
                            onRetry={educationModulesRead?.refetch}
                            retrying={educationModulesRead?.loading}
                          />
                        ))}
                      </SimpleGrid>
                    ) : progressUnavailable ? null : (
                      <Box {...educationCardStyle} textAlign="center" px={6} py={12}>
                        <Text>{filter.id === 'completed' ? 'No completed modules yet.' : 'You’ve completed every module.'}</Text>
                        <Button size="sm" variant="link" color="var(--commons-link)" mt={4} onClick={() => { setFilterIndex(0); allTab.current?.focus(); }}>Browse all modules</Button>
                      </Box>
                    )}
                  </TabPanel>
                ))}
              </TabPanels>
              {!multiple && progress}
            </Tabs>
          )}
          {canCreateModule && <CreateModuleModal executeWithNotification={executeWithNotification} isOpen={isOpen} onClose={onClose} />}
        </Box>
      )}
    </Box>
  );
}
