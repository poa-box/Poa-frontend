import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePOContext } from '@/context/POContext';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';
import { useUserActive } from '@/hooks/useUserActive';

// A verified final result does not need every ballot and historical class read
// again on a timer. The feed still signals changes, including successful retries.
function isSettled(evidence, lane) {
  const row = evidence?.detail?.data?.proposal?.value;
  return ['Ended', 'Executed', 'Cleaned'].includes(row?.status)
    && (row.wasExecuted === true || row.isValid === false || (lane === 'dd' && row.isValid === true))
    && evidence.ballots?.coverage?.status === 'complete' && evidence.classes?.state === 'known';
}

/** Detail reads are public and lazy; account/signing hydration never starts them. */
export function useMountedProposalDetail({ poll, isOpen, contractAddress }) {
  const { orgChainId, orgId, subgraphUrl } = usePOContext();
  const active = useUserActive();
  const lane = poll?.type === 'Hybrid' ? 'hybrid' : 'dd';
  const proposalId = poll?.proposalId;
  const key = JSON.stringify([orgChainId, orgId, subgraphUrl, contractAddress, lane, proposalId,
    poll?.totalVotes, poll?.status, poll?.wasExecuted, isOpen]);
  const identity = useMemo(() => ({ key }), [key]);
  const [state, setState] = useState(null);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useRefreshSubscription([RefreshEvent.PROPOSAL_VOTED, RefreshEvent.PROPOSAL_COMPLETED], refresh, [refresh]);
  const scope = useMemo(() => ({ chainId: orgChainId, orgId, endpoint: subgraphUrl, contract: contractAddress }),
    [orgChainId, orgId, subgraphUrl, contractAddress]);
  useEffect(() => {
    if (!isOpen || !active || !scope.chainId || !scope.orgId || !scope.endpoint || !scope.contract || proposalId == null) return undefined;
    let current = true;
    let timer;
    const accept = evidence => {
      if (!current) return;
      setState({ identity, evidence });
      // Schedule from completion. A slow request must not trigger overlapping
      // enumerations or get discarded by another timer on every iteration.
      if (!isSettled(evidence, lane)) timer = setTimeout(refresh, 15000);
    };
    // Keep the same ballot visible during a background read. An identity
    // change immediately hides it. A failed refresh withdraws it as well.
    Promise.all([import('@/lib/voting/mountedProposalDetail'), import('@/lib/graphql/coreQuery')])
      .then(([{ readMountedProposalDetail }, { createApolloProtocolQuery }]) => {
        if (!current) return null;
        // Read a fresh head before pinning the pages, not another view's cached _meta.
        return readMountedProposalDetail({
          query: createApolloProtocolQuery({ fetchPolicy: 'network-only' }),
          scope, lane, proposalId: String(proposalId),
        });
      })
      .then(accept, () => accept(null));
    return () => { current = false; clearTimeout(timer); };
  }, [active, isOpen, identity, scope, lane, proposalId, revision, refresh]);
  return isOpen && state?.identity === identity ? state.evidence : null;
}
