import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import Navbar from '@/components/landing/Navbar';

const state = vi.hoisted(() => ({ focus: vi.fn(), buttons: [] }));
vi.mock('next/link', () => ({ default: 'a' }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra(state.buttons);
  chakra.useDisclosure = () => ({
    isOpen: state.open,
    onToggle: () => { state.open = !state.open; },
    onClose: () => { state.open = false; },
  });
  chakra.Box = props => {
    if (props.as === 'nav') state.nav = props;
    if (props.id) state.panel = props;
    return props.children;
  };
  chakra.IconButton = React.forwardRef(function Toggle(props, ref) {
    ref.current = { focus: state.focus };
    state.toggle = props;
    return null;
  });
  return chakra;
});

function render(props = {}) {
  state.buttons.length = 0;
  renderToStaticMarkup(<Navbar mounted {...props} />);
}

beforeEach(() => {
  state.open = false;
  state.focus.mockClear();
});

it('associates the toggle and panel, then restores focus on Escape', () => {
  render();
  expect(state.toggle['aria-controls']).toBe(state.panel.id);
  expect(state.toggle['aria-expanded']).toBe(false);
  expect(state.panel.hidden).toBe(true);
  state.toggle.onClick();
  render();
  expect(state.toggle['aria-expanded']).toBe(true);
  expect(state.panel.hidden).toBe(false);
  state.nav.onKeyDown({ key: 'Escape', preventDefault: vi.fn() });
  expect(state.open).toBe(false);
  expect(state.focus).toHaveBeenCalledOnce();
});

it('closes the mobile disclosure and restores focus before opening the account menu', () => {
  const onClick = vi.fn();
  state.open = true;
  render({ isAuthenticated: true, accountMenuItem: { text: 'My Account', onClick } });
  expect(state.buttons.map(button => button.children)).toEqual(['My Account', 'My Account']);
  state.buttons[1].onClick();
  expect(state.open).toBe(false);
  expect(state.focus).toHaveBeenCalledBefore(onClick);
  expect(onClick).toHaveBeenCalledOnce();
});

it('disables pending account actions and preserves signed-out sign in', () => {
  render({ isAuthenticated: true, accountMenuItem: { text: 'Loading…' } });
  expect(state.buttons.map(button => button.isDisabled)).toEqual([true, true]);
  render({ isConnected: true, accountMenuItem: { text: 'Sign Up' } });
  expect(state.buttons).toHaveLength(0);
  const onSignInOpen = vi.fn();
  render({ onSignInOpen });
  state.buttons[0].onClick();
  expect(onSignInOpen).toHaveBeenCalledOnce();
});
