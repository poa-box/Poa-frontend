import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import TaskBoardMobile from '@/components/TaskManager/TaskBoardMobile';

const clearAll = vi.hoisted(() => vi.fn());
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@chakra-ui/icons', () => ({ AddIcon: () => null }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: { projectId: 'one' } }) }));
vi.mock('@/context/ProjectContext', () => ({ useProjectContext: () => ({
  projectsData: [{ id: 'one' }],
  getTaskActions: () => ({ create: { state: 'allowed' }, createAndAssign: { state: 'denied' } }),
}) }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({}) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({}) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({}) }));
vi.mock('@/context/TaskBoardContext', () => ({ useTaskBoard: () => ({}) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useTaskDrafts', () => ({ useTaskDrafts: () => ({ draftsForProject: () => [] }) }));
vi.mock('@/hooks/useSwipeNavigation', () => ({ useSwipeNavigation: () => ({ activeIndex: 0 }) }));
vi.mock('@/hooks/useNow', () => ({ useNow: () => 0 }));
vi.mock('react-dnd', () => ({ useDrop: () => [{}] }));
vi.mock('@/components/TaskManager/TaskCard', () => ({ default: () => null }));
vi.mock('@/components/TaskManager/TaskDragProvider', () => ({ default: ({ children }) => children }));
vi.mock('@/components/TaskManager/ColumnTabBar', () => ({ default: () => null }));
vi.mock('@/components/TaskManager/deferredTaskDialogs', () => ({
  AddTaskModal: ({ isOpen }) => isOpen ? <div>Creating task</div> : null,
}));
vi.mock('@/components/TaskManager/views/useTaskFilters', () => ({
  useTaskFilters: () => ({ isFiltering: true, predicate: () => false, clearAll }),
}));

let host;
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it('keeps Add task and Clear filters working when the mobile board has no matches', async () => {
  host = createParityHost();
  await host.render(<TaskBoardMobile taskColumns={[{ id: 'open', title: 'Open', tasks: [] }]} />);
  await host.click(host.nodes().find(node => host.props(node)?.['aria-label'] === 'Add task'));
  expect(host.container.textContent).toContain('Creating task');
  await host.click(host.button('Clear filters'));
  expect(clearAll).toHaveBeenCalledOnce();
});
