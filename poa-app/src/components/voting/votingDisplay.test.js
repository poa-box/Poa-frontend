import { describe, it, expect } from 'vitest';
import { countdownFigure, lifecycleVariant, turnoutInputs, leadingOption, voterGroupLabel } from '@/components/voting/votingDisplay';
import { outcomeProblem, outcomeHeadline, confirmedWinningOption, turnoutCopy, PRIOR_RULES_NOTE } from '@/config/votingVocabulary';

// Fixed clock — these helpers take `now` explicitly so a card can tick.
const NOW_MS = 1_800_000_000_000;
const NOW_SEC = Math.floor(NOW_MS / 1000);
const inSecs = (n) => String(NOW_SEC + n);

const render = (fig) =>
  `${fig.prefix}${fig.parts.map((p) => p.value + p.unit).join(' ')}`;

describe('countdownFigure — a live card always shows a number', () => {
  it('splits days into the two largest units', () => {
    expect(render(countdownFigure(inSecs(2 * 86400 + 4 * 3600 + 30 * 60), NOW_MS))).toBe('2d 4h');
  });

  it('drops a zero second unit rather than padding it', () => {
    expect(render(countdownFigure(inSecs(3 * 86400), NOW_MS))).toBe('3d');
    expect(render(countdownFigure(inSecs(5 * 3600), NOW_MS))).toBe('5h');
  });

  it('falls to hours + minutes inside a day', () => {
    expect(render(countdownFigure(inSecs(3 * 3600 + 12 * 60), NOW_MS))).toBe('3h 12m');
  });

  it('falls to bare minutes inside an hour', () => {
    expect(render(countdownFigure(inSecs(47 * 60), NOW_MS))).toBe('47m');
  });

  it('renders "<1m" under a minute — never "0m"', () => {
    expect(render(countdownFigure(inSecs(30), NOW_MS))).toBe('<1m');
    expect(countdownFigure(inSecs(30), NOW_MS).ariaText).toBe('less than 1 minute left');
  });

  it('never renders a negative figure once the deadline has passed', () => {
    expect(render(countdownFigure(inSecs(-9999), NOW_MS))).toBe('<1m');
  });

  it('never renders a negative figure for a missing endTimestamp', () => {
    expect(render(countdownFigure(null, NOW_MS))).toBe('<1m');
    expect(render(countdownFigure('0', NOW_MS))).toBe('<1m');
  });

  it('spells the remaining time out for screen readers', () => {
    expect(countdownFigure(inSecs(86400 + 3600), NOW_MS).ariaText).toBe('1 day 1 hour left');
    expect(countdownFigure(inSecs(2 * 86400 + 4 * 3600), NOW_MS).ariaText).toBe('2 days 4 hours left');
  });
});

describe('lifecycleVariant — ticks with the clock it is given', () => {
  const live = (endsInSecs, extra = {}) => ({
    isOngoing: true,
    isExpired: false,
    endTimestamp: inSecs(endsInSecs),
    ...extra,
  });

  it('flips to closing-soon inside 24h', () => {
    expect(lifecycleVariant(live(48 * 3600), NOW_MS)).toBe('live-unvoted');
    expect(lifecycleVariant(live(23 * 3600), NOW_MS)).toBe('closing-soon');
  });

  it('distinguishes voted from unvoted while comfortably live', () => {
    expect(lifecycleVariant(live(48 * 3600, { userHasVoted: true }), NOW_MS)).toBe('live-voted');
  });

  it('flips to awaiting-finalize when the deadline passes under a mounted card', () => {
    // isExpired is stale (computed once at transform time) — the clock decides.
    expect(lifecycleVariant(live(-60), NOW_MS)).toBe('awaiting-finalize');
  });

  it('does not flip an ongoing poll whose endTimestamp is unindexed', () => {
    expect(lifecycleVariant({ isOngoing: true, isExpired: false, endTimestamp: '0' }, NOW_MS))
      .toBe('closing-soon');
  });

  it('a closed poll is completed regardless of the clock', () => {
    expect(lifecycleVariant({ isOngoing: false, endTimestamp: inSecs(3600) }, NOW_MS)).toBe('completed');
  });
});

