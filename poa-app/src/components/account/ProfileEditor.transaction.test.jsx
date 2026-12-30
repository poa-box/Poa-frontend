import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { utils } from 'ethers';
import { createParityHost } from '@/test/parityHost';
import { executeUsernameUpdate } from '@/services/web3/core/accountActions';
import ProfileEditor from '@/components/account/ProfileEditor';

const fixture = vi.hoisted(() => ({
  auth: {}, po: {}, user: {}, setName: vi.fn(), execute: vi.fn(), updateProfile: vi.fn(),
  add: vi.fn(), update: vi.fn(), emit: vi.fn(), wait: vi.fn(), toast: vi.fn(),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra(fixture.toast));
vi.mock('@/components/account/AvatarUpload', () => ({ default: () => null }));
vi.mock('@/context/authState', () => ({ useAuth: () => fixture.auth }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => fixture.po }));
vi.mock('@/context/NotificationContext', () => ({ useNotification: () => ({ addNotification: fixture.add, updateNotification: fixture.update }) }));
vi.mock('@/context/RefreshContext', async original => ({ ...await original(), useRefreshEmit: () => ({ emit: fixture.emit }) }));
vi.mock('@/util/waitForSubgraph', () => ({ waitForSubgraphBlock: (...args) => fixture.wait(...args) }));
vi.mock('@/hooks/useProfileUpdate', () => ({ useProfileUpdate: () => ({
  updateProfile: fixture.updateProfile, isUpdating: false, step: 'idle', reset: vi.fn(),
}) }));
vi.mock('@/hooks/useWeb3Services', async () => {
  const { useTransactionWithNotification } = await import('@/hooks/useTransactionWithNotification');
  return { useWeb3: () => ({ user: fixture.user, isReady: true, getNotReadyMessage: () => 'Loading', ...useTransactionWithNotification() }) };
});

const ACCOUNT = '0x1111111111111111111111111111111111111111';
const REGISTRY = '0x2222222222222222222222222222222222222222';
const source = { account: ACCOUNT, contract: REGISTRY, chainId: 100, endpoint: 'https://registered.test', indexed: true, snapshot: 'latest', method: 'graph' };
const receipt = { success: true, txHash: 'synthetic-hash', blockNumber: 42 };
const account = {
  globalUsername: 'member', hasAccount: true, isLoading: false, isUnavailable: false,
  profileMetadata: { bio: 'Original bio' }, applyConfirmedProfile: vi.fn(),
};
let host;
const render = (props = {}) => host.render(<ProfileEditor account={account} onUsernameChange={fixture.setName} {...props} />);
const username = () => host.nodes().find(node => node.tagName === 'INPUT');
const bio = () => host.nodes().find(node => node.tagName === 'TEXTAREA');
const save = () => host.button('Save changes');

beforeEach(() => {
  vi.clearAllMocks();
  fixture.auth = { accountAddress: ACCOUNT, authType: 'eoa', isAuthenticated: true, isAuthHydrated: true, sessionGeneration: 1 };
  fixture.po = { orgId: 'another-org', orgChainId: 42161, subgraphUrl: 'https://org.test' };
  fixture.add.mockReturnValue('pending-1');
  fixture.wait.mockResolvedValue();
  fixture.execute.mockResolvedValue(receipt);
  fixture.updateProfile.mockResolvedValue('profile-hash');
  const factory = { createWritable: (address, abi) => ({ address, interface: new utils.Interface(abi) }) };
  fixture.user = { changeUsername: (name, options) => executeUsernameUpdate({
    username: name, options, guard: () => {}, resolveSource: async () => ({ source }),
    createHost: async () => ({ factory, manager: { execute: fixture.execute } }),
  }) };
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); }));
  host = createParityHost();
});
afterEach(async () => {
  await host.unmount();
  expect(fetch).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
});

