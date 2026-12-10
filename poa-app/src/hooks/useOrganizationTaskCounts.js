import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** Lightweight Home-page lifecycle for the complete indexed task-count reader. */
export function useOrganizationTaskCounts({ chainId, endpoint, orgId, taskManager, enabled = true }) {
  const ready = !!(enabled && chainId && endpoint && orgId && taskManager);
  const key = JSON.stringify([ready, chainId, endpoint, orgId?.toLowerCase(), taskManager?.toLowerCase()]);
  const source = useMemo(() => ({
    chainId,
    endpoint,
    orgId,
    indexed: true,
    snapshot: 'latest',
    method: 'graph:organization-task-counts',
  }), [chainId, endpoint, orgId]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const lifecycle = useRef({ generation: 0, active: false });
  const [state, setState] = useState({ key, loading: ready });

  const refetch = useCallback(async () => {
    const life = lifecycle.current;
    if (!ready || !life.active || currentKey.current !== key) return;
    const generation = ++life.generation;
    const current = () => life.active && life.generation === generation && currentKey.current === key;
    setState({ key, loading: true });
    try {
      const { readOrganizationTaskCounts } = await import('@/util/orgTaskCounts');
      const result = await readOrganizationTaskCounts({ source, taskManager });
      if (current()) setState({ key, loading: false, result });
    } catch {
      if (current()) setState({ key, loading: false, error: 'Task totals are unavailable. Please try again.' });
    }
  }, [key, ready, source, taskManager]);

  useEffect(() => {
    const life = lifecycle.current;
    life.active = true;
    void refetch();
    return () => {
      life.active = false;
      life.generation++;
    };
  }, [refetch]);

  return useMemo(() => {
    const visible = state.key === key ? state : { loading: ready };
    return {
      ...visible.result,
      loading: visible.loading,
      error: visible.error,
      canRetry: ready,
      refetch,
    };
  }, [state, key, ready, refetch]);
}
