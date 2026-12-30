import React, { act } from 'react';
import { createParityHost } from '@/test/parityHost';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthorityJoinRoles } from '@/hooks/useAuthorityJoinRoles';
const state = vi.hoisted(() => ({ value: null, subjects: null, reader: null }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: '0x' + '1'.repeat(40), isAuthHydrated: true, isAuthenticated: true }) }));
vi.mock('@/context/RefreshContext', () => ({ RefreshEvent: {}, useRefreshSubscription() {} }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3Services: () => ({ membershipAuthority: state.reader }) }));
// Complete observations now live in the shared indexed store, not a useQuery nested relation.
vi.mock('@/hooks/accessV2', () => ({ useAuthoritySubjects: () => state.subjects }));
function Probe(props) { state.value = useAuthorityJoinRoles(props); return null; }
const render = () => renderToStaticMarkup(<Probe />);
beforeEach(() => {
  state.reader = { canClaim: vi.fn().mockResolvedValue({ reason: 0 }) };
  state.subjects = { roles: [], loading: false, error: null, refetch: vi.fn(async () => { state.subjects.error = null; }),
    authority: { address: '0x' + '2'.repeat(40), enabled: true, refetch: vi.fn() } };
});
describe('Join retries discovery and shared complete authority observations', () => {
  it('refreshes the failing observation and retains an unavailable role state until it recovers', async () => {
    state.subjects.error = new Error('Mock unavailable'); render();
    expect(state.value.error).toBe(state.subjects.error);
    await state.value.refetch();
    expect(state.subjects.authority.refetch).toHaveBeenCalledOnce();
    expect(state.subjects.refetch).toHaveBeenCalledOnce();
    render(); expect(state.value.error).toBeNull();
  });
  it('retries discovery alone when no bound authority has been verified', async () => {
    state.subjects.authority = { enabled: false, address: null, refetch: vi.fn() }; render();
    await state.value.refetch();
    expect(state.subjects.authority.refetch).toHaveBeenCalledOnce();
    expect(state.subjects.refetch).not.toHaveBeenCalled();
    expect(state.value.states).toEqual({});
  });
  it('settles both failed reads without offering a claim or hiding the current failure', async () => {
    state.subjects.error = new Error('Mock unavailable');
    state.subjects.authority.refetch.mockRejectedValue(new Error('Mock unavailable'));
    state.subjects.refetch.mockRejectedValue(new Error('Mock unavailable')); render();
    await expect(state.value.refetch()).resolves.toBeUndefined();
    expect(state.subjects.refetch).toHaveBeenCalledOnce(); render();
    expect(state.value.states).toEqual({}); expect(state.value.error).toBe(state.subjects.error);
  });
});

describe('Join eligibility requests', () => {
  let host;
  beforeEach(() => {
    host = createParityHost();
    state.subjects.roles = [{ subjectId: '7' }, { subjectId: '8' }];
  });
  afterEach(async () => {
    await host.unmount();
    vi.unstubAllGlobals();
  });

  it('does not check every role on the way to a profile, or until the authority is ready', async () => {
    await host.render(<Probe skipEligibility />);
    expect(state.reader.canClaim).not.toHaveBeenCalled();
    state.subjects.loading = true;
    await host.render(<Probe />);
    expect(state.reader.canClaim).not.toHaveBeenCalled();
    state.subjects.loading = false;
    await host.render(<Probe />);
    expect(state.reader.canClaim).toHaveBeenCalledTimes(2);
    expect(state.value.states).toEqual({ 7: { reason: 0 }, 8: { reason: 0 } });
    await host.render(<Probe skipEligibility />);
    expect(state.value.states).toEqual({});
  });

  it('withholds previous eligibility when shared evidence changes with the same role IDs', async () => {
    state.subjects.snapshot = { source: { block: { number: '10' } } };
    await host.render(<Probe />);
    expect(state.value.states[7]).toEqual({ reason: 0 });

    const pending = Promise.withResolvers();
    state.reader.canClaim.mockReturnValue(pending.promise);
    state.subjects.snapshot = { source: { block: { number: '11' } } };
    state.subjects.roles = state.subjects.roles.map(role => ({ ...role, defaultAllow: false }));
    await host.render(<Probe />);
    expect(state.value.states).toEqual({});
    await act(async () => { pending.resolve({ reason: 9 }); });
    expect(state.value.states[7]).toEqual({ reason: 9 });
  });

  it('checks each role only once when a new snapshot arrives before authority refresh completes', async () => {
    const pending = Promise.withResolvers();
    state.subjects.authority.refetch.mockReturnValue(pending.promise);
    await host.render(<Probe />);
    state.reader.canClaim.mockClear();
    let refreshed;
    await act(async () => { refreshed = state.value.refetch(); });
    state.subjects.roles = [{ subjectId: '7' }, { subjectId: '9' }];
    await host.render(<Probe />);
    expect(state.reader.canClaim).not.toHaveBeenCalled();
    expect(state.value.states).toEqual({});
    await act(async () => { pending.resolve(); await refreshed; });
    expect(state.reader.canClaim).toHaveBeenCalledTimes(2);
    expect(state.value.states).toEqual({ 7: { reason: 0 }, 9: { reason: 0 } });
  });
});
