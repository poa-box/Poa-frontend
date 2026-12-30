import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TaskCard from '@/components/TaskManager/TaskCard';
import TaskRow from '@/components/TaskManager/views/list/TaskRow';
import { resolveTokenLabel } from '@/util/tokenLabel';
const state = vi.hoisted(() => ({ label: undefined, push: null, actions: [] }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra();
  chakra.Box = function CardBox({ children, ...props }) {
    if (props['data-tour']) state.actions.push(props);
    return <div role={props.role}>{children}</div>;
  };
  chakra.Text = function CardText({ children, as, ...props }) {
    if (as !== 'button') return <span>{children}</span>;
    state.actions.push(props);
    return <button type={props.type} aria-label={props['aria-label']}>{children}</button>;
  };
  return chakra;
});
vi.mock('react-dnd', () => ({ useDrag: () => [{ isDragging: false }, () => {}] }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: { view: 'board', q: 'care' }, push: state.push }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ tokenLabel: state.label }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useTaskIndicators', () => ({ useTaskIndicators: () => ({ isMine: false, needsMyReview: false }) }));
vi.mock('@/hooks/useNow', () => ({ useNow: () => 0 }));
vi.mock('@/components/common/UserIdentity', () => ({ default: () => <a href="#profile">Assigned member</a> }));

describe('task card metadata', () => {
  it.each([undefined, resolveTokenLabel({ useTokenSymbol: false, symbol: 'MiXeD' }),
    resolveTokenLabel({ useTokenSymbol: true, symbol: 'MiXeD' }),
    resolveTokenLabel({ useTokenSymbol: true, symbol: '' })])('retains zero reward, full description, completion and assignee for %s', label => {
    state.label = label;
    const description = 'A meaningful description that is longer than the former fifty character cutoff and remains available to assistive technology.';
    for (const isMobile of [false, true]) {
      const html = renderToStaticMarkup(<TaskCard isMobile={isMobile} columnId="completed" task={{ id: 'task', projectId: 'project', name: 'Careful work', description, Payout: 0, estHours: 1, claimedBy: '0x123' }} />);
      expect(html).toContain(`0 ${label || 'Shares'}`);
      expect(html).toContain(description);
      expect(html).toContain('Completed');
      expect(html).toContain('Assigned member');
      expect(html).toContain('Open task: Careful work');
    }
  });
});

afterEach(() => vi.unstubAllGlobals());

it.each([
  [TaskCard, false], [TaskCard, true], [TaskRow, false], [TaskRow, true],
])('keeps task activation separate from the assignee link and text selection in %s (mobile %s)', (Component, isMobile) => {
  state.actions.length = 0;
  state.push = vi.fn();
  const task = { id: 'task', projectId: 'project', name: 'Careful work', claimedBy: '0x123', columnId: 'inProgress' };
  const html = renderToStaticMarkup(<Component columnId="inProgress" isMobile={isMobile} task={task} />);
  expect(html).not.toContain('role="button"');
  expect(html).toMatch(/<button type="button" aria-label="Open task:? Careful work">Careful work<\/button>.*<a href=/);
  const [container, title] = state.actions;
  expect(container.onKeyDown).toBeUndefined();

  const selection = { isCollapsed: false };
  vi.stubGlobal('window', { getSelection: () => selection });
  const body = { detail: 1, target: { closest: () => null } };
  container.onClick(body);
  title.onClick(body);
  expect(state.push).not.toHaveBeenCalled();
  title.onClick({ detail: 0 }); // Native keyboard activation.
  selection.isCollapsed = true;
  container.onClick({ detail: 1, target: { closest: () => ({}) } });
  expect(state.push).toHaveBeenCalledOnce();
  container.onClick(body);
  expect(state.push).toHaveBeenCalledTimes(2);
  expect(state.push).toHaveBeenCalledWith({
    pathname: '/tasks/', query: { task: 'task', projectId: 'project', view: 'board', q: 'care', org: 'Test6' },
  }, undefined, { shallow: true });
});
