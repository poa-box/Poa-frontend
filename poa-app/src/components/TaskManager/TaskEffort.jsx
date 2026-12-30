import { Badge, Box, HStack } from '@chakra-ui/react';
import { TimeIcon } from '@chakra-ui/icons';
import { DIFFICULTY_DOTS, getDifficultyColor } from '@/util/taskUtils';

// Match the difficulty dots and time label shown on the task board.
export default function TaskEffort({ difficulty, duration }) {
  const dots = DIFFICULTY_DOTS[String(difficulty).toLowerCase().replace(' ', '')];
  return (
    <>
      {difficulty && (
        <HStack spacing={1}>
          {dots && Array.from({ length: dots }, (_, index) => (
            <Box key={index} aria-hidden boxSize="6px" borderRadius="full" bg={getDifficultyColor(difficulty)} />
          ))}
          <Badge bg="transparent" color="var(--commons-muted)" p={0} style={{ textTransform: 'capitalize' }}>
            {difficulty}
          </Badge>
        </HStack>
      )}
      <HStack spacing={1} color="var(--commons-muted)">
        <TimeIcon boxSize={3.5} aria-hidden />
        <Badge bg="transparent" color="inherit" p={0}>{duration}</Badge>
      </HStack>
    </>
  );
}
