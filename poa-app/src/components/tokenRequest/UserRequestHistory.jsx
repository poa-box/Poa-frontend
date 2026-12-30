import React, { useRef, useState } from 'react';
import { Box, VStack, HStack, Text, Button, Badge } from '@chakra-ui/react';
import { useQuery } from '@apollo/client';
import PulseLoader from '@/components/shared/PulseLoader';
import { FETCH_USER_TOKEN_REQUESTS } from '@/util/queries';
import { useSubgraphClient } from '@/util/apolloClient';
import { useWeb3 } from '@/hooks/useWeb3Services';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';
import { requestAmount } from '@/components/tokenRequest/requestAmount';
import { RequestCancellations, useRequestCancellations } from '@/components/tokenRequest/RequestCancellations';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';

const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

function formatDate(timestamp) {
  if (!timestamp) return null;
  const date = new Date(Number(timestamp) * 1000);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : null;
}

function LoadingHistory() {
  return (
    <HStack py={3} spacing={3} role="status">
      <PulseLoader size="sm" />
      <Text color="var(--commons-muted)" fontSize="sm">Loading your requests…</Text>
    </HStack>
  );
}

function StatusBadge({ status }) {
  const [color, bg] = {
    Pending: ['#88500c', '#fff2dc'],
    Approved: ['#116349', '#d8f6ea'],
  }[status] || ['var(--commons-muted)', '#f2f4f8'];

  return (
    <Badge
      color={color}
      bg={bg}
      fontSize="xs"
      fontWeight="normal"
      textTransform="none"
      borderRadius="full"
      px={2}
      py={0.5}
      flexShrink={0}
    >
      {status === 'Pending' ? 'In review' : status}
    </Badge>
  );
}

function RequestReason({ reason }) {
  const [expanded, setExpanded] = useState(false);
  if (typeof reason !== 'string' || !reason) return null;
  const long = reason.length > 130;
  return (
    <Text color="var(--commons-muted)" fontSize="sm" lineHeight="tall" mt={2} overflowWrap="anywhere" whiteSpace="pre-line">
      {long && !expanded ? reason.slice(0, 130).trimEnd() + '…' : reason}
      {long && (
        <Button type="button" variant="link" fontSize="sm" color="var(--commons-link)" ml={2}
          onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
          {expanded ? 'Show less' : 'Read more'}
        </Button>
      )}
    </Text>
  );
}

