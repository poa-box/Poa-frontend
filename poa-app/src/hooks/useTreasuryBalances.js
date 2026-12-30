import { useCallback, useEffect, useRef, useState } from 'react';
import { usePOContext } from '@/context/POContext';
import { RefreshEvent, useRefreshSubscription } from '@/context/RefreshContext';
import { readTreasuryBalances } from '@/services/web3/domain/treasuryBalances';

const EMPTY = { balances: [], pool: [], loading: false };

export function useTreasuryBalances({ enabled = true, includePool = false, extraPoolAssets = '' } = {}) {
  const { orgId, subgraphUrl, orgChainId: chainId, executorContractAddress: executor,
    paymentManagerAddress: payments, taskManagerContractAddress, hideTreasury } = usePOContext();
  const taskManager = includePool ? taskManagerContractAddress : null;
  const active = !!(enabled && !hideTreasury && orgId && subgraphUrl && chainId && ((executor && payments) || taskManager));
  const scope = JSON.stringify([orgId, subgraphUrl, chainId, executor, payments, taskManager, extraPoolAssets, active]);
  const [state, setState] = useState(EMPTY);
  const generation = useRef(0);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  const refetch = useCallback(async () => {
    if (!active || scopeRef.current !== scope) return;
    const request = ++generation.current;
    setState({ ...EMPTY, scope, loading: true });
    const snapshot = await readTreasuryBalances({ chainId, executor, payments, taskManager, extraPoolAssets });
    if (request === generation.current && scopeRef.current === scope) {
      setState({ ...snapshot, scope, loading: false });
    }
  }, [active, scope, chainId, executor, payments, taskManager, extraPoolAssets]);

  useEffect(() => {
    const sequence = generation;
    refetch();
    return () => { sequence.current++; };
  }, [refetch]);
  useRefreshSubscription(RefreshEvent.TREASURY_DEPOSITED, refetch, [refetch]);

  const current = state.scope === scope ? state : { ...EMPTY, loading: active };
  return { ...current, refetch, unavailable: !active || !executor || !payments };
}
