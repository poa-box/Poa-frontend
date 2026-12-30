import React, { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import SignupModal from '@/components/account/SignupModal';

const fixture = vi.hoisted(() => ({
  account: 'member-a', lookup: vi.fn(), availability: vi.fn(), register: vi.fn(), close: vi.fn(),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@chakra-ui/icons', () => ({ CheckIcon: () => null, WarningIcon: () => null }));
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: fixture.account }) }));
vi.mock('@/context/WalletContext', () => ({ useAccount: () => ({}) }));
vi.mock('@/util/crossChainUsername', () => ({
  findUsernameAcrossChains: fixture.lookup, isUsernameTakenGlobally: fixture.availability,
}));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3Services: () => ({
  user: { createNewUser: fixture.register },
}) }));

let host;
const open = () => host.render(<SignupModal isOpen executeWithNotification={async operation => operation()} onClose={fixture.close} />);
const enter = name => host.change(host.nodes().find(node => node.tagName === 'INPUT'), name);
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(500); });
const create = () => host.button('Create account');

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  fixture.account = 'member-a';
  fixture.lookup.mockResolvedValue({ username: null });
  fixture.availability.mockResolvedValue({ taken: false });
  host = createParityHost();
});

afterEach(async () => {
  await host.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('does no lookup while closed, supports retry and reuses a registered account', async () => {
  await host.render(<SignupModal isOpen={false} />);
  expect(fixture.lookup).not.toHaveBeenCalled();
  fixture.lookup.mockRejectedValueOnce(new Error()).mockResolvedValueOnce({ username: 'river' });
  await open();
  await host.click(host.button('Try again'));
  expect(host.container.textContent).toContain('river');
  expect(create()).toBeUndefined();
  expect(fixture.register).not.toHaveBeenCalled();
});

it('keeps creation disabled during the debounce and ignores stale results', async () => {
  const first = Promise.withResolvers();
  fixture.availability.mockReturnValueOnce(first.promise);
  await open();
  await enter('north');
  expect(create().disabled).toBe(true);
  await tick();
  await enter('south');
  await act(async () => { first.resolve({ taken: false }); });
  expect(create().disabled).toBe(true);
  await tick();
  expect(fixture.availability).toHaveBeenLastCalledWith('south', fixture.account);
  expect(create().disabled).toBe(false);
  expect(host.container.textContent).toContain('south is available');
  const form = host.nodes().find(node => host.props(node)?.onSubmit);
  fixture.register.mockResolvedValueOnce({ success: true });
  await act(async () => { await host.props(form).onSubmit({ preventDefault() {} }); });
  expect(fixture.register).toHaveBeenCalledExactlyOnceWith('south');
  expect(fixture.close).toHaveBeenCalledOnce();
});

it('never accepts the previous account lookup after a switch', async () => {
  const old = Promise.withResolvers();
  fixture.lookup.mockReturnValueOnce(old.promise);
  await open();
  fixture.account = 'member-b';
  await open();
  await act(async () => { old.resolve({ username: 'someone_else' }); });
  expect(host.container.textContent).not.toContain('someone_else');
  fixture.availability.mockResolvedValueOnce({ taken: true });
  await enter('taken');
  await tick();
  expect(create().disabled).toBe(true);
  expect(host.container.textContent).toContain('already taken');
});

it('retries a failed availability check without looking up the account again', async () => {
  fixture.availability.mockRejectedValueOnce(new Error());
  await open();
  await enter('river');
  await tick();
  await host.click(host.button('Try again'));
  expect(create().disabled).toBe(true);
  await tick();
  expect(create().disabled).toBe(false);
  expect(fixture.lookup).toHaveBeenCalledOnce();
  expect(fixture.availability).toHaveBeenCalledTimes(2);
});

it('does not carry a registration draft across accounts or a disconnect', async () => {
  await open();
  await enter('river');
  await tick();
  fixture.account = 'member-b';
  await open();
  await tick();
  expect(create().disabled).toBe(true);
  expect(fixture.availability).toHaveBeenCalledOnce();
  fixture.account = null;
  await open();
  expect(create()).toBeUndefined();
  expect(host.container.textContent).toContain('reconnect');
});
