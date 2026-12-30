// Sticky mobile header with the project drawer and inline view actions.

import { Box, Flex, HStack, Text, Icon } from '@chakra-ui/react';
import { ChevronDownIcon } from '@chakra-ui/icons';
import { FiLayers, FiBriefcase } from 'react-icons/fi';
import ViewSwitcher from './ViewSwitcher';

const MobileTopBar = ({ variant, projectName, onOpen, allowBoard, newTaskAction }) => {
  const isAllTasks = variant === 'allTasks';
  const isMyWork = variant === 'myWork';
  const isSystemView = isAllTasks || isMyWork;

  return (
    <Box
      bg="white"
      px={2}
      pt={3}
      pb={1}
      position="sticky"
      top={0}
      zIndex={5}
    >
      <Flex
        align="center"
        justify="space-between"
        gap={2}
        px={2}
        py={isSystemView ? 1 : 1.5}
        h={isSystemView ? "52px" : "44px"}
        w="100%"
      >
        {/* Left: context tap-target — opens the project switcher drawer */}
        <Flex
          as="button"
          type="button"
          onClick={onOpen}
          align="center"
          gap={2}
          flex="1"
          minW={0}
          h="100%"
          px={1}
          borderRadius="md"
          _hover={{ bg: 'gray.50' }}
          _active={{ bg: 'gray.100' }}
          aria-label={
            isMyWork
              ? 'Switch from My Work'
              : isAllTasks
              ? 'Switch from All Tasks'
              : `Switch project (${projectName || 'no project'})`
          }
        >
          <HStack spacing={1.5} minW={0} flex={1}>
            {isSystemView && <Icon as={isMyWork ? FiBriefcase : FiLayers} aria-hidden boxSize={4} flexShrink={0} />}
            <Text fontSize="md" fontWeight="600" noOfLines={1} textAlign="left">
              {isMyWork ? 'My Work' : isAllTasks ? 'All Tasks' : projectName || 'Select a project'}
            </Text>
          </HStack>
          <ChevronDownIcon boxSize={4} flexShrink={0} />
        </Flex>

        {/* Only projects need visible tabs on mobile. Keep the All Tasks
            switcher mounted so it still handles incoming Gantt links. */}
        {!isMyWork && (
          <Box flexShrink={0} display={isAllTasks ? 'none' : undefined}>
            <ViewSwitcher isMobile size="sm" allowBoard={allowBoard} />
          </Box>
        )}
        {newTaskAction}
      </Flex>
    </Box>
  );
};

export default MobileTopBar;
