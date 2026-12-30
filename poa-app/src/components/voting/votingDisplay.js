/**
 * votingDisplay — shared pure display helpers for the Wave-2 voting surfaces.
 *
 * Kept framework-light (no JSX) so ProposalCard, PollDetail, VoteCelebration,
 * and the board lanes all derive the same lifecycle + turnout numbers instead
 * of each re-deriving them slightly differently.
 */

import { classPowerFact, proposalEligibilityFact } from '@/lib/voting/powerAdapter';
import { ddEligibilityFact } from '@/lib/voting/ddEligibility';
import { subjectNamesLabel } from '@/lib/accessV2/subjectNames';
import { nowMs } from '@/util/deadlineUtils';

/**
 * Lifecycle variant for a transformed proposal, matching the ProposalCard /
 * board-lane taxonomy.
 *
 * Pass `nowMsValue` (from useNow) to make a mounted card tick: without it the
 * variant is frozen at render time, so a card never flips live → closing-soon →
 * awaiting-finalize until VotingContext refetches — and that poll pauses on an
 * idle tab. Callers that don't need to tick may omit it.
 *
 * @returns {'live-unvoted'|'live-voted'|'closing-soon'|'awaiting-finalize'|'completed'}
 */
export function lifecycleVariant(p, nowMsValue) {
  if (!p) return 'completed';
  if (!p.isOngoing) return 'completed';
  const nowSec = Math.floor((nowMsValue !== undefined ? nowMsValue : nowMs()) / 1000);
  const end = parseInt(p.endTimestamp, 10) || 0;
  // Active but the voting window has elapsed → needs counting. `isExpired` is
  // computed once at transform time, so re-check the deadline against the
  // ticking clock too; `end > 0` keeps an unindexed endTimestamp from flipping.
  if (p.isExpired || (end > 0 && end <= nowSec)) return 'awaiting-finalize';
  const closingSoon = end - nowSec <= 24 * 3600;
  if (closingSoon) return 'closing-soon';
  return p.userHasVoted ? 'live-voted' : 'live-unvoted';
}

function liveUnrestricted(p) {
  return p?.isOngoing && !p.isExpired && p.isHatRestricted === false && !p.restrictedHatIds?.length;
}

/**
 * Today's member count gives context for a live, unrestricted vote. It cannot
 * establish eligibility at creation, role permissions, or a historical turnout.
 */
export function turnoutInputs(p, poMembers = 0) {
  const voted = distinctVoters(p);
  const memberEstimate = liveUnrestricted(p) &&
    Number.isSafeInteger(poMembers) && poMembers > 0 && poMembers >= voted ? poMembers : null;
  return {
    voted,
    memberEstimate,
    quorum: Number(p?.quorum) || 0,
    // Deliberately not the ticking lifecycle: an awaiting-finalize poll is
    // still Active, and the count ahead of it WILL apply the current quorum.
    settled: !!p && p.isOngoing !== true,
    hasResult: p?.isValid === true || p?.wasExecuted === true,
  };
}

/** Distinct voter count for a transformed proposal. */
export function distinctVoters(p) {
  return Array.isArray(p?.votes) ? p.votes.length : (Number(p?.totalVotes) || 0);
}

// An unrestricted ballot still follows the organization's rules. Poll roles
// don't apply to binding decisions. Explicit restrictions can be groups, too.
export function voterGroupLabel({ isBinding, restricted, subjectIds, pollRoles, resolveSubjectName }) {
  if (restricted) return subjectNamesLabel(subjectIds, resolveSubjectName) || 'Selected roles only';
  if (isBinding) return 'Members who meet the voting rules below';
  return subjectNamesLabel(pollRoles, resolveSubjectName) || 'Members with permission to vote in polls';
}

// Only suppress a set of empty result bars when the tally is known.
// Missing data and a voter whose record is still indexing are not zero votes.
export function hasEmptyTally(proposal, turnout) {
  return !turnout.voted && !proposal.userHasVoted && proposal.tallyKnown &&
    proposal.options?.every(option => option.percentage === 0 && Number(option.votes) === 0);
}

/**
 * The leading option (by percentage) for a transformed proposal.
 * @returns {{ option, index, percentage }|null}
 */
export function leadingOption(p) {
  if (p?.tallyKnown === false) return null;
  const opts = p?.options || [];
  if (opts.length === 0) return null;
  // An empty tally or tied preview has no leader. The recorded result still
  // decides the winner once counting finishes, including any tie-break.
  let leader = null;
  let best = 0;
  for (const [index, option] of opts.entries()) {
    const percentage = Number(option.percentage);
    if (percentage > best) {
      best = percentage;
      leader = { option, index, percentage };
    } else if (percentage === best) {
      leader = null;
    }
  }
  return leader;
}

/**
 * Compact relative time to (or since) a unix-seconds timestamp.
 * e.g. "2d 4h left", "3h left", "closed 2d ago".
 */
