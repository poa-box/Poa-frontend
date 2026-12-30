import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Box,
  VStack,
  HStack,
  Text,
  Button,
  Accordion,
  AccordionItem,
  AccordionButton,
  AccordionPanel,
  AccordionIcon,
  Divider,
  Alert,
  AlertIcon,
} from '@chakra-ui/react';
import PulseLoader from "@/components/shared/PulseLoader";
import { useQuery } from '@apollo/client';
import { FETCH_PENDING_TOKEN_REQUESTS } from '@/util/queries';
import { useWeb3Services } from '@/hooks/useWeb3Services';
import { usePOContext } from '@/context/POContext';
import { useIPFScontext } from '@/context/ipfsContext';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';
import { requestAmount } from '@/components/tokenRequest/requestAmount';
import { useRequestCancellations } from '@/components/tokenRequest/RequestCancellations';
import { useSubgraphClient } from '@/util/apolloClient';
import { useAuth } from '@/context/authState';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { isValidAddress } from '@poa-box/core/encoding';

const PendingRequestsPanel = ({ executeWithNotification, review, setReview }) => {
  const { accountAddress, isAuthenticated, isAuthHydrated, isSessionCurrent } = useAuth();
  const { tokenRequest, isReady } = useWeb3Services();
  const { orgId, orgChainId, participationTokenAddress, subgraphUrl, tokenLabel = DEFAULT_TOKEN_LABEL } = usePOContext();
  const { fetchFromIpfs } = useIPFScontext();

  const [metadataCache, setMetadataCache] = useState({});

  const client = useSubgraphClient(subgraphUrl);
  const organizationReady = !!(orgId && orgChainId && isValidAddress(participationTokenAddress) && subgraphUrl);

  // Query pending requests
  const { data, loading, error, refetch } = useQuery(FETCH_PENDING_TOKEN_REQUESTS, {
    variables: { tokenAddress: participationTokenAddress },
    skip: !organizationReady,
    fetchPolicy: 'cache-and-network',
    nextFetchPolicy: 'cache-first',
    client,
  });

  // Refetch immediately — executeWithNotification already waited for the
  // subgraph to index the transaction block before emitting these events.
  useRefreshSubscription(
    [
      RefreshEvent.TOKEN_REQUEST_CREATED,
      RefreshEvent.TOKEN_REQUEST_APPROVED,
      RefreshEvent.TOKEN_REQUEST_CANCELLED,
    ],
    () => { if (organizationReady) refetch().catch(() => {}); },
    [refetch, organizationReady]
  );

  const { active, reviewed } = review;
  const cancellations = useRequestCancellations();
  const cancelled = cancellations?.confirmed;
  const pendingRequests = useMemo(() => (data?.tokenRequests || []).filter(request =>
    !reviewed.includes(request.id) && !cancelled?.has(String(request.requestId))), [data, reviewed, cancelled]);
  const canReview = organizationReady && isAuthHydrated === true && isAuthenticated === true
    && isValidAddress(accountAddress) && isReady === true && !!tokenRequest && !loading && !error;
  // Retained row callbacks must not act under a different account or organization.
  const scope = useMemo(() => ({ orgId, orgChainId, participationTokenAddress, subgraphUrl,
    accountAddress, isAuthHydrated, isAuthenticated, isSessionCurrent, tokenRequest, isReady }),
  [orgId, orgChainId, participationTokenAddress, subgraphUrl,
    accountAddress, isAuthHydrated, isAuthenticated, isSessionCurrent, tokenRequest, isReady]);
  const actionState = useRef({ scope, mounted: true, inFlight: false });
  actionState.current.scope = scope;
  actionState.current.available = canReview && !active ? pendingRequests : [];
  useEffect(() => {
    const state = actionState.current;
    state.mounted = true;
    return () => { state.mounted = false; };
  }, []);
  const isCurrent = () => actionState.current.mounted && actionState.current.scope === scope
    && (!isSessionCurrent || isSessionCurrent());
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error('The organization or account changed. Please try again.');
  };
  const isOwnRequest = request => isValidAddress(accountAddress) && isValidAddress(request.requester)
    && request.requester.toLowerCase() === accountAddress.toLowerCase();
  const canActOnRequest = request => isCurrent() && !actionState.current.inFlight
    && actionState.current.available.includes(request)
    && isValidAddress(request.requester) && request.status === 'Pending';

  // Request reasons missing from the index only once per document, even
  // when several rows share a document or finish loading at different times.
  const requested = useRef(new Set());
  useEffect(() => {
    if (!fetchFromIpfs) return;
    for (const { metadata, ipfsHash } of pendingRequests) {
      if (metadata || !ipfsHash || requested.current.has(ipfsHash)) continue;
      requested.current.add(ipfsHash);
      const save = value => {
        if (actionState.current.mounted) setMetadataCache(previous => ({ ...previous, [ipfsHash]: value }));
      };
      fetchFromIpfs(ipfsHash).then(value => save(value || null), () => save(null));
    }
  }, [pendingRequests, fetchFromIpfs]);

  const handleReview = async (request, approve) => {
    const own = isOwnRequest(request);
    if (!canActOnRequest(request) || (approve && (own || !requestAmount(request.amount)))) return;

    const { requestId } = request;
    if (own && cancellations && !cancellations.begin(requestId)) return;
    actionState.current.inFlight = true;
    setReview(previous => ({ ...previous, active: { id: request.id, approve } }));
    let confirmed = false;
    try {
      const result = await executeWithNotification(
        () => {
          assertCurrent();
          const method = approve ? 'approveRequest' : 'cancelRequest';
          return tokenRequest[method](participationTokenAddress, requestId, { scopeGuard: assertCurrent });
        },
        {
          pendingMessage: `${approve ? 'Approving' : own ? 'Cancelling' : 'Rejecting'} ${tokenLabel} request...`,
          successMessage: `${tokenLabel} request ${approve ? 'approved!' : own ? 'cancelled' : 'rejected'}`,
          errorMessage: approve ? 'Failed to approve request' : own ? 'Failed to cancel request' : 'Failed to reject request',
          refreshEvent: approve ? RefreshEvent.TOKEN_REQUEST_APPROVED : RefreshEvent.TOKEN_REQUEST_CANCELLED,
          refreshData: { requestId },
        }
      );
      // The notification hook already presents the parsed error on failure.
      confirmed = result.success;
    } finally {
      if (own) cancellations?.finish(requestId, confirmed);
      actionState.current.inFlight = false;
      setReview(previous => ({
        active: null,
        reviewed: confirmed ? [...previous.reviewed, request.id] : previous.reviewed,
      }));
    }
  };

  const formatAddress = (addr) => {
    if (!addr) return 'Unknown';
    return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
  };

  const formatDate = (timestamp) => {
    if (!timestamp) return 'Unknown';
    return new Date(parseInt(timestamp) * 1000).toLocaleDateString();
  };

  if (!organizationReady) {
    return <Text color="var(--commons-muted)">Requests are unavailable until the organization is ready.</Text>;
  }

  if (loading && !pendingRequests.length) {
    return (
      <Box p={4} textAlign="center">
        <PulseLoader size="md" />
        <Text mt={2} color="var(--commons-muted)">Loading requests…</Text>
      </Box>
    );
  }

  if (error) {
    return (
      <Alert status="error">
        <AlertIcon />
        Failed to load pending requests
      </Alert>
    );
  }

  if (pendingRequests.length === 0) {
    return (
      <Box py={2} color="var(--commons-muted)" fontSize="sm" role="status">
        <Text>No pending {tokenLabel} requests to review.</Text>
      </Box>
    );
  }

  return (
    <Box>
      <Text as="h3" fontWeight="semibold" mb={3}>
        Pending {tokenLabel} requests ({pendingRequests.length})
      </Text>
      <Accordion allowMultiple>
        {pendingRequests.map((request) => {
          const metadata = request.metadata || metadataCache[request.ipfsHash];
          const fetchingReason = request.ipfsHash && !request.metadata && fetchFromIpfs && metadata === undefined;
          const ownRequest = isOwnRequest(request);
          const requesterKnown = isValidAddress(request.requester);
          const amount = requestAmount(request.amount);
          const isLoading = active?.id === request.id;
          const disabled = !!active || !canReview || request.status !== 'Pending';

          return (
            <AccordionItem key={request.id} border="1px" borderColor="var(--commons-line)" borderRadius="md" mb={2}>
              <AccordionButton>
                <Box flex="1" minW={0} textAlign="left">
                  <HStack flexWrap="wrap" spacing={3} rowGap={0}>
                    <Text fontWeight="medium">
                      {amount ? `${amount} ${tokenLabel}` : 'Amount unavailable'}
                    </Text>
                    <Text fontSize="sm" color="var(--commons-muted)">
                      from {formatAddress(request.requester)}
                    </Text>
                  </HStack>
                  <Text fontSize="xs" color="var(--commons-muted)">
                    {formatDate(request.createdAt)}
                  </Text>
                </Box>
                <AccordionIcon />
              </AccordionButton>
              <AccordionPanel pb={4}>
                <VStack align="stretch" spacing={3}>
                  <Box>
                    <Text fontSize="sm" fontWeight="medium" color="var(--commons-muted)">
                      Reason
                    </Text>
                    <Text fontSize="sm" whiteSpace="pre-line">
                      {fetchingReason ? 'Loading…' : typeof metadata?.reason === 'string' && metadata.reason ? metadata.reason : 'Reason unavailable.'}
                    </Text>
                  </Box>

                  <Divider />

                  <HStack justify="flex-end" spacing={2} flexWrap="wrap">
                    {!isAuthHydrated ? (
                      <Text fontSize="sm" color="var(--commons-muted)">Checking your account…</Text>
                    ) : !isAuthenticated || !isValidAddress(accountAddress) ? (
                      <Text fontSize="sm" color="var(--commons-muted)">Sign in to review requests.</Text>
                    ) : !requesterKnown ? (
                      <Text fontSize="sm" color="var(--commons-muted)">The member for this request is unavailable.</Text>
                    ) : ownRequest ? (
                      <>
                        <Text fontSize="sm" color="var(--commons-muted)" fontStyle="italic">
                          You cannot approve your own request. Another approver can review it.
                        </Text>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleReview(request, false)}
                          isLoading={(isLoading && !active.approve) || cancellations?.active === String(request.requestId)}
                          isDisabled={disabled || cancellations?.active != null}
                        >
                          Cancel
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="sm"
                          colorScheme="red"
                          color="red.700"
                          variant="outline"
                          onClick={() => handleReview(request, false)}
                          isLoading={isLoading && !active.approve}
                          isDisabled={disabled}
                        >
                          Reject
                        </Button>
                        <Button
                          size="sm"
                          bg="green.700"
                          color="white"
                          _hover={{ bg: 'green.800' }}
                          onClick={() => handleReview(request, true)}
                          isLoading={isLoading && active.approve}
                          isDisabled={disabled || !amount}
                        >
                          Approve
                        </Button>
                      </>
                    )}
                  </HStack>
                </VStack>
              </AccordionPanel>
            </AccordionItem>
          );
        })}
      </Accordion>
    </Box>
  );
};

export default PendingRequestsPanel;
