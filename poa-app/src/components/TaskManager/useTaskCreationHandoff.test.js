import { EventEmitter } from 'node:events';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import useTaskCreationHandoff from '@/components/TaskManager/useTaskCreationHandoff';

const hooks = vi.hoisted(() => ({ ref: null, effects: [], index: 0, hostOrg: '' }));
vi.mock('react', () => ({
  useRef: () => hooks.ref,
  useCallback: (callback) => callback,
  useEffect: (effect, dependencies) => {
    const index = hooks.index++;
    const previous = hooks.effects[index];
    if (previous && dependencies.every((dependency, i) => Object.is(dependency, previous.dependencies[i]))) return;
    previous?.cleanup?.();
    hooks.effects[index] = { dependencies, cleanup: effect() };
  },
}));

vi.mock('@/config/hostDefaultOrg', () => ({ getDefaultOrgForHost: () => hooks.hostOrg }));

const projects = [{ id: '1', name: 'Same name' }, { id: '2', name: 'Same name' }];
let router, states, scopeKey, selectedProjectId, availableProjects;

function renderHook(hook) {
  hooks.index = 0;
  return hook({
    router, orgName: 'Test & Co', scopeKey, projects: availableProjects, selectedProjectId,
    getTaskActions: (_, project) => ({ create: { state: states[project.id] } }),
  });
}

beforeEach(() => {
  hooks.effects.forEach(effect => effect.cleanup?.());
  Object.assign(hooks, { ref: { current: null }, effects: [], index: 0, hostOrg: '' });
  states = { 1: 'denied', 2: 'allowed' };
  availableProjects = projects;
  scopeKey = 'test-org-authenticated-account';
  selectedProjectId = undefined;
  router = {
    query: { projectId: '__all__', task: 'old-task', filters: 'open' },
    asPath: '/tasks/?projectId=__all__&task=old-task&filters=open',
    isReady: true,
    events: new EventEmitter(),
    push: vi.fn(async function (url) {
      this.events.emit('routeChangeStart', url);
      this.asPath = url;
      this.query = Object.fromEntries(new URL(url, 'https://poa.earth').searchParams);
      return true;
    }),
  };
});

describe('global task form handoff', () => {
  it('opens the destination List by stable ID and consumes only after the board selects it', async () => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    expect(router.push).toHaveBeenCalledWith('/tasks/?org=Test+%26+Co&projectId=2&view=list', undefined, { shallow: true });
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('1')).toBe(false);
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(true);
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('uses the canonical project URL on the organization’s own host', async () => {
    hooks.hostOrg = 'Test & Co';
    await renderHook(useTaskCreationHandoff).openInProject('2');
    expect(router.asPath).toBe('/tasks/?projectId=2&view=list');
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(true);
  });

  it('requires the active route and board to agree on the destination List', async () => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    selectedProjectId = '1';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
    selectedProjectId = '2';
    router.query.view = 'board';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
    router.query.view = 'list';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(true);
  });

  it.each(['unknown', 'denied'])('rejects %s creation permission at click and again at arrival', async (state) => {
    states[2] = state;
    await renderHook(useTaskCreationHandoff).openInProject('2');
    expect(router.push).not.toHaveBeenCalled();
    states[2] = 'allowed';
    await renderHook(useTaskCreationHandoff).openInProject('2');
    states[2] = state;
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
    states[2] = 'allowed';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('ignores a request after the identity or organization scope is replaced', async () => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    selectedProjectId = '2';
    scopeKey = 'switched-scope';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
    scopeKey = 'test-org-authenticated-account';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it.each(['unknown', 'denied'])('drops a request if permission becomes %s before the List mounts', async (state) => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    states[2] = state;
    renderHook(useTaskCreationHandoff);
    states[2] = 'allowed';
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('drops a request if the destination project disappears or its read fails', async () => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    availableProjects = null;
    renderHook(useTaskCreationHandoff);
    availableProjects = projects;
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('does not replay when another navigation starts before the List can open the form', async () => {
    await renderHook(useTaskCreationHandoff).openInProject('2');
    const destination = router.asPath;
    router.events.emit('routeChangeStart', '/tasks/?projectId=__mine__');
    router.events.emit('routeChangeStart', destination);
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('clears cancelled navigations and ignores a direct List reload', async () => {
    router.push.mockResolvedValueOnce(false);
    await renderHook(useTaskCreationHandoff).openInProject('2');
    await renderHook(useTaskCreationHandoff).openInProject('2');
    expect(router.push).toHaveBeenCalledTimes(2);
    hooks.ref = { current: null };
    selectedProjectId = '2';
    expect(renderHook(useTaskCreationHandoff).consume('2')).toBe(false);
  });

  it('does not navigate without an authenticated scope', async () => {
    scopeKey = null;
    await renderHook(useTaskCreationHandoff).openInProject('2');
    expect(router.push).not.toHaveBeenCalled();
  });
});