export function relativeTime(unixSeconds, { pastPrefix = 'closed ', pastSuffix = ' ago', futureSuffix = ' left', coarse = false } = {}) {
  const end = parseInt(unixSeconds, 10) || 0;
  const nowSec = Math.floor(Date.now() / 1000);
  let diff = end - nowSec;
  const future = diff >= 0;
  diff = Math.abs(diff);

  const d = Math.floor(diff / 86400);
  const h = Math.floor((diff % 86400) / 3600);
  const m = Math.floor((diff % 3600) / 60);

  let core;
  // coarse: single largest unit — "opened 17h ago", not "opened 17h 43m ago".
  if (d > 0) core = coarse ? `${d}d` : (h > 0 ? `${d}d ${h}h` : `${d}d`);
  else if (h > 0) core = coarse ? `${h}h` : (m > 0 ? `${h}h ${m}m` : `${h}h`);
  else if (m > 0) core = `${m}m`;
  else if (future) core = 'under 1m';
  // "just now" is already relative — no prefix/suffix ("just now ago" reads broken).
  else return 'just now';

  return future ? `${core}${futureSuffix}` : `${pastPrefix}${core}${pastSuffix}`;
}

const UNIT_WORDS = { d: 'day', h: 'hour', m: 'minute' };

/**
 * Split the time remaining into a big-numeral / small-unit figure, so the card
 * can set "3h 12m" as a real typographic figure with the units and the "left"
 * suffix demoted (the same grammar the treasury uses for money).
 *
 * Returns `{ parts: [{ value, unit }], prefix, ariaText }` with at most two
 * parts. Under a minute (or already elapsed) it returns the "<1m" shape rather
 * than "0m" or a negative — a live card must never show a state with no number.
 * Reads `nowMsValue` (from useNow) rather than calling the clock itself.
 */
export function countdownFigure(unixSeconds, nowMsValue) {
  const end = parseInt(unixSeconds, 10) || 0;
  const nowSec = Math.floor((nowMsValue !== undefined ? nowMsValue : nowMs()) / 1000);
  const left = end - nowSec;

  if (!end || left <= 60) {
    return { parts: [{ value: '1', unit: 'm' }], prefix: '<', ariaText: 'less than 1 minute left' };
  }

  const d = Math.floor(left / 86400);
  const h = Math.floor((left % 86400) / 3600);
  const m = Math.floor((left % 3600) / 60);

  let parts;
  if (d > 0) {
    parts = h > 0 ? [{ value: String(d), unit: 'd' }, { value: String(h), unit: 'h' }] : [{ value: String(d), unit: 'd' }];
  } else if (h > 0) {
    parts = m > 0 ? [{ value: String(h), unit: 'h' }, { value: String(m), unit: 'm' }] : [{ value: String(h), unit: 'h' }];
  } else {
    parts = [{ value: String(m), unit: 'm' }];
  }

  const ariaText = `${parts
    .map((p) => `${p.value} ${UNIT_WORDS[p.unit]}${p.value === '1' ? '' : 's'}`)
    .join(' ')} left`;

  return { parts, prefix: '', ariaText };
}