describe('completed decision: recorded result, not a new recount', () => {
  const passed = {
    isValid: true, wasExecuted: true, winningOption: 0,
    thresholdPct: 50, quorum: 2,
    options: [{ name: 'Yes', percentage: 100 }, { name: 'No', percentage: 0 }],
    votes: [{ voter: 'a' }, { voter: 'b' }], tallyComplete: true, tallyKnown: true,
  };

  it('recognizes a recorded winner and applied action', () => {
    expect(confirmedWinningOption(passed)).toBe(0);
    expect(outcomeProblem(passed)).toBeNull();
    expect(outcomeHeadline(passed)).toBe('Passed — "Yes" won with 100% support');
  });

  it.each([20, 49.6, 50])('does not retroactively fail a valid decision with %s%% support under today’s rule', percentage => {
    const changed = { ...passed, thresholdPct: 75,
      options: [{ name: 'Yes', percentage }, { name: 'No', percentage: 100 - percentage }] };
    expect(outcomeProblem(changed)).toBeNull();
    expect(confirmedWinningOption(changed)).toBe(0);
    expect(outcomeHeadline(changed)).toMatch(/^Passed/);
  });

  it.each([false, undefined])('does not narrate an approximate or unverified percentage (complete=%s)', tallyComplete => {
    const preview = { ...passed, tallyComplete, options: [{ name: 'Yes', percentage: 0 }] };
    expect(outcomeProblem(preview)).toBeNull();
    expect(outcomeHeadline(preview)).toBe('Passed — "Yes" won');
  });

  it('does not convert unavailable tally data into a false 0% result', () => {
    const unknown = { ...passed, tallyKnown: false, tallyComplete: false,
      options: [{ name: 'Yes', percentage: null }] };
    expect(outcomeProblem(unknown)).toBeNull();
    expect(outcomeHeadline(unknown)).toBe('Passed — "Yes" won');
  });

  it('valid empty reject option is a winner, not an applied action or approval of the proposed change', () => {
    const reject = { ...passed, wasExecuted: false, winningOption: 1,
      options: [{ name: 'Create project', percentage: 20 }, { name: 'Reject', percentage: 80 }] };
    expect(confirmedWinningOption(reject)).toBe(1);
    expect(outcomeProblem(reject)).toBeNull();
    expect(outcomeHeadline(reject)).toBe('"Reject" won with 80% support');
  });

  it('valid winner after a failed application is distinct from passed/applied', () => {
    const failed = { ...passed, wasExecuted: false, executionFailed: true };
    expect(confirmedWinningOption(failed)).toBe(0);
    expect(outcomeHeadline(failed)).toBe('"Yes" won with 100% support');
  });

  it.each([null, undefined, 7])('missing or out-of-range winner is a data gap (%s)', winningOption => {
    const unknown = { ...passed, winningOption };
    expect(confirmedWinningOption(unknown)).toBeNull();
    expect(outcomeProblem(unknown)).toBeNull();
    expect(outcomeHeadline(unknown)).toBe('Voting complete — result not yet verified');
  });

  it.each([null, undefined])('unknown validity never confirms a winner (%s)', isValid => {
    const unknown = { ...passed, wasExecuted: false, isValid };
    expect(confirmedWinningOption(unknown)).toBeNull();
    expect(outcomeProblem(unknown)).toBeNull();
    expect(outcomeHeadline(unknown)).toBe('Voting complete — result not yet verified');
  });

  it('an invalid result with the zero winner sentinel is never highlighted', () => {
    const invalid = { ...passed, wasExecuted: false, isValid: false };
    expect(confirmedWinningOption(invalid)).toBeNull();
    expect(outcomeProblem(invalid)).toMatch(/didn’t clear/);
  });

  it('only a complete zero-ballot snapshot proves that no votes were counted', () => {
    const empty = { ...passed, wasExecuted: false, isValid: false, votes: [],
      options: [{ name: 'Yes', percentage: 0 }, { name: 'No', percentage: 0 }] };
    expect(outcomeProblem(empty)).toBe('No votes were counted, so nothing changed.');
    expect(outcomeProblem({ ...empty, tallyComplete: false })).toMatch(/didn’t clear/);
  });

  it('only complete, available equal positive tallies establish a tie', () => {
    const tie = { ...passed, wasExecuted: false, isValid: false,
      options: [{ name: 'Yes', percentage: 50 }, { name: 'No', percentage: 50 }] };
    expect(outcomeProblem(tie)).toBe('Tied — no single option won, so nothing changed.');
    expect(outcomeProblem({ ...tie, tallyComplete: false })).toMatch(/didn’t clear/);
    expect(outcomeProblem({ ...tie, tallyKnown: false })).toMatch(/didn’t clear/);
  });

  it.each([[1, 2, 100], [2, 1, 40], [1, 2, 40], [2, 1, 70]])(
    'never diagnoses historical invalidity from the current quorum/threshold (%s voters, quorum %s, %s%%)',
    (n, quorum, percentage) => {
      const invalid = { ...passed, wasExecuted: false, isValid: false, quorum,
        votes: Array.from({ length: n }, (_, i) => ({ voter: String(i) })),
        options: [{ name: 'Yes', percentage }, { name: 'No', percentage: 100 - percentage }] };
      expect(outcomeProblem(invalid)).toBe('This vote didn’t clear the group’s rules, so nothing changed.');
    });
});

