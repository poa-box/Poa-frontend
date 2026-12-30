import React, { useState } from 'react';
import NextLink from 'next/link';
import {
  Modal, ModalOverlay, ModalContent, ModalHeader, ModalBody, ModalCloseButton,
  Text, Box, HStack, Link, DarkMode,
} from '@chakra-ui/react';
import { FiArrowRight, FiPlus } from 'react-icons/fi';
import { PendingRequestsPanel } from '@/components/tokenRequest';
import { useVoteCreateGate } from '@/hooks/useVoteCreateGate';
import { useTransactionWithNotification } from '@/hooks/useTransactionWithNotification';
import { orgUrl } from '@/util/orgUrl';

// Approving contributions and creating a binding role proposal are separate
// permissions. Resolve the second only when the member opens this dialog.
function RoleActions({ org }) {
  const { canCreateProposal } = useVoteCreateGate();
  return (
    <Box borderTopWidth="1px" borderColor="whiteAlpha.200" pt={5} mt={5}>
      <Text as="h3" fontWeight="semibold" mb={2}>Roles</Text>
      <HStack spacing={5} rowGap={2} flexWrap="wrap" color="purple.200" fontSize="sm" fontWeight="semibold">
        <Link as={NextLink} href={orgUrl(org, 'team')} display="inline-flex" alignItems="center" gap={1.5} minH={9}>
          View team &amp; roles <FiArrowRight aria-hidden />
        </Link>
        {canCreateProposal && (
          <Link as={NextLink} href={orgUrl(org, 'voting', { propose: 'create-role' })}
            display="inline-flex" alignItems="center" gap={1.5} minH={9}>
            <FiPlus aria-hidden /> Propose a role or group
          </Link>
        )}
      </HStack>
    </Box>
  );
}

export default function ExecutiveMenuModal({ isOpen, onClose, hasApproverRole, userDAO }) {
  // Retain both the in-flight action and confirmed reviews across close/reopen.
  // The profile remounts on account and organization changes.
  const [review, setReview] = useState({ active: null, reviewed: [] });
  const { executeWithNotification } = useTransactionWithNotification();
  if (!hasApproverRole || !isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onClose} size="lg" isCentered scrollBehavior="inside">
      <ModalOverlay bg="blackAlpha.700" />
      <DarkMode>
        <ModalContent bg="gray.900" color="white" borderRadius="2xl" mx={3} my={4} maxH="calc(100dvh - 2rem)" overflowWrap="anywhere">
          <ModalHeader pr={12} borderBottomWidth="1px" borderColor="whiteAlpha.200">Approvals &amp; Roles</ModalHeader>
          <ModalCloseButton />
          <ModalBody py={5} px={{ base: 4, md: 6 }}>
            <PendingRequestsPanel executeWithNotification={executeWithNotification}
              review={review} setReview={setReview} />
            <RoleActions org={userDAO} />
          </ModalBody>
        </ModalContent>
      </DarkMode>
    </Modal>
  );
}
