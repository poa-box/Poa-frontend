import { useCallback, useEffect, useRef } from 'react';
import { getDefaultOrgForHost } from '@/config/hostDefaultOrg';
import { isCrossProjectTaskView } from '@/components/TaskManager/taskViewIds';

// Keep this request in the mounted workspace. A project URL never carries an
// instruction to open a form, so a reload or history traversal can't replay it.
export default function useTaskCreationHandoff({ router, orgName, scopeKey, projects, getTaskActions, selectedProjectId }) {
  const pending = useRef(null);
  const { asPath, query: { projectId: routeProjectId, view } } = router;

  const canCreateIn = useCallback((projectId) => {
    const project = projects?.find(candidate => candidate.id === projectId);
    return !!project && getTaskActions(null, project).create.state === 'allowed';
  }, [projects, getTaskActions]);

  useEffect(() => {
    const onStart = (url) => {
      const request = pending.current;
      if (request?.url === url && !request.started) request.started = true;
      else pending.current = null;
    };
    const clear = () => { pending.current = null; };
    router.events.on('routeChangeStart', onStart);
    router.events.on('hashChangeStart', clear);
    return () => {
      router.events.off('routeChangeStart', onStart);
      router.events.off('hashChangeStart', clear);
      clear();
    };
  }, [router.events, scopeKey]);

  // Invalidate even if the destination List is still loading its code.
  useEffect(() => {
    const request = pending.current;
    if (request && !canCreateIn(request.projectId)) pending.current = null;
  }, [canCreateIn]);

  const openInProject = async (projectId) => {
    if (pending.current || !scopeKey || !orgName || !router.isReady ||
        !isCrossProjectTaskView(router.query.projectId) || !canCreateIn(projectId)) return;

    const query = new URLSearchParams();
    // Use the canonical host URL so the white-label cleaner cannot replace
    // the destination while the scoped List is still mounting.
    if (getDefaultOrgForHost() !== orgName) query.set('org', orgName);
    query.set('projectId', projectId);
    query.set('view', 'list');
    const request = { url: `/tasks/?${query}`, projectId, scopeKey, started: false };
    pending.current = request;
    let arrived = false;
    try {
      arrived = await router.push(request.url, undefined, { shallow: true });
    } finally {
      if (!arrived && pending.current === request) pending.current = null;
    }
  };

  const consume = useCallback((projectId) => {
    const request = pending.current;
    if (!request?.started || request.scopeKey !== scopeKey || request.url !== asPath ||
        view !== 'list' || routeProjectId !== projectId ||
        request.projectId !== projectId || projectId !== selectedProjectId) return false;
    pending.current = null;
    return canCreateIn(projectId);
  }, [canCreateIn, asPath, routeProjectId, view, scopeKey, selectedProjectId]);

  return { openInProject, consume, scopeKey };
}
