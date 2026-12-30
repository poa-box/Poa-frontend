import React from 'react';
import { Skeleton, VStack } from '@chakra-ui/react';

export function VoteCardSkeleton() {
  return (
    <VStack align="stretch" spacing={2} py={4} borderBottom="1px solid var(--commons-line)" aria-hidden="true">
      <Skeleton height="18px" width="65%" borderRadius="md" />
      <Skeleton height="13px" width="42%" borderRadius="md" />
      <Skeleton height="13px" width="50%" borderRadius="md" />
    </VStack>
  );
}

export default VoteCardSkeleton;
