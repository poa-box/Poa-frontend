import { createContext, createElement, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import { ZERO_FOLDER_ROOT } from '@/lib/folders/constants';
import { usePOContext } from '@/context/POContext';
import { useRefreshSubscription, RefreshEvent } from '@/context/RefreshContext';

const FolderState = createContext(null);
const MAX_AGE = 30_000;

// Keep one public folder read alive across tab changes. Never start the lens
// import for an unrelated page, or carry a result into another organization.
export function TaskFolderProvider({ children }) {
  const { taskManagerContractAddress: address, orgChainId: chainId, orgId } = usePOContext();
  const { pathname } = useRouter();
  const visible = pathname === '/tasks';
  const scope = address && chainId && orgId ? JSON.stringify([orgId, chainId, address]) : null;
  const [read, setRead] = useState(null);
  const pending = useRef(null);
  const expires = useRef(0);

  useEffect(() => {
    expires.current = 0;
    setRead(null);
    return () => { pending.current = null; };
  }, [scope]);

  const refetch = useCallback(async () => {
    if (!scope) return;
    const request = {};
    pending.current = request;
    setRead(previous => ({ scope, loading: true, foldersRoot: previous?.scope === scope ? previous.foldersRoot : null }));
    try {
      const { readTaskManagerV4State } = await import('@/services/web3/read/taskManagerV4State');
      if (pending.current !== request) return;
      const result = await readTaskManagerV4State(chainId, address);
      if (pending.current !== request) return;
      if (!result?.foldersRoot) throw new Error('Project folders could not be verified.');
      expires.current = Date.now() + MAX_AGE;
      setRead({ ...result, scope });
    } catch (error) {
      if (pending.current === request) {
        expires.current = 0;
        // A failed refresh cannot grant edit rights or replace the last
        // known tree with an empty one while someone is editing it.
        setRead(previous => ({ scope, error, foldersRoot: previous?.scope === scope ? previous.foldersRoot : null }));
      }
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [scope, chainId, address]);

  useEffect(() => {
    if (visible && !pending.current && Date.now() >= expires.current) void refetch();
  }, [visible, refetch]);

  useRefreshSubscription(
    [RefreshEvent.FOLDERS_UPDATED, RefreshEvent.ORGANIZER_HAT_UPDATED],
    () => {
      pending.current = null;
      expires.current = 0;
      if (visible) void refetch();
      else setRead(null);
    },
    [visible, refetch],
  );

  const current = scope && read?.scope === scope ? read : null;
  const value = {
    foldersRoot: current?.foldersRoot ?? (current?.error ? null : ZERO_FOLDER_ROOT),
    organizerHatIds: current?.organizerHatIds || [],
    loading: Boolean(scope && (!current || current.loading)),
    error: current?.error || null,
    refetch,
  };
  return createElement(FolderState.Provider, { value }, children);
}

export function useTaskManagerV4State() {
  return useContext(FolderState);
}
