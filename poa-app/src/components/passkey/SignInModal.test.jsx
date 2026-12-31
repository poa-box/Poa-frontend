import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import SignInModal from '@/components/passkey/SignInModal';

const actions = vi.hoisted(() => ({
  connectPasskey: vi.fn(),
  ensureRuntime: vi.fn(),
  preloadRuntime: vi.fn(),
  openConnectModal: vi.fn(),
}));

vi.mock('@/context/authState', () => ({ useAuth: () => actions }));
vi.mock('@/context/WalletContext', () => ({ useWalletUI: () => actions }));
vi.mock('@/components/shared/useOnboardingColors', () => ({ default: () => ({}) }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/parityHost')).parityChakra();
  chakra.Button = function Button({ children, isDisabled, isLoading, onClick, onMouseEnter, onFocus }) {
    return (
      <button disabled={isDisabled || isLoading} onClick={onClick} onMouseEnter={onMouseEnter} onFocus={onFocus}>
        {children}
      </button>
    );
  };
  return chakra;
});

let host;
const onClose = vi.fn();
const onSuccess = vi.fn();
const render = props => host.render(
  <SignInModal isOpen variant="marketing" onClose={onClose} onSuccess={onSuccess} {...props} />
);
const buttons = () => host.nodes().filter(node => node.tagName === 'BUTTON');

beforeEach(() => {
  vi.clearAllMocks();
  host = createParityHost();
});

afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it('only offers configured actions and prepares both sign-in methods on intent', async () => {
  await render();
  expect(host.container.textContent).toContain('Sign in to Poa');
  const [passkey, wallet] = buttons();
  expect(buttons()).toHaveLength(2);
  expect(actions.preloadRuntime).not.toHaveBeenCalled();
  host.props(passkey).onFocus();
  host.props(wallet).onMouseEnter();
  expect(actions.preloadRuntime).toHaveBeenCalledTimes(2);
  await host.click(passkey);
  expect(actions.ensureRuntime).toHaveBeenCalledBefore(actions.connectPasskey);
  expect(onClose).toHaveBeenCalledBefore(onSuccess);
});

it('leaves the choice available after wallet launch fails and closes only on success', async () => {
  actions.openConnectModal.mockRejectedValueOnce(new Error('Unavailable'));
  await render();
  await host.click(buttons()[1]);
  expect(host.container.textContent).toContain('Couldn’t open wallets');
  expect(onClose).not.toHaveBeenCalled();
  await host.click(buttons()[1]);
  expect(onClose).toHaveBeenCalledOnce();
  expect(onSuccess).not.toHaveBeenCalled();
});

it('cancels a pending passkey request before opening account creation', async () => {
  const create = vi.fn();
  let release;
  actions.ensureRuntime.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
  await render({ onCreateAccount: create });
  const [passkey, wallet, signup] = buttons();
  let signingIn;
  act(() => { signingIn = host.props(passkey).onClick(); });
  expect(wallet.disabled).toBe(true);
  await host.click(signup);
  expect(onClose).toHaveBeenCalledBefore(create);
  release();
  await act(() => signingIn);
  expect(actions.connectPasskey).not.toHaveBeenCalled();
  expect(onSuccess).not.toHaveBeenCalled();
});

it.each([
  ['join', 'Welcome back', 'Use a wallet instead'],
  [undefined, 'Sign In', 'Connect Wallet'],
])('retains the original %s sign-in choices', async (variant, title, wallet) => {
  await render({ variant });
  expect(host.container.textContent).toContain(title);
  expect(host.container.textContent).toContain(wallet);
  expect(buttons()).toHaveLength(2);
});