/** Absolute short date, e.g. "Jul 12, 2026". */
export function shortDate(unixSeconds) {
  const t = parseInt(unixSeconds, 10);
  if (!t) return '';
  try {
    return new Date(t * 1000).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

/**
 * Normalize a hat id to a canonical decimal string (hex, decimal, or BigInt),
 * matching useVotingPower / VotePowerReceipt so set membership compares cleanly.
 */
export function normalizeHatId(id) {
  if (id === null || id === undefined) return '';
  const str = String(id).trim();
  if (!str) return '';
  try {
    return BigInt(str).toString();
  } catch {
    return str.toLowerCase();
  }
}

/**
 * Is the viewer eligible to vote on this poll?
 * Unrestricted polls → everyone eligible. Restricted → the viewer must hold at
 * least one of restrictedHatIds. `userHatIds` from UserContext userData.hatIds.
 */
export function isEligibleToVote(p, userHatIds = []) {
  const restricted = p?.restrictedHatIds || [];
  if (!p?.isHatRestricted || restricted.length === 0) return true;
  const userSet = new Set((userHatIds || []).map(normalizeHatId));
  return restricted.map(normalizeHatId).some((h) => userSet.has(h));
}

/** Post-gate power preview; full immutable proposal eligibility needs scoped authority facts. */
export function userEligibleInClasses(classes, userHatIds = [], userBalanceWei = '0', balanceAsset) {
  return (classes || []).some(cls => {
    const power = classPowerFact(cls, userHatIds, userBalanceWei, balanceAsset ?? cls.asset);
    return power.state === 'known' && power.value !== '0';
  });
}

/**
 * Full viewer eligibility, matching what the contracts actually enforce:
 *  - per-poll restriction hats (both types) — isEligibleToVote above
 *  - Direct Democracy: contract-level votingHats — vote() reverts Unauthorized
 *    for wearers of none of them (empty on-chain array = nobody can vote)
 *  - Hybrid: per-class power (classBreakdown from useVotingPower) — a voter
 *    ineligible in EVERY class doesn't revert, but records a permanently
 *    weightless vote and burns their hasVoted flag
 *
 * `ddVotingHats` null = unknown (org query loading/failed), `classBreakdown`
 * null = classes still loading, and `userDataReady` false = the viewer's own
 * hats/balance haven't loaded yet; all fail OPEN (indeterminate: true) so a
 * transient outage never bricks the ballot — the contract stays the enforcer.
 * Without the userDataReady guard, every member briefly reads as ineligible
 * on cold load (empty hatIds), miscounting the "needs your vote" lane.
 *
 * For Hybrid proposals, `proposalClasses` (the class rows of the proposal's
 * OWN classesVersion snapshot, with `userBalance` in RAW WEI) takes
 * precedence over `classBreakdown` — vote() enforces the snapshot, so after a
 * mid-proposal governance change the current classes give wrong verdicts.
 *
 * @returns {{ eligible: boolean, reason: 'poll_restricted'|'no_voting_hat'|'no_class_power'|null, indeterminate: boolean }}
 */
export function voterEligibility(p, userHatIds = [], {
  ddVotingHats = null,
  classBreakdown = null,
  proposalClasses = null,
  userBalance,
  userDataReady = true,
  balanceAsset,
  powerEvidence,
} = {}) {
  if (!userDataReady) {
    return { eligible: true, reason: null, indeterminate: true };
  }
  if (p?.type === 'Direct Democracy' && powerEvidence) {
    const eligible = ddEligibilityFact(powerEvidence);
    return eligible.state === 'known'
      ? { eligible: eligible.value, reason: eligible.value ? null : 'no_voting_hat', indeterminate: false }
      : { eligible: true, reason: null, indeterminate: true };
  }
  if (p?.type !== 'Direct Democracy' && powerEvidence) {
    const eligible = proposalEligibilityFact(powerEvidence);
    return eligible.state === 'known'
      ? { eligible: eligible.value, reason: eligible.value ? null : 'no_class_power', indeterminate: false }
      : { eligible: true, reason: null, indeterminate: true };
  }

  if (!isEligibleToVote(p, userHatIds)) {
    return { eligible: false, reason: 'poll_restricted', indeterminate: false };
  }
  if (p?.type === 'Direct Democracy') {
    if (ddVotingHats === null) return { eligible: true, reason: null, indeterminate: true };
    const userSet = new Set((userHatIds || []).map(normalizeHatId));
    const ok = ddVotingHats.length > 0
      && ddVotingHats.map(normalizeHatId).some((h) => userSet.has(h));
    return ok
      ? { eligible: true, reason: null, indeterminate: false }
      : { eligible: false, reason: 'no_voting_hat', indeterminate: false };
  }
  // Hybrid: any eligible class carries the vote; all-ineligible = weightless vote.
  // Prefer the proposal's snapshot classes (exact on-chain gate) when available.
  if (Array.isArray(proposalClasses) && proposalClasses.length > 0) {
    const powers = proposalClasses.map(cls => classPowerFact(cls, userHatIds, userBalance, balanceAsset ?? cls.asset));
    if (!powers.some(power => power.state === 'known' && power.value !== '0')
        && powers.some(power => power.state === 'unknown')) return { eligible: true, reason: null, indeterminate: true };
    return powers.some(power => power.state === 'known' && power.value !== '0')
      ? { eligible: true, reason: null, indeterminate: false }
      : { eligible: false, reason: 'no_class_power', indeterminate: false };
  }
  if (!Array.isArray(classBreakdown)) return { eligible: true, reason: null, indeterminate: true };
  if (classBreakdown.some(c => c.indeterminate)) return { eligible: true, reason: null, indeterminate: true };
  const any = classBreakdown.some((c) => c.eligible);
  return any
    ? { eligible: true, reason: null, indeterminate: false }
    : { eligible: false, reason: 'no_class_power', indeterminate: false };
}

// The leaderboard is a partial, current list. Use it to fill in names, never
// to infer who could vote or who has yet to vote.
export function computeVoterRoster(p, leaderboardData = []) {
  const votes = p?.votes || [];
  // A feed preview can omit votes even after they were recorded.
  const showOthers = liveUnrestricted(p) && p.tallyComplete === true;
  if (!votes.length && !showOthers) return { voted: [] };
  const names = new Map();
  if (Array.isArray(leaderboardData)) {
    for (const member of leaderboardData) {
      if (member?.address && member.name) names.set(member.address.toLowerCase(), member.name);
    }
  }
  const voted = votes.map(vote => {
    const address = String(vote.voter || '').toLowerCase();
    const fallback = address ? `${address.slice(0, 6)}…${address.slice(-4)}` : 'unknown';
    return { address, name: vote.voterUsername || names.get(address) || fallback };
  });
  if (!showOthers) return { voted };
  for (const voter of voted) names.delete(voter.address);
  return { voted, others: [...names.values()] };
}
