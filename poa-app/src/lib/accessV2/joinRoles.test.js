import { describe, expect, it } from 'vitest';
import { joinRoleState, groupJoinRoles } from '@/lib/accessV2/joinRoles';
describe('authority join preflights', () => {
  it.each([undefined, { error: true }, {}, { reason: null }, { reason: 3 }, { reason: 5 }, { reason: 6 }, { reason: 8 }, { reason: 9 }, { reason: 11 }, { reason: 99 }])('does not offer a claim for unavailable preflight %j', value => {
    expect(joinRoleState(value).canClaim).toBe(false);
  });
  it('offers a claim only for an explicit successful authority preflight', () => {
    expect(joinRoleState({ reason: 0 }).canClaim).toBe(true);
    expect(joinRoleState({ reason: 3 }).isMember).toBe(true);
  });
  it('lets a resigned member reclaim their sticky governance grant', () => {
    expect(joinRoleState({ reason: 10 })).toMatchObject({ canClaim: true, isMember: false });
  });
});

describe('member-facing role groups preserve authority decisions', () => {
  const role = (subjectId, extra = {}) => ({ subjectId, name: subjectId, ...extra });
  const email = { status: 'active', claimableInfoFor: id => ({ claimable: id === 'email' }) };
  const group = (roles, states, extra = {}) => groupJoinRoles(roles, states, { isAuthenticated: true, inviteSummary: email, ...extra });
  it('keeps held roles separate without suppressing another available role', () => {
    const result = group([role('held'), role('new'), role('reserved')], { held: { reason: 3 }, new: { reason: 0 }, reserved: { reason: 10 } });
    expect(result.held.map(x => x.role.subjectId)).toEqual(['held']);
    expect(result.available.map(x => x.role.subjectId)).toEqual(['new', 'reserved']);
  });
  it('offers email and vouch routes without declaring an incomplete proof claimable', () => {
    const result = group([role('email'), role('vouch', { vouchConfig: { enabled: true, quorum: 2, voucherSubjectId: '1', epoch: '0' } })], { email: { reason: 9 }, vouch: { reason: 9 } });
    expect(result.available).toHaveLength(2);
    expect(result.available.every(x => !x.state.canClaim)).toBe(true);
    expect(result.available[0].emailRoute).toBe(true);
  });
  it.each([1, 5, 6, 8, 11, 99])('does not turn blocked reason %s into eligibility through routes', reason => {
    const result = group([role('email', { vouchConfig: { enabled: true, quorum: 2, voucherSubjectId: '1', epoch: '0' } })], { email: { reason } });
    expect(result.other).toHaveLength(1);
    expect(result.other[0].state.canClaim).toBe(false);
  });
  it.each([undefined, {}, { error: true }])('keeps unresolved or failed checks distinct from ineligible: %j', preflight => {
    const result = group([role('email')], { email: preflight });
    expect(result.checking).toHaveLength(1);
    expect(result.other).toHaveLength(0);
  });
  it('keeps a deeplink recipient visible even when the actor holds that role', () => {
    const result = group([role('vouch')], { vouch: { reason: 3 } }, { invitedSubject: 'vouch' });
    expect(result.held).toHaveLength(1); // rendering opens this held group for the recipient
  });
  it.each(['loading', 'unknown', 'dormant', 'absent'])('does not invent email routes for %s invitation state', status => {
    const result = group([role('email')], { email: { reason: 9 } }, { inviteSummary: { ...email, status } });
    expect(result.available).toHaveLength(0);
  });
  it('does not reuse held membership observations after sign-out', () => {
    const result = group([role('open', { defaultAllow: true })], { open: { reason: 3 } }, { isAuthenticated: false });
    expect(result.held).toHaveLength(0);
    expect(result.available).toHaveLength(1);
    expect(result.available[0].state.canClaim).toBe(false);
  });
  it('reclassifies using only current account and organization observations', () => {
    const roles = [role('email')];
    expect(group(roles, { email: { reason: 0 } }).available).toHaveLength(1);
    expect(group(roles, {}).checking).toHaveLength(1);
    expect(group(roles, { email: { reason: 6 } }, { inviteSummary: { status: 'absent' } }).other).toHaveLength(1);
  });
});

 describe('complete enabled vouch routes', () => {
   const valid = { enabled: true, quorum: 2, voucherSubjectId: '7', epoch: '0' };
   it.each([{ ...valid, enabled: false }, { ...valid, quorum: NaN }, { ...valid, quorum: 1.5 },
     { ...valid, quorum: 4294967296 }, { ...valid, voucherSubjectId: '0' },
     { ...valid, voucherSubjectId: undefined }, { ...valid, epoch: undefined }])('does not advertise incomplete/disabled config %j', vouchConfig => {
     const result = groupJoinRoles([{ subjectId: '1', vouchConfig }], { '1': { reason: 9 } }, { isAuthenticated: true });
     expect(result.available).toHaveLength(0);
     expect(result.other).toHaveLength(1);
   });
   it.each([1, 5, 6, 8, 11])('keeps blocked/full/paused reason %s unavailable despite stale config', reason => {
     expect(groupJoinRoles([{ subjectId: '1', vouchConfig: valid }], { '1': { reason } }, { isAuthenticated: true }).other).toHaveLength(1);
   });
 });

it.each([undefined, { reason: 6 }, { reason: 8 }, { error: true }])('a recipient deeplink cannot promote a blocked or unresolved role: %j', preflight => {
  const result = groupJoinRoles([{ subjectId: '7' }], { '7': preflight }, { isAuthenticated: true, invitedSubject: '7' });
  expect(result.available).toHaveLength(0);
  expect(result.other.length + result.checking.length).toBe(1);
});
