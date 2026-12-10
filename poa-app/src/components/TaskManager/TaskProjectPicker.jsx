import { useRef } from 'react';
import {
  Button, Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalFooter,
  Text, VStack, useDisclosure, useToast,
} from '@chakra-ui/react';
import { AddIcon, ChevronRightIcon } from '@chakra-ui/icons';

export default function TaskProjectPicker({ eligible, hasUnknown, onSelectProject }) {
  const chooser = useDisclosure();
  const trigger = useRef(null);
  const firstOption = useRef(null);
  const toast = useToast();

  const chooseProject = (projectId) => {
    chooser.onClose();
    onSelectProject(projectId).catch(() => toast({
      title: 'Could not open the project. Please try again.',
      status: 'error',
    }));
  };

  const needsChooser = eligible.length > 1 || hasUnknown;

  return (
    <>
      <Button
        ref={trigger}
        size="sm"
        minH={{ base: '44px', md: '36px' }}
        px={{ base: 2.5, md: 3 }}
        flexShrink={0}
        leftIcon={<AddIcon boxSize={2.5} />}
        iconSpacing={1.5}
        bg={{ base: 'purple.100', md: 'purple.900' }}
        color={{ base: 'purple.900', md: 'purple.50' }}
        fontWeight="semibold"
        _hover={{ bg: { base: 'purple.200', md: 'purple.800' } }}
        _active={{ bg: { base: 'purple.300', md: 'purple.700' } }}
        _focusVisible={{ outline: '2px solid', outlineColor: { base: 'purple.200', md: 'purple.900' }, outlineOffset: '2px' }}
        aria-haspopup={needsChooser ? 'dialog' : undefined}
        aria-expanded={needsChooser || chooser.isOpen ? chooser.isOpen : undefined}
        onClick={() => needsChooser ? chooser.onOpen() : chooseProject(eligible[0].id)}
      >
        New task
      </Button>
      <Modal
        isOpen={chooser.isOpen}
        onClose={chooser.onClose}
        initialFocusRef={firstOption}
        finalFocusRef={trigger}
        isCentered
        scrollBehavior="inside"
      >
        <ModalOverlay bg="blackAlpha.700" />
        <ModalContent mx={4} maxW="24rem" bg="gray.900" color="white" border="1px solid"
          borderColor="whiteAlpha.200" borderRadius="xl" boxShadow="dark-lg">
          <ModalHeader fontSize="lg" pb={3}>Choose a project</ModalHeader>
          <ModalBody pt={0} pb={0}>
            <VStack align="stretch" spacing={1.5}>
              {eligible.map((project, index) => (
                <Button
                  key={project.id}
                  ref={index === 0 ? firstOption : undefined}
                  onClick={() => chooseProject(project.id)}
                  justifyContent="space-between"
                  minH="44px"
                  h="auto"
                  py={2}
                  px={3}
                  bg="whiteAlpha.100"
                  color="white"
                  _hover={{ bg: 'whiteAlpha.200' }}
                  _active={{ bg: 'whiteAlpha.300' }}
                  _focusVisible={{ boxShadow: 'inset 0 0 0 2px var(--chakra-colors-purple-300)' }}
                  rightIcon={<ChevronRightIcon color="purple.200" boxSize={5} />}
                >
                  <Text as="span" whiteSpace="normal" overflowWrap="anywhere" minW={0} textAlign="left">
                    {project.name || project.title || project.id}
                  </Text>
                </Button>
              ))}
            </VStack>
          </ModalBody>
          <ModalFooter py={3}>
            <Button variant="ghost" minH="44px" color="whiteAlpha.900" onClick={chooser.onClose}
              _hover={{ bg: 'whiteAlpha.200' }}>
              Cancel
            </Button>
          </ModalFooter>
        </ModalContent>
      </Modal>
    </>
  );
}
