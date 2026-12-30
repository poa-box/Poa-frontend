import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import ViewSwitcher from '@/components/TaskManager/ViewSwitcher';

const mode = vi.hoisted(() => ({ viewMode: 'board', setViewMode: vi.fn() }));
vi.mock('@/components/TaskManager/views/useViewMode', () => ({ useViewMode: () => mode }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: {} }) }));
vi.mock('@chakra-ui/react', () => ({ Button: 'button', HStack: 'div', useToast: () => () => {} }));

let host;
beforeEach(() => {
  host = createParityHost();
  mode.viewMode = 'board';
  mode.setViewMode.mockClear();
});
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it.each([
  ['ArrowLeft', false, 'Gantt'],
  ['ArrowRight', false, 'List'],
  ['End', false, 'Gantt'],
  ['ArrowLeft', true, 'List'],
])('moves focus and selection together on %s (mobile %s)', async (key, mobile, label) => {
  await host.render(<ViewSwitcher isMobile={mobile} />);
  const board = host.button('Board');
  const next = host.button(label);
  next.focus = vi.fn();
  expect(host.props(board).tabIndex).toBe(0);
  expect(host.props(next).tabIndex).toBe(-1);
  const preventDefault = vi.fn();
  host.props(board).onKeyDown({ key, preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(next.focus).toHaveBeenCalledOnce();
  expect(mode.setViewMode).toHaveBeenCalledWith(label.toLowerCase());
  mode.viewMode = label.toLowerCase();
  await host.render(<ViewSwitcher isMobile={mobile} />);
  expect(host.props(next).tabIndex).toBe(0);
  expect(host.props(next)['aria-selected']).toBe(true);
});
