import React from 'react';
import { Text, Icon, Flex } from '@chakra-ui/react';
import { useDrag } from 'react-dnd';
import { projectRowStyle } from '@/components/TaskManager/styles/taskBoardStyles';
import { FaGripVertical } from 'react-icons/fa';

const DraggableProject = ({ project, isSelected, onSelectProject, onDeleteProject }) => {
  const [{ isDragging }, drag] = useDrag(() => ({
    type: 'project',
    // Carry the project id, not the name — onDeleteProject → taskService
    // .deleteProject expects the (composite) project id so parseProjectId can
    // extract the bytes32 pid. Passing the name made parseProjectId fall back
    // to keccak256(name), targeting a nonexistent project so the delete tx
    // always reverted.
    item: { id: project.id, name: project.name },
    end: (item, monitor) => {
      const dropResult = monitor.getDropResult();
      if (item && dropResult?.name === 'TrashBin') {
        onDeleteProject(item.id);
      }
    },
    collect: (monitor) => ({
      isDragging: monitor.isDragging(),
    }),
  }), [project.id, project.name, onDeleteProject]);

  const taskCount = project.columns?.reduce((total, column) => total + (column.tasks?.length || 0), 0);

  return (
    <Flex as="button" type="button" ref={drag} {...projectRowStyle(isSelected)}
      aria-pressed={!!isSelected} onClick={() => onSelectProject(project.id)}
      align="center" gap={2} opacity={isDragging ? 0.4 : 1} position="relative"
      sx={{ '&:hover svg, &:focus-visible svg': { opacity: 1 } }}>
      <Icon as={FaGripVertical} color="var(--commons-muted)" aria-hidden
        boxSize={2.5} position="absolute" left={0} opacity={0} />
      <Text as="span" overflowWrap="anywhere" flex={1} minW={0}>
        {project.name || project.title || 'Unnamed project'}
      </Text>
      {taskCount != null && (
        <Text as="span" color="var(--commons-muted)" fontSize="sm" fontWeight="400">{taskCount}</Text>
      )}
    </Flex>
  );
};

export default DraggableProject;
