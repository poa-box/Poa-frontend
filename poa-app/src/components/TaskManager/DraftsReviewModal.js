import { commonsPrimaryProps } from '@/components/shared/commonsDialog';
import { taskDialogProps, taskSecondaryProps } from '@/components/TaskManager/taskDialogStyles';
import React, { useMemo, useState } from 'react';
import {
  Box,
  Button,
  Divider,
  HStack,
  Modal,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  ModalOverlay,
  Text,
  VStack,
  Badge,
} from '@chakra-ui/react';
import { useTaskBoard } from '@/context/TaskBoardContext';
import { useDataBaseContext } from '@/context/dataBaseContext';
import DraftRow from '@/components/TaskManager/DraftRow';

const DraftsReviewModal = ({
  isOpen,
  onClose,
  drafts,
  removeDraft,
  clearProjectDrafts,
  activeProjectId,
  destColumnId,
  onSwitchToProject,
}) => {
  const taskBoard = useTaskBoard();
  const addTaskBatch = taskBoard?.addTaskBatch;
  const { projects, setSelectedProjectId } = useDataBaseContext();
  const [submittingProjectId, setSubmittingProjectId] = useState(null);

  const groups = useMemo(() => {
    const byProject = new Map();
    drafts.forEach((d) => {
      if (!byProject.has(d.projectId)) byProject.set(d.projectId, []);
      byProject.get(d.projectId).push(d);
    });
    return Array.from(byProject.entries()).map(([projectId, projectDrafts]) => {
      const project = projects?.find((p) => p.id === projectId);
      return {
        projectId,
        projectName: project?.name || 'Unknown project',
        projectExists: !!project,
        drafts: projectDrafts,
        isActive: projectId === activeProjectId,
      };
    });
  }, [drafts, projects, activeProjectId]);

  const handleSubmitGroup = async (projectId, projectDrafts) => {
    if (!addTaskBatch) return;
    setSubmittingProjectId(projectId);
    try {
      const result = await addTaskBatch(projectDrafts, projectId, destColumnId);
      if (result?.success) {
        clearProjectDrafts(projectId);
        onClose();
      }
    } finally {
      setSubmittingProjectId(null);
    }
  };

  const handleSwitchProject = (projectId) => {
    setSelectedProjectId(projectId);
    if (onSwitchToProject) onSwitchToProject(projectId);
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} size="xl" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.600" />
      <ModalContent {...taskDialogProps}>

        <ModalHeader>
          Task drafts
        </ModalHeader>
        <ModalCloseButton />

        <ModalBody>
          {drafts.length === 0 ? (
            <Text color="var(--commons-muted)" fontSize="sm">
              No drafts yet. Choose “New task” and then “Save as draft” to prepare tasks to submit together.
            </Text>
          ) : (
            <VStack align="stretch" spacing={6}>
              {groups.map((group, idx) => (
                <Box key={group.projectId}>
                  {idx > 0 && <Divider borderColor="var(--commons-line)" mb={4} />}
                  <HStack justify="space-between" mb={3}>
                    <HStack spacing={2} flexWrap="wrap">
                      <Text color="var(--commons-ink)" fontSize="sm" fontWeight="bold">
                        {group.projectName}
                      </Text>
                      <Badge colorScheme={group.isActive ? 'purple' : 'gray'} variant="subtle">
                        {group.drafts.length} draft{group.drafts.length === 1 ? '' : 's'}
                      </Badge>
                      {group.isActive && (
                        <Badge colorScheme="green" variant="subtle">
                          current project
                        </Badge>
                      )}
                    </HStack>
                  </HStack>

                  <VStack align="stretch" spacing={2}>
                    {group.drafts.map((draft) => (
                      <DraftRow
                        key={draft.draftId}
                        draft={draft}
                        onDelete={removeDraft}
                      />
                    ))}
                  </VStack>

                  <HStack justify="flex-end" mt={3}>
                    {group.isActive ? (
                      <Button
                        {...commonsPrimaryProps}
                        size="sm"
                        onClick={() => handleSubmitGroup(group.projectId, group.drafts)}
                        isLoading={submittingProjectId === group.projectId}
                        loadingText="Submitting..."
                      >
                        Submit {group.drafts.length} draft{group.drafts.length === 1 ? '' : 's'}
                      </Button>
                    ) : group.projectExists ? (
                      <Button
                        size="sm"
                        {...taskSecondaryProps}
                        whiteSpace="normal" h="auto" minH="44px"
                        onClick={() => handleSwitchProject(group.projectId)}
                      >
                        Open {group.projectName} drafts
                      </Button>
                    ) : (
                      <Text fontSize="xs" color="var(--commons-muted)">
                        Project no longer in this org &mdash; remove drafts manually.
                      </Text>
                    )}
                  </HStack>
                </Box>
              ))}
            </VStack>
          )}
        </ModalBody>

        <ModalFooter>
          <Button {...taskSecondaryProps} onClick={onClose}>
            Close
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
};

export default DraftsReviewModal;