describe('profile editor username and profile saves', () => {
  it.each(['organization', 'global'])('refreshes the selected registration after a username-only edit in the %s profile', async surface => {
    if (surface === 'global') fixture.po = {};
    const indexed = Promise.withResolvers();
    fixture.wait.mockReturnValueOnce(indexed.promise);
    const onClose = vi.fn();
    await render(surface === 'global' ? { onUsernameChange: undefined } : { isOpen: true, onClose });
    expect(host.props(username()).value).toBe('member');
    expect(save().disabled).toBe(true);
    await host.change(username(), 'New_member');
    expect(save().disabled).toBe(false);
    await host.click(save());
    expect(fixture.execute).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ address: REGISTRY }), 'changeUsername', ['New_member'], { value: '0' });
    expect(fixture.updateProfile).not.toHaveBeenCalled();
    expect(account.applyConfirmedProfile).toHaveBeenCalledExactlyOnceWith({ username: 'New_member' });
    expect(fixture.wait).toHaveBeenCalledExactlyOnceWith(source.endpoint, 42);
    expect(fixture.emit).not.toHaveBeenCalled();
    if (surface === 'organization') {
      expect(fixture.setName).toHaveBeenCalledExactlyOnceWith('New_member');
      expect(onClose).toHaveBeenCalledOnce();
      await render({ isOpen: false, onClose });
      expect(username()).toBeUndefined();
    } else {
      expect(fixture.setName).not.toHaveBeenCalled();
    }
    await act(async () => { indexed.resolve(); });
    expect(fixture.emit).toHaveBeenCalledExactlyOnceWith('user:username_changed', {
      address: ACCOUNT, transactionHash: receipt.txHash, chainId: source.chainId, subgraphUrl: source.endpoint,
    });
  });

  it('discards canceled changes and keeps existing links when only a bio is cleared', async () => {
    const existing = { ...account, profileMetadata: { bio: 'Original bio', github: 'member' } };
    const onClose = vi.fn();
    await render({ account: existing, isOpen: true, onClose });
    await host.change(username(), 'discard_me');
    await host.change(bio(), 'Discarded draft');
    await host.click(host.button('Cancel'));
    expect(onClose).toHaveBeenCalledOnce();
    await render({ account: existing, isOpen: false, onClose });
    await render({ account: existing, isOpen: true, onClose });
    expect(host.props(username()).value).toBe('member');
    expect(host.props(bio()).value).toBe('Original bio');
    await host.change(bio(), '');
    await host.click(save());
    expect(fixture.updateProfile).toHaveBeenCalledExactlyOnceWith({ github: 'member' });
    expect(fixture.execute).not.toHaveBeenCalled();
  });

  it.each(['isUnavailable', 'isLoading'])('blocks writes while account %s is true and preserves the draft', async flag => {
    await render();
    await host.change(username(), 'new_member');
    await render({ account: { ...account, [flag]: true } });
    expect(save().disabled).toBe(true);
    await host.click(save());
    expect(fixture.execute).not.toHaveBeenCalled();
    await render();
    expect(host.props(username()).value).toBe('new_member');
    expect(save().disabled).toBe(false);
  });

  it('only writes metadata when the username is unchanged', async () => {
    await render();
    await host.change(bio(), 'Updated bio');
    await host.click(save());
    expect(fixture.updateProfile).toHaveBeenCalledExactlyOnceWith({ bio: 'Updated bio' });
    expect(account.applyConfirmedProfile).toHaveBeenCalledExactlyOnceWith({ profileMetadata: { bio: 'Updated bio' } });
    expect(fixture.execute).not.toHaveBeenCalled();
    expect(fixture.setName).not.toHaveBeenCalled();
  });

  it('submits once for repeated saves and keeps valid fields when a saved link is malformed', async () => {
    await render({ account: { ...account, profileMetadata: { website: {}, github: 'alice' } } });
    await host.change(bio(), 'Updated bio');
    const submit = host.props(save()).onClick;
    await act(async () => { await Promise.all([submit(), submit()]); });
    expect(fixture.updateProfile).toHaveBeenCalledExactlyOnceWith({ bio: 'Updated bio', github: 'alice' });
  });

  it('prevents saving an invalid username even when other changes are valid', async () => {
    await render();
    await host.change(bio(), 'Updated bio');
    for (const invalid of ['', 'ab', 'two words', 'a-b']) {
      await host.change(username(), invalid);
      expect(save().disabled).toBe(true);
    }
    await host.change(username(), 'valid_name');
    expect(save().disabled).toBe(false);
  });

  it.each(['member', 'new_member'])('retries only the unfinished bio when the refreshed username is %s', async refreshedName => {
    fixture.updateProfile.mockRejectedValueOnce(new Error('Check the status before trying again.'));
    await render();
    await host.change(username(), 'new_member');
    await host.change(bio(), 'Updated bio');
    await host.click(save());
    expect(fixture.setName).toHaveBeenCalledExactlyOnceWith('new_member');
    expect(host.container.textContent).toContain('Your username was saved. Check the status before trying again.');
    expect(fixture.updateProfile).toHaveBeenCalledExactlyOnceWith({ bio: 'Updated bio' });
    await render({ account: { ...account, globalUsername: refreshedName, profileMetadata: { ...account.profileMetadata } } });
    expect(host.props(bio()).value).toBe('Updated bio');
    expect(save().disabled).toBe(false);
    await host.click(save());
    expect(fixture.execute).toHaveBeenCalledOnce();
    expect(fixture.updateProfile).toHaveBeenCalledTimes(2);
    expect(fixture.updateProfile).toHaveBeenLastCalledWith({ bio: 'Updated bio' });
  });

  it('leaves both drafts editable when a username save returns no receipt', async () => {
    fixture.execute.mockResolvedValueOnce(null);
    await render();
    await host.change(username(), 'new_member');
    await host.change(bio(), 'Updated bio');
    await host.click(save());
    expect(fixture.execute).toHaveBeenCalledOnce();
    expect(fixture.setName).not.toHaveBeenCalled();
    expect(fixture.emit).not.toHaveBeenCalled();
    expect(fixture.updateProfile).not.toHaveBeenCalled();
    expect(host.props(username()).value).toBe('new_member');
    expect(host.props(bio()).value).toBe('Updated bio');
    expect(save().disabled).toBe(false);
  });

  it('rejects a captured save callback after a switch to an unregistered account', async () => {
    await render();
    await host.change(username(), 'new_member');
    const staleSave = host.props(save()).onClick;
    fixture.auth = { ...fixture.auth, accountAddress: REGISTRY, sessionGeneration: 2 };
    await render({ account: { ...account, globalUsername: null, hasAccount: false, profileMetadata: null } });
    if (bio()) expect(host.props(bio()).value).toBe('');
    if (username()) expect(host.props(username()).value).toBe('');
    await act(async () => { await staleSave(); });
    expect(fixture.execute).not.toHaveBeenCalled();
    expect(fixture.setName).not.toHaveBeenCalled();
  });

  it('never applies a pending result or starts a second write after the account changes', async () => {
    const pending = Promise.withResolvers();
    fixture.execute.mockReturnValueOnce(pending.promise);
    await render();
    await host.change(username(), 'new_member');
    await host.change(bio(), 'Updated bio');
    let submitted;
    await act(async () => { submitted = host.props(save()).onClick(); });
    expect(fixture.execute).toHaveBeenCalledOnce();
    fixture.auth = { ...fixture.auth, accountAddress: REGISTRY, sessionGeneration: 2 };
    await render({ account: { ...account, globalUsername: 'another_member' } });
    await act(async () => { pending.resolve(receipt); await submitted; });
    expect(host.props(username()).value).toBe('another_member');
    expect(fixture.setName).not.toHaveBeenCalled();
    expect(fixture.updateProfile).not.toHaveBeenCalled();
    expect(fixture.emit).not.toHaveBeenCalled();
    expect(fixture.update).toHaveBeenCalledWith('pending-1', expect.stringContaining('earlier action'), 'error');
  });
});
