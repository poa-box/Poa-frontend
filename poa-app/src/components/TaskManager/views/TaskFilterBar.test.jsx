import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import TaskFilterBar from '@/components/TaskManager/views/TaskFilterBar';
import { TaskFilterProvider } from '@/components/TaskManager/views/useTaskFilters';

const state = vi.hoisted(() => ({ router: {}, canReview: false }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@chakra-ui/icons', () => ({ SearchIcon: () => null, SmallCloseIcon: () => null }));
vi.mock('next/router', () => ({ useRouter: () => state.router }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({}) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({}) }));
vi.mock('@/context/ProjectContext', () => ({
  useProjectContext: () => ({ projectsData: [{ id: 'one' }], hasReviewCapability: () => state.canReview }),
}));

let host;
const scope = { org: 'Test6', projectId: '__all__', view: 'list' };
const render = () => host.render(
  <TaskFilterProvider>
    <TaskFilterBar tasks={[{ columnId: 'open' }, { columnId: 'completed' }]} />
  </TaskFilterProvider>,
);

beforeEach(() => {
  host = createParityHost();
  state.router = { pathname: '/tasks', query: scope, replace: vi.fn() };
  state.canReview = false;
});
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it('keeps open work one click away and preserves review permissions in the chooser', async () => {
  await render();
  await host.click(host.button('Open to claim'));
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/tasks', query: { ...scope, filters: 'open' } }, undefined, { shallow: true });
  expect(host.button('Mine')).toBeUndefined();
  await host.click(host.button('Filters'));
  expect(host.button('Mine')).toBeDefined();
  expect(host.button('Bounty')).toBeDefined();
  expect(host.button('Expired')).toBeDefined();
  expect(host.button('Needs review')).toBeUndefined();
  state.canReview = true;
  await render();
  expect(host.button('Needs review')).toBeDefined();
});

it('shows deep-linked filters and clears only search and filters', async () => {
  state.router.query = { ...scope, filters: 'open,expired', q: 'library' };
  await render();
  expect(host.button('Expired')).toBeDefined();
  expect(host.container.textContent).toContain('0 of 2 tasks');
  await host.click(host.button('Clear'));
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/tasks', query: scope }, undefined, { shallow: true });
});

const search = () => host.nodes().find(node => node.tagName === 'INPUT');
afterEach(() => vi.useRealTimers());

it('combines a quick chip click with the pending search in one URL update', async () => {
  vi.useFakeTimers();
  await render();
  await host.change(search(), 'library');
  await host.click(host.button('Open to claim'));
  vi.advanceTimersByTime(250);
  expect(state.router.replace).toHaveBeenCalledTimes(1);
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/tasks', query: { ...scope, filters: 'open', q: 'library' } }, undefined, { shallow: true });
});

it('preserves a view change during the search debounce', async () => {
  vi.useFakeTimers();
  await render();
  await host.change(search(), 'library');
  state.router = { ...state.router, query: { ...scope, view: 'gantt' } };
  await render();
  vi.advanceTimersByTime(250);
  expect(state.router.replace).toHaveBeenCalledWith(
    { pathname: '/tasks', query: { ...scope, view: 'gantt', q: 'library' } }, undefined, { shallow: true });
});

it.each([{ org: 'Other' }, { projectId: 'two' }, { q: 'restored' }])(
  'discards pending search on navigation to %j', async change => {
    vi.useFakeTimers();
    await render();
    await host.change(search(), 'library');
    state.router = { ...state.router, query: { ...scope, ...change } };
    await render();
    vi.advanceTimersByTime(250);
    expect(state.router.replace).not.toHaveBeenCalled();
    expect(host.props(search()).value).toBe(change.q || '');
  });
