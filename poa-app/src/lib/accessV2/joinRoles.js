import { toSubjectId } from '@/lib/accessV2/ids';
import { actionReasonCopy } from '@/lib/accessV2/rules';

// Normalized configs must be enabled and complete before advertising a route.
// The contract uses quorum=0 to disable; canClaim remains the final authority.
export function hasJoinVouchRoute(config) {
  const voucher = toSubjectId(config?.voucherSubjectId);
  return config?.enabled === true && Number.isInteger(config.quorum)
    && config.quorum > 0 && config.quorum <= 4294967295
    && voucher !== null && voucher !== '0'
    && typeof config.epoch === 'string' && /^\d+$/.test(config.epoch);
}

/** A failed/missing preflight never fabricates eligibility from retired role tables. */
export function joinRoleState(preflight) {
  if (!preflight) return { canClaim: false, isMember: false, message: 'Checking whether you can join…' };
  if (preflight.error) return { canClaim: false, isMember: false, message: 'Could not check this role. Try again.' };
  const reason = actionReasonCopy(Number.isInteger(preflight.reason) ? preflight.reason : -1);
  return {
    // Renounced sticky governance grants remain claimable (MembershipAuthority.canClaim).
    canClaim: preflight.reason === 0 || preflight.reason === 10,
    isMember: reason.name === 'AlreadyMember',
    message: reason.name === 'AlreadyMember' ? 'You hold this role.' : reason.message || (reason.ok ? 'You can join this role.' : 'This role is unavailable.'),
  };
}

/** Presentation only: routes never confer permission to claim. */
export function groupJoinRoles(roles, states, { isAuthenticated, inviteSummary } = {}) {
  const groups = { held: [], available: [], checking: [], other: [] };
  for (const role of roles) {
    const preflight = isAuthenticated ? states?.[role.subjectId] : undefined;
    const state = joinRoleState(preflight);
    const emailRoute = ['active', 'degraded'].includes(inviteSummary?.status)
      && inviteSummary?.claimableInfoFor?.(role.subjectId)?.claimable === true;
    const unresolved = isAuthenticated && (!preflight || (!preflight.error && !Number.isInteger(preflight.reason)));
    // These are ways to qualify, not overrides of capacity, blocks or review windows.
    const routeOpen = !isAuthenticated || preflight?.reason === 9;
    const hasRoute = routeOpen && (emailRoute || hasJoinVouchRoute(role.vouchConfig) || (!isAuthenticated && role.defaultAllow === true));
    const group = state.isMember ? 'held' : state.canClaim || hasRoute
      ? 'available' : unresolved || preflight?.error ? 'checking' : 'other';
    groups[group].push({ role, state, emailRoute });
  }
  return groups;
}
