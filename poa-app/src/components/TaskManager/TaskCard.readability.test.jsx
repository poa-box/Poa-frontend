import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import TaskCard from '@/components/TaskManager/TaskCard';
import { resolveTokenLabel } from '@/util/tokenLabel';
const state = vi.hoisted(() => ({ label: undefined, push: null, actions: [] }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra();
  chakra.Box = function CardBox({ children, ...props }) {
    if (props.onKeyDown) state.actions.push(props);
    return <div aria-label={props['aria-label']}>{children}</div>;
  };
  return chakra;
});
vi.mock('react-dnd', () => ({ useDrag: () => [{ isDragging: false }, () => {}] }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: { view: 'board', q: 'care' }, push: state.push }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ tokenLabel: state.label }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useTaskIndicators', () => ({ useTaskIndicators: () => ({ isMine: false, needsMyReview: false }) }));
vi.mock('@/hooks/useNow', () => ({ useNow: () => 0 }));
vi.mock('@/components/common/UserIdentity', () => ({ default: () => <span>Assigned member</span> }));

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

it('opens from the card keyboard target without intercepting nested controls', () => {
  state.actions.length = 0;
  state.push = vi.fn();
  renderToStaticMarkup(<TaskCard columnId="open" task={{ id: 'task', projectId: 'project', name: 'Careful work' }} />);
  const card = state.actions.find(action => action['aria-label'] === 'Open task: Careful work');
  const target = {};
  const preventDefault = vi.fn();
  card.onKeyDown({ key: 'Enter', target: {}, currentTarget: target, preventDefault });
  expect(state.push).not.toHaveBeenCalled();
  expect(preventDefault).not.toHaveBeenCalled();
  for (const key of ['Enter', ' ']) card.onKeyDown({ key, target, currentTarget: target, preventDefault });
  expect(state.push).toHaveBeenCalledTimes(2);
});
