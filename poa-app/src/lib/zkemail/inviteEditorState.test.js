import { describe, it, expect } from 'vitest';
import { inviteEditorState, normalizeInviteInput, ZERO_INVITE_ROOT } from '@/lib/zkemail/inviteEditorState';
const root = `0x${'a'.repeat(64)}`;
const other = `0x${'b'.repeat(64)}`;
const base = { baseline: '[]', dirty: false, error: null, staged: null, activeRoot: ZERO_INVITE_ROOT, liveStatus: 'known' };
const state = updates => inviteEditorState({ ...base, ...updates });

describe('invitation editor stages', () => {
  it('distinguishes a confirmed empty baseline from unavailable and loading data', () => {
    expect(state({}).state).toBe('empty');
    expect(state({ baseline: null }).state).toBe('loading');
    expect(state({ baseline: null, error: 'failed' })).toMatchObject({ state: 'error', canEdit: false, canSave: false, canPropose: false });
    expect(state({ error: 'failed', dirty: true, staged: { cid: 'saved', root } }).state).toBe('error');
  });
  it('keeps recovery fail-closed until a baseline is loaded; retry can recover to empty', () => {
    expect(state({ baseline: null, error: null }).canSave).toBe(false);
    expect(state({ baseline: '[]', error: null, dirty: true }).canSave).toBe(true);
  });
  it('separates dirty draft, proposal-ready saved list and verified active list', () => {
    const staged = { cid: 'saved', root };
    expect(state({ staged }).state).toBe('saved');
    expect(state({ staged }).canPropose).toBe(true);
    expect(state({ staged, dirty: true })).toMatchObject({ state: 'draft', canSave: true, canPropose: false });
    expect(state({ staged, activeRoot: root.toUpperCase().replace('0X', '0x') }).state).toBe('active');
    expect(state({ staged, activeRoot: other })).toMatchObject({ state: 'saved', hasLive: true });
    expect(state({ activeRoot: root }).state).toBe('active');
    expect(state({ staged, liveStatus: 'unavailable' }).canPropose).toBe(false);
    expect(state({ staged, activeRoot: 'bad' }).state).toBe('status-unavailable');
  });
  it('never offers writes to a read-only actor or saves a clean list', () => {
    expect(state({ canWrite: false, dirty: true })).toMatchObject({ canEdit: false, canSave: false, canPropose: false });
    expect(state({ canWrite: false, staged: { cid: 'saved', root } }).canPropose).toBe(false);
    expect(state({}).canSave).toBe(false);
  });
  it('new org/account scope starts unresolved even if the prior list was saved', () => {
    expect(state({ staged: { cid: 'old-scope', root }, baseline: null }).canPropose).toBe(false);
    expect(state({ baseline: null, dirty: true }).canSave).toBe(false);
  });
});

describe('invitation inputs', () => {
  it.each([['domain', ' Example.COOP ', 'example.coop'], ['email', ' Alice@Example.COOP ', 'alice@example.coop'],
    ['email', 'a@@example.com', null], ['email', 'é@example.com', null], ['domain', '-bad.com', null],
    ['domain', 'https://example.com', null], ['email', '', null], ['unknown', 'a.com', null]])('%s %s', (type, value, expected) => {
    expect(normalizeInviteInput(type, value)).toBe(expected);
  });
});