// `p.quorum` is the org's CURRENT rule, so raising it used to retro-fail every
// decided proposal — "needs 1 more for quorum (2)" under a "Decision Applied" chip.
describe('turnoutCopy — a closed vote is not re-judged by today\u2019s quorum', () => {
  const closed = { voted: 1, eligible: 24, quorum: 2, approximate: true, settled: true };

  it('never asks a decided proposal for more votes', () => {
    const { line, quorumMet, needsMore } = turnoutCopy(closed);
    expect(line).not.toMatch(/needs/);
    expect(needsMore).toBe(0);
    expect(quorumMet).toBe(true); // drives the amber ink

  });

  it('notes that the result was counted under the rule in force then', () => {
    const { line, priorRules } = turnoutCopy(closed);
    expect(line).toBe(`1 of 24 members voted \u00b7 ${PRIOR_RULES_NOTE}`);
    expect(priorRules).toBe(true);
  });

  it('stays silent when the closed turnout clears the current line anyway', () => {
    const { line, priorRules } = turnoutCopy({ ...closed, voted: 4 });
    expect(line).toBe('4 of 24 members voted');
    expect(priorRules).toBe(false);
  });

  it('leaves a no-result poll to its own outcome copy', () => {
    // invalidReason already explains isValid === false; blaming today's quorum
    // on top of it would invent a cause we cannot verify.
    const { line, priorRules } = turnoutCopy({ ...closed, hasResult: false });
    expect(line).toBe('1 of 24 members voted');
    expect(priorRules).toBe(false);
  });

  it('still holds a LIVE poll to the current quorum', () => {
    const { line, quorumMet, needsMore } = turnoutCopy({ ...closed, settled: false });
    expect(line).toBe('1 of 24 members voted \u00b7 needs\u00a01\u00a0more\u00a0for\u00a0quorum\u00a0(2)');
    expect(quorumMet).toBe(false);
    expect(needsMore).toBe(1);
  });
});

describe('turnoutInputs — settled tracks the on-chain status, not the deadline', () => {
  const proposal = { quorum: 2, votes: [{ voter: '0x1' }], isValid: true };

  it('marks a completed proposal settled', () => {
    expect(turnoutInputs({ ...proposal, isOngoing: false }, 24)).toMatchObject({
      voted: 1, memberEstimate: null, quorum: 2, settled: true, hasResult: true,
    });
  });

  it('keeps an awaiting-finalize poll live — its count WILL apply the current quorum', () => {
    expect(turnoutInputs({ ...proposal, isOngoing: true, isExpired: true }, 24).settled).toBe(false);
  });

  it('reports a no-result proposal so the meter withholds the note', () => {
    expect(turnoutInputs({ ...proposal, isOngoing: false, isValid: false }, 24).hasResult).toBe(false);
    expect(turnoutInputs({ ...proposal, isOngoing: false, isValid: null }, 24).hasResult).toBe(false);
    expect(turnoutInputs({ ...proposal, isOngoing: false, wasExecuted: true, isValid: null }, 24).hasResult).toBe(true);
  });
});

it('only presents a single, positive provisional leader', () => {
  const leader = (...values) => leadingOption({ options: values.map(percentage => ({ percentage })) });
  expect(leader(0, 0)).toBeNull();
  expect(leader(20, 40, 40)).toBeNull();
  expect(leader(30, 30, 40)?.index).toBe(2);
  expect(leader(45, 45, 10)).toBeNull();
  expect(leader(null, null)).toBeNull();
});

describe('voter groups in ballot review and detail', () => {
  const rules = { pollRoles: ['1', '2'], resolveSubjectName: id => ({ 1: 'Member', 2: 'Executive', 3: 'Review group' })[id] };

  it('uses poll roles for regular polls only', () => {
    expect(voterGroupLabel(rules)).toBe('Member, Executive');
    expect(voterGroupLabel({ ...rules, isBinding: true })).not.toContain('Executive');
    for (const pollRoles of [null, []]) expect(voterGroupLabel({ pollRoles })).not.toContain('All members');
  });

  it.each([true, false])('keeps a selected group separate from general rules (binding %s)', isBinding => {
    const restricted = { ...rules, isBinding, restricted: true };
    expect(voterGroupLabel({ ...restricted, subjectIds: ['3'] })).toBe('Review group');
    expect(voterGroupLabel(restricted)).toBe('Selected roles only');
  });
});
