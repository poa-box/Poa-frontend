/**
 * SubjectVouchPanel — vouch for someone against a v2 SUBJECT.
 *
 * Two v1 behaviours are gone and the copy has to reflect it:
 *   • there is no combine-mode: a vouch quorum can only ALLOW, and can never override a block;
 *   • the admin-fallback voucher branch is deleted — only MEMBERS of the configured voucher
 *     subject can vouch (which, for a self-vouching role like KUBI's Execs, is the role itself).
 *
 * Counts and the list must agree. An unresolved observation isn't evidence of zero vouches.
 */

import React, { useState } from 'react';
import {
  Box,
  VStack,
  HStack,
  Text,
  Button,
  Progress,
  Alert,
  AlertIcon,
  Badge,
  Tooltip,
} from '@chakra-ui/react';
import { useAuth } from '@/context/authState';
import UserIdentity from '@/components/common/UserIdentity';
import { lightCardStyle } from '@/components/shared/glassStyles';
import { useSubjectVouches, useAuthorityActions } from '@/hooks/accessV2';

export default function SubjectVouchPanel({ subjectId, user }) {
  const { config, records, progress, progressCopy, checking, retryVouches, vouchGate, viewerHasVouched, enabled, subject } =
    useSubjectVouches(subjectId, user);
  const { vouch, revokeVouch, isBusy } = useAuthorityActions();
  const { accountAddress, isAuthHydrated, isAuthenticated } = useAuth();
  const isSelf = Boolean(isAuthHydrated && isAuthenticated && accountAddress && user
    && accountAddress.toLowerCase() === user.toLowerCase());
  const [error, setError] = useState(null);

  if (!enabled || !config?.enabled) return null;
  const verified = progress.count != null && progress.known !== false;

  const run = async (fn) => {
    if (isSelf) return;
    setError(null);
    const res = await fn(subjectId, user);
    // The action's notification refreshes shared evidence after indexing. An
    // earlier refresh can unmount this panel and cancel that completion event.
    if (!res?.success && res?.error) setError(res.error.message);
  };

  return (
    <Box {...lightCardStyle} p={4}>
      <VStack align="stretch" spacing={3}>
        <HStack justify="space-between">
          <Text fontWeight="semibold" color="warmGray.900">
            Vouches for {subject?.name || 'this role'}
          </Text>
          {progress.met && <Badge colorScheme="green">Qualified</Badge>}
        </HStack>

        <VStack align="stretch" spacing={1}>
          <Text fontSize="xs" color="warmGray.600">Vouching for</Text>
          <UserIdentity address={user} size="sm" nameColor="warmGray.900" />
          <Text fontSize="xs" fontFamily="mono" color="warmGray.600" overflowWrap="anywhere">
            {user}
          </Text>
        </VStack>

        {verified ? <Box>
          <Progress
            aria-label={`Vouches for ${subject?.name || 'this role'}`}
            aria-valuetext={progressCopy}
            value={progress.quorum ? (progress.count / progress.quorum) * 100 : 0}
            size="sm"
            colorScheme={progress.met ? 'green' : 'coral'}
            borderRadius="full"
          />
          <Text fontSize="sm" color="warmGray.600" mt={1}>{progressCopy}</Text>
          {progress.stale > 0 && (
            <Text fontSize="xs" color="warmGray.600">
              {progress.stale} earlier vouch{progress.stale === 1 ? '' : 'es'} no longer count — the
              role’s vouches were reset.
            </Text>
          )}
        </Box> : (
          <Box role="status">
            <Text fontSize="sm" color="warmGray.600">{progressCopy}</Text>
            {!checking && isAuthenticated && retryVouches && (
              <Button size="sm" mt={2} variant="outline" onClick={() => Promise.resolve(retryVouches()).catch(() => {})}>
                Retry vouch check
              </Button>
            )}
          </Box>
        )}

        {error && (
          <Alert status="error" borderRadius="md" fontSize="sm">
            <AlertIcon />{error}
          </Alert>
        )}

        {verified && progress.count > 0 && <VStack align="stretch" spacing={1}>
          {records.map((r) => (
            <HStack key={r.id} justify="space-between">
              <UserIdentity address={r.voucher} usernameHint={r.voucherUsername} size="xs" />
              {r.seeded && (
                <Tooltip label="Carried over from the org's previous roles system.">
                  <Badge fontSize="0.6rem" colorScheme="gray">carried over</Badge>
                </Tooltip>
              )}
            </HStack>
          ))}
        </VStack>}

        {isSelf ? (
          <Text fontSize="sm" color="warmGray.600">Share your vouch link with a member who can support you.</Text>
        ) : viewerHasVouched ? (
          <Button
            size="sm"
            variant="outline"
            isLoading={isBusy(`revoke:${subjectId}:${user}`)}
            onClick={() => run(revokeVouch)}
          >
            Take back my vouch
          </Button>
        ) : (
          <Tooltip isDisabled={vouchGate.can} label={vouchGate.reason || ''}>
            <Box>
              <Button
                size="sm"
                colorScheme="coral"
                bg="coral.700"
                _hover={{ bg: 'coral.800' }}
                w="full"
                isDisabled={!vouchGate.can}
                isLoading={isBusy(`vouch:${subjectId}:${user}`)}
                onClick={() => run(vouch)}
              >
                Vouch for them
              </Button>
            </Box>
          </Tooltip>
        )}

        {verified && !isSelf && !vouchGate.can && vouchGate.reason && (
          <Text fontSize="xs" color="warmGray.600">{vouchGate.reason}</Text>
        )}
      </VStack>
    </Box>
  );
}
