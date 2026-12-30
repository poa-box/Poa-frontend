import { Flex, Heading, IconButton, Text, Tooltip } from '@chakra-ui/react';
import { FiSidebar } from 'react-icons/fi';
import { taskInset } from '@/components/TaskManager/styles/taskBoardStyles';

// The project, My Work and All Tasks views share the same desktop controls.
// On phones the project picker and view controls live in MobileTopBar.
export default function TaskViewHeader({ title, subtitle, info, sidebarVisible, toggleSidebar, children }) {
  return (
    <Flex as="header" align="center" justify="space-between" w="full" gap={3}
      bg="#eee9fc" minH="68px" px={taskInset} py={3} flexShrink={0}>
      <Flex align="center" minW={0} gap={2}>
        {!sidebarVisible && (
          <Tooltip label="Show projects sidebar" placement="right" hasArrow>
            <IconButton aria-label="Show projects sidebar" icon={<FiSidebar size={17} />}
              size="sm" variant="ghost" onClick={toggleSidebar} />
          </Tooltip>
        )}
        <Heading as="h1" minW={0} noOfLines={2} overflowWrap="anywhere" title={title}
          fontFamily="var(--commons-heading)" fontSize={{ md: 'xl', lg: '3xl' }} letterSpacing="-0.04em">
          {title}
        </Heading>
        {info}
        {subtitle && (
          <Text fontSize="sm" minW={0} color="var(--commons-muted)" title={subtitle} isTruncated>
            {subtitle}
          </Text>
        )}
      </Flex>
      <Flex align="center" flexShrink={0} gap={2}>{children}</Flex>
    </Flex>
  );
}
