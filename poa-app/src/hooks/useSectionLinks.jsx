import { createContext, useContext, useEffect, useMemo, useRef } from 'react';
import { orgUrl } from '@/util/orgUrl';

const SectionHistory = createContext(null);
const fields = {
  tasks: ['projectId', 'view', 'filters', 'q'],
  voting: ['kind'],
  learn: ['filter'],
  treasury: ['activity'],
  settings: ['section'],
};

// Only organization navigation resumes a view. A direct link (e.g. from
// dashboard search) and browser history must always get exactly their own URL.
export function SectionHistoryProvider({ children }) {
  const history = useRef(null);
  return <SectionHistory.Provider value={history}>{children}</SectionHistory.Provider>;
}

export function useSectionLinks({ router, org, orgId, orgChainId, accountAddress, isAuthHydrated, tourActive }) {
  const history = useContext(SectionHistory);
  const key = orgId && isAuthHydrated && !tourActive
    ? JSON.stringify([orgChainId, orgId, accountAddress?.toLowerCase() || null]) : null;
  const section = router.pathname.split('/')[1];
  const query = router.query;
  const active = useMemo(() => {
    // Exclude transient actions, detail dialogs, invitations and form data.
    const params = {};
    for (const name of fields[section] || []) {
      if (typeof query?.[name] === 'string' && query[name]) params[name] = query[name];
    }
    return params;
  }, [section, query]);

  useEffect(() => {
    if (!history || !key || !router.isReady) return;
    if (history.current?.key !== key) history.current = { key, views: {} };
    if (fields[section]) history.current.views[section] = active;
  }, [history, key, router.isReady, section, active]);

  const saved = key && history?.current?.key === key ? history.current.views : null;
  return (page) => orgUrl(org, page, page === section ? active : saved?.[page]);
}
