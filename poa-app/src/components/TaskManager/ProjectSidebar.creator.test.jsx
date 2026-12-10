import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ orgId: 'org', creator: null, allowed: true, remove: null, notify: null, toast: null, delete: null, actions: [], open: null, cells: [], cursor: 0 }));
vi.mock('react', async importOriginal => {
  const actual = await importOriginal();
  const useState = initial => {
    const index = state.cursor++;
    if (!(index in state.cells)) state.cells[index] = initial;
    return [state.cells[index], value => { state.cells[index] = typeof value === 'function' ? value(state.cells[index]) : value; }];
  };
  return { ...actual, useState, default: { ...actual, useState } };
});
vi.mock('@chakra-ui/react', async () => { const chakra = (await import('@/test/mockChakra')).mockChakra(state.actions); chakra.useToast = () => state.toast; return chakra; });
vi.mock('@/components/TaskManager/TaskDragProvider', () => ({ default: ({ children }) => children }));
vi.mock('@/components/TaskManager/DraggableProject', () => ({ default: props => { state.delete = props.onDeleteProject; return null; } }));
vi.mock('@/components/TaskManager/FolderedProjectList', () => ({ default: () => null }));
vi.mock('@/components/TaskManager/TrashBin', () => ({ default: () => null }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3: () => ({ task: { deleteProject: state.remove }, executeWithNotification: state.notify, isReady: true }) }));
vi.mock('@/context/dataBaseContext', () => ({ useDataBaseContext: () => ({}) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ userData: { hatIds: ['legacy'] } }) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: '0x' + '2'.repeat(40) }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ taskManagerContractAddress: '0x' + '1'.repeat(40), orgId: state.orgId, subgraphUrl: 'https://offline.test', orgChainId: 100, creatorHatIds: ['legacy'] }) }));
vi.mock('@/context/ProjectContext', () => ({ useProjectContext: () => ({ projectsData: [{ id: 'project', columns: [] }], projectCreator: state.creator,
  assertProjectCreator: () => { if (!state.creator?.value) throw new Error('Unavailable'); },
  getTaskActions: () => ({ deleteProject: { state: state.allowed ? 'allowed' : 'unknown' } }) }) }));
import ProjectSidebar from '@/components/TaskManager/ProjectSidebar';
const render = () => { state.cursor = 0; return renderToStaticMarkup(<ProjectSidebar projects={[{ id: 'project', name: 'A project' }]} selectedProject="project" onOpenCreateModal={state.open} />); };
beforeEach(() => { state.orgId = 'org'; state.cells = []; state.actions.length = 0; state.open = vi.fn(); state.creator = { state: 'unknown' }; state.allowed = true; state.remove = vi.fn(async () => ({ success: true })); state.notify = vi.fn(async fn => fn()); state.toast = vi.fn(); });
it('uses the core-derived creator gate rather than the matching historical role arrays', () => {
  render(); state.actions.findLast(action => action.children === 'Create Project').onClick();
  expect(state.open).not.toHaveBeenCalled(); expect(state.toast).toHaveBeenCalled();
  state.creator = { state: 'known', value: true };
  render(); state.actions.findLast(action => action.children === 'Create Project').onClick();
  expect(state.open).toHaveBeenCalledOnce();
});
it('requires manage mode and confirmation, then rechecks authority before the service boundary', async () => {
  state.creator = { state: 'known', value: true };
  render(); await state.delete('project');
  expect(state.remove).not.toHaveBeenCalled();
  state.actions.findLast(action => action.children === 'Manage projects').onClick();
  render(); await state.delete('project');
  expect(state.remove).not.toHaveBeenCalled();
  expect(render()).toContain('Delete “A project”?');
  await state.actions.findLast(action => action.children === 'Delete project').onClick();
  expect(state.remove).toHaveBeenCalledWith('0x' + '1'.repeat(40), 'project', { assertCurrent: expect.any(Function) });
  state.remove.mockClear(); state.notify.mockImplementation(async fn => { state.allowed = false; return fn(); });
  render(); await state.delete('project'); render();
  await expect(state.actions.findLast(action => action.children === 'Delete project').onClick()).rejects.toThrow('Project permissions changed');
  expect(state.remove).not.toHaveBeenCalled();
});

it('never confirms a deletion authored in another organization', async () => {
  state.creator = { state: 'known', value: true };
  render(); state.actions.findLast(action => action.children === 'Manage projects').onClick();
  render(); await state.delete('project'); render();
  state.orgId = 'other'; render();
  await state.actions.findLast(action => action.children === 'Delete project').onClick();
  expect(state.remove).not.toHaveBeenCalled();
});
