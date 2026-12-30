import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { resetVoteConfirmations, useVoteDraft } from '@/hooks/useVoteDraft';

const po = vi.hoisted(() => ({ orgId: 'a', orgChainId: 100 }));
const auth = vi.hoisted(() => ({ accountAddress: 'River', isAuthHydrated: true }));
vi.mock('@/context/authState', () => ({ useAuth: () => auth }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => po }));

let host, storage, draft;
function Probe(props) {
  const value = useVoteDraft(props);
  React.useEffect(() => { draft = value; }, [value]);
  return null;
}

describe('vote draft persistence', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    host = createParityHost();
    po.orgId = 'a';
    po.orgChainId = 100;
    auth.accountAddress = 'River';
    auth.isAuthHydrated = true;
    storage = window.localStorage = { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() };
  });
  afterEach(async () => {
    await host.unmount();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('coalesces keystrokes and saves the final edit once even on immediate close', async () => {
    await host.render(<Probe isOpen proposal={{ name: 'A' }} />);
    vi.advanceTimersByTime(480);
    await host.render(<Probe isOpen proposal={{ name: 'AB' }} />);
    vi.advanceTimersByTime(100);
    expect(storage.setItem).not.toHaveBeenCalled();
    await host.render(<Probe isOpen={false} proposal={{}} />);
    expect(storage.setItem).toHaveBeenCalledWith('poa:voteDraft:a:100:river', '{"name":"AB"}');
    vi.advanceTimersByTime(600);
    expect(storage.setItem).toHaveBeenCalledTimes(1);
  });

  it('flushes the previous organization and loads the new draft on scope change', async () => {
    await host.render(<Probe isOpen proposal={{ roleFormV2: { name: 'Builders' } }} />);
    po.orgId = 'b';
    storage.getItem.mockReturnValue('{"name":"Welcome"}');
    await host.render(<Probe isOpen proposal={{}} />);
    expect(storage.setItem).toHaveBeenCalledWith('poa:voteDraft:a:100:river', '{"roleFormV2":{"name":"Builders"}}');
    expect(draft.pendingDraft).toEqual({ name: 'Welcome' });
    await host.render(<Probe isOpen proposal={{ name: 'B' }} />);
    vi.advanceTimersByTime(500);
    expect(storage.setItem).toHaveBeenLastCalledWith('poa:voteDraft:b:100:river', '{"name":"B"}');
  });

  it.each([
    { type: 'setter', setterTemplate: 'new-rule', name: 'Update rules' },
    { type: 'transferFunds', transferAddress: 'pool', transferToken: 'currency' },
  ])('protects a saved poll from an untouched $type deep link and its planning reads', async prefill => {
    storage.getItem.mockReturnValue('{"name":"Saved poll"}');
    await host.render(<Probe isOpen deepLinkedOpen proposal={prefill} />);
    await host.render(<Probe isOpen deepLinkedOpen proposal={{ ...prefill, transferSourceLabel: 'Updated' }} />);
    vi.advanceTimersByTime(600);
    expect(draft.pendingDraft.name).toBe('Saved poll');
    await host.render(<Probe isOpen={false} proposal={prefill} />);
    expect(storage.setItem).not.toHaveBeenCalled();
    await host.render(<Probe isOpen deepLinkedOpen proposal={prefill} />);
    await host.render(<Probe isOpen deepLinkedOpen proposal={{ ...prefill, name: 'Edited' }} />);
    await host.render(<Probe isOpen={false} proposal={{}} />);
    expect(storage.setItem).toHaveBeenCalledExactlyOnceWith('poa:voteDraft:a:100:river', JSON.stringify({ ...prefill, name: 'Edited' }));
  });

  it('requires a resolved account and isolates the same org across accounts and chains', async () => {
    auth.isAuthHydrated = false;
    await host.render(<Probe isOpen proposal={{}} />);
    expect(storage.getItem).not.toHaveBeenCalled();
    auth.isAuthHydrated = true;
    await host.render(<Probe isOpen proposal={{ name: 'One' }} />);
    auth.accountAddress = 'Fern';
    await host.render(<Probe isOpen proposal={{ name: 'Two' }} />);
    po.orgChainId = 42;
    await host.render(<Probe isOpen proposal={{}} />);
    expect(storage.setItem.mock.calls).toEqual([
      ['poa:voteDraft:a:100:river', '{"name":"One"}'],
      ['poa:voteDraft:a:100:fern', '{"name":"Two"}'],
    ]);
    expect(storage.getItem).toHaveBeenCalledWith('poa:voteDraft:a:42:fern');
    expect(draft.pendingDraft).toBeNull();
  });

  it('only migrates legacy work on explicit restore and drops prior approval to block people', async () => {
    const legacy = { name: 'Vote', electionConfirmBans: true, roleRemovalConfig: {
      subjectId: '8', members: [{ address: 'river', ban: true }], confirmBans: true, liveReconciled: true,
    } };
    const sanitized = resetVoteConfirmations(legacy);
    expect(sanitized).toEqual({ ...legacy, electionConfirmBans: false,
      roleRemovalConfig: { ...legacy.roleRemovalConfig, confirmBans: false, liveReconciled: false } });
    expect(legacy.roleRemovalConfig.confirmBans).toBe(true);
    storage.getItem.mockImplementation(key => key === 'poa:voteDraft:a' ? JSON.stringify(legacy) : null);
    await host.render(<Probe isOpen proposal={{}} />);
    expect(draft.pendingDraft).toEqual(sanitized);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
    await act(() => draft.markRestored());
    expect(storage.setItem).toHaveBeenCalledWith('poa:voteDraft:a:100:river', JSON.stringify(sanitized));
    expect(storage.removeItem).toHaveBeenCalledWith('poa:voteDraft:a');
    await host.render(<Probe isOpen proposal={sanitized} />);
    await host.render(<Probe isOpen proposal={{ ...legacy, name: 'Updated' }} />);
    await host.render(<Probe isOpen={false} proposal={{}} />);
    expect(JSON.parse(storage.setItem.mock.calls.at(-1)[1])).toEqual({ ...sanitized, name: 'Updated' });
  });

  it('leaves the original legacy draft intact if its scoped copy cannot be saved', async () => {
    storage.getItem.mockImplementation(key => key === 'poa:voteDraft:a' ? '{"name":"Saved"}' : null);
    storage.setItem.mockImplementation(() => { throw new Error('Storage unavailable'); });
    await host.render(<Probe isOpen proposal={{}} />);
    await act(() => draft.markRestored());
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it('does not offer another member’s saved work after an account switch', async () => {
    storage.getItem.mockImplementation(key => key === 'poa:voteDraft:a:100:river' ? '{"name":"Saved"}' : null);
    await host.render(<Probe isOpen proposal={{}} />);
    expect(draft.pendingDraft).toEqual({ name: 'Saved' });
    auth.accountAddress = 'Fern';
    await host.render(<Probe isOpen proposal={{}} />);
    expect(draft.pendingDraft).toBeNull();
    expect(storage.setItem).not.toHaveBeenCalled();
  });

  it.each(['clear', 'startFresh', 'markRestored'])('never resurrects a queued edit after %s', async method => {
    await host.render(<Probe isOpen proposal={{ name: 'A' }} />);
    await act(() => draft[method]());
    vi.advanceTimersByTime(600);
    await host.render(<Probe isOpen={false} proposal={{}} />);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