function ScopedRequestHistory({ address, participationTokenAddress, subgraphUrl, tokenLabel }) {
  const { tokenRequest, executeWithNotification, isReady } = useWeb3();
  const { active: cancellingId, confirmed, begin, finish } = useRequestCancellations();
  const client = useSubgraphClient(subgraphUrl);

  // This component only mounts once the account and organization are resolved.
  // The query returns only requests owned by this account on this endpoint.
  const { data, loading, error, refetch } = useQuery(FETCH_USER_TOKEN_REQUESTS, {
    variables: {
      tokenAddress: participationTokenAddress,
      userAddress: address,
    },
    // A request may have been submitted while this history was unmounted.
    // Refresh once on first expansion, then use the scoped refresh events.
    fetchPolicy: 'cache-and-network',
    nextFetchPolicy: 'cache-first',
    client,
  });

  // The notification flow waits for indexing before emitting. Each mounted
  // history refetches its own account/token query; failures render below.
  useRefreshSubscription(
    [
      RefreshEvent.TOKEN_REQUEST_CREATED,
      RefreshEvent.TOKEN_REQUEST_APPROVED,
      RefreshEvent.TOKEN_REQUEST_CANCELLED,
    ],
    () => { refetch().catch(() => {}); },
    [refetch]
  );

  const userRequests = data?.tokenRequests || [];
  const currentRequests = useRef();
  currentRequests.current = !loading && !error && isReady && tokenRequest
    ? userRequests.filter(request => request.status === 'Pending' && !confirmed.has(String(request.requestId)))
    : [];

  const handleCancel = async (request) => {
    if (!currentRequests.current.includes(request) || !begin(request.requestId)) return;
    let success = false;
    try {
      const result = await executeWithNotification(
        () => tokenRequest.cancelRequest(participationTokenAddress, request.requestId),
        {
          pendingMessage: 'Cancelling contribution request…',
          successMessage: 'Contribution request cancelled',
          errorMessage: 'Couldn’t cancel your request',
          refreshEvent: RefreshEvent.TOKEN_REQUEST_CANCELLED,
          refreshData: { requestId: request.requestId },
        }
      );
      // Confirmation precedes the indexing refresh. Keep the confirmed result
      // visible so stale pending data cannot offer a second cancellation.
      success = result.success;
    } finally {
      finish(request.requestId, success);
    }
  };

  if (loading && !data) return <LoadingHistory />;

  if (error) {
    return (
      <VStack align="start" spacing={2} py={2}>
        <Text role="alert" color="var(--commons-muted)" fontSize="sm">We couldn’t load your requests.</Text>
        <Button
          size="sm"
          variant="link"
          color="var(--commons-link)"
          onClick={() => { refetch().catch(() => {}); }}
        >
          Try again
        </Button>
      </VStack>
    );
  }

  if (userRequests.length === 0) {
    return (
      <Text color="var(--commons-muted)" fontSize="sm" lineHeight="tall" py={2}>
        You haven’t made a contribution request yet.
      </Text>
    );
  }

  return (
    <VStack
      as="ul"
      listStyleType="none"
      m={0}
      p={0}
      spacing={0}
      align="stretch"
      aria-label="Your contribution requests"
      sx={{ '& > * + *': { borderTop: '1px solid', borderColor: 'var(--commons-line)' } }}
    >
      {userRequests.map((request) => {
        const amount = requestAmount(request.amount);
        const status = confirmed.has(String(request.requestId)) ? 'Cancelled' : request.status;
        const createdDate = formatDate(request.createdAt);
        const resolvedDate = formatDate(request.approvedAt || request.cancelledAt);
        const reason = request.metadata?.reason;

        return (
          <Box as="li" key={request.id} py={3}>
            <HStack justify="space-between" align="start" spacing={3}>
              <Text color="var(--commons-ink)" fontWeight="medium" fontSize="sm" minW={0} overflowWrap="anywhere">
                {amount ? `${amount} ${tokenLabel}` : 'Amount unavailable'}
              </Text>
              <StatusBadge status={status} />
            </HStack>
            <RequestReason reason={reason} />
            <HStack justify="space-between" align="center" spacing={3} mt={2}>
              <VStack align="start" spacing={0.5} minW={0}>
                <Text fontSize="xs" color="var(--commons-muted)">
                  {createdDate ? `Requested ${createdDate}` : 'Request date unavailable'}
                </Text>
                {resolvedDate && (
                  <Text fontSize="xs" color="var(--commons-muted)">
                    {status === 'Cancelled' ? 'Cancelled' : 'Reviewed'} {resolvedDate}
                  </Text>
                )}
              </VStack>
              {status === 'Pending' && (
                <Button
                  size="sm"
                  variant="ghost"
                  color="var(--commons-muted)"
                  fontWeight="normal"
                  flexShrink={0}
                  _hover={{ bg: '#f1f5fa', color: 'var(--commons-ink)' }}
                  onClick={() => handleCancel(request)}
                  isLoading={cancellingId === String(request.requestId)}
                  isDisabled={loading || cancellingId !== null || !isReady || !tokenRequest}
                  aria-label={amount ? `Cancel request for ${amount} ${tokenLabel}` : 'Cancel contribution request'}
                >
                  Cancel
                </Button>
              )}
            </HStack>
          </Box>
        );
      })}
    </VStack>
  );
}

export default function UserRequestHistory() {
  const { accountAddress, isAuthenticated, isAuthHydrated, sessionGeneration } = useAuth();
  const shared = useRequestCancellations();
  const { participationTokenAddress, subgraphUrl, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const address = accountAddress?.toLowerCase();

  if (!isAuthHydrated) return <LoadingHistory />;
  if (!isAuthenticated || !address) {
    return <Text color="var(--commons-muted)" fontSize="sm" py={2}>Sign in to view your requests.</Text>;
  }
  if (!participationTokenAddress || !subgraphUrl) {
    return <Text color="var(--commons-muted)" fontSize="sm" py={2}>Request history is unavailable.</Text>;
  }

  // Remount when the identity or organization changes so Apollo's previous
  // results and pending cancellation state cannot appear under another account.
  const scope = `${subgraphUrl}:${participationTokenAddress.toLowerCase()}:${address}:${sessionGeneration}`;
  const history = (
    <ScopedRequestHistory
      key={scope}
      address={address}
      participationTokenAddress={participationTokenAddress}
      subgraphUrl={subgraphUrl}
      tokenLabel={tokenLabel}
    />
  );
  return shared ? history : <RequestCancellations key={scope}>{history}</RequestCancellations>;
}
