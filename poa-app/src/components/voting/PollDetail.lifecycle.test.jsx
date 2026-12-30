import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Execute the actual component's clock, memo and effect lifecycle with retained hook slots.
// The repo's node-only test environment has no browser or React DOM renderer.
const fixture = vi.hoisted(() => ({ slots: [], cursor: 0, effects: [], dirty: false, buttons: [],
  turnoutProps: [], receiptProps: [], resultBarsProps: [], supportMeterProps: [], poMembers: 2, leaderboardData: [], choose: null, passkey: true, recordVote: vi.fn(),
  refresh: vi.fn(), register: vi.fn(), requestRuntime: vi.fn(), readDetail: vi.fn() }));
vi.mock('react', async original => {
  const actual = await original();
  const memo = (compute, deps) => {
    const index = fixture.cursor++, previous = fixture.slots[index];
    if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
      fixture.slots[index] = { deps, value: compute() };
    }
    return fixture.slots[index].value;
  };
  const hooks = {
    useMemo: memo,
    useCallback: (callback, deps) => memo(() => callback, deps),
    useRef: initial => { const index = fixture.cursor++; return fixture.slots[index] ||= { current: initial }; },
    useState: initial => {
      const index = fixture.cursor++;
      const slot = fixture.slots[index] ||= { value: typeof initial === 'function' ? initial() : initial };
      return [slot.value, next => {
        const value = typeof next === 'function' ? next(slot.value) : next;
        if (!Object.is(value, slot.value)) { slot.value = value; fixture.dirty = true; }
      }];
    },
    useEffect: (effect, deps) => {
      const index = fixture.cursor++, previous = fixture.slots[index];
      if (!previous || deps.some((value, i) => !Object.is(value, previous.deps[i]))) {
        fixture.effects.push(() => {
          previous?.cleanup?.();
          fixture.slots[index] = { deps, cleanup: effect() };
        });
      }
    },
  };
  return { ...actual, ...hooks, default: { ...actual.default, ...hooks } };
});
vi.mock('@chakra-ui/react', async () => {
  const { createElement, useState } = await import('react');
  const chakra = (await import('@/test/mockChakra')).mockChakra(fixture.buttons);
  chakra.RadioGroup = ({ children, onChange }) => {
    fixture.choose = onChange;
    return createElement('div', null, children);
  };
  chakra.usePrefersReducedMotion = () => true;
  chakra.useBreakpointValue = () => false;
  chakra.useClipboard = () => ({ onCopy() {}, hasCopied: false });
  chakra.useDisclosure = function useDisclosure() {
    const [isOpen, setOpen] = useState(false);
    return { isOpen, onOpen: () => setOpen(true), onClose: () => setOpen(false) };
  };
  for (const name of ['Modal', 'AlertDialog']) {
    chakra[name] = ({ isOpen, children }) => isOpen ? createElement('div', null, children) : null;
  }
  return chakra;
});
vi.mock('@chakra-ui/icons', () => ({ LinkIcon: () => null, ChevronDownIcon: () => null,
  ChevronUpIcon: () => null, CheckIcon: () => null }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ accountAddress: '0x1111111111111111111111111111111111111111', isAuthHydrated: true, isAuthenticated: fixture.authenticated, isPasskeyUser: fixture.passkey }) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ userData: { hatIds: [] }, hasMemberRole: true, userDataLoading: false }) }));
vi.mock('@/context/VotingContext', () => ({ useVotingContext: () => ({ addOptimisticVote: fixture.recordVote,
  proposalPowerEvidenceById: fixture.powerById, registerProposalPowerEvidence: fixture.register }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ orgChainId: 100, orgId: 'org', poMembers: fixture.poMembers, leaderboardData: fixture.leaderboardData }) }));
vi.mock('@/context/Web3ServicesContext', () => ({ useWeb3ServicesContext: () => ({ services: fixture.services, requestRuntime: fixture.requestRuntime }) }));
vi.mock('@/hooks/useMountedProposalDetail', () => ({ useMountedProposalDetail: (...args) => fixture.readDetail(...args) }));
vi.mock('@/hooks/accessV2/useAuthorityEvidence', () => ({ useAuthorityEvidence: () => ({ scope: {}, snapshot: fixture.snapshot,
  getObservation: fixture.getObservation, refetch: fixture.refresh }) }));
vi.mock('@/hooks/accessV2/useActivationGate', () => ({ useActivationGate: () => fixture.activation }));
vi.mock('@/hooks/useRoleNames', () => ({ useRoleNames: () => ({ getRoleNamesString: () => 'Members' }) }));
// The board shares a 30s display clock across its countdowns. Isolate this
// dialog's deadline wake-up, which must fire even between those ticks.
vi.mock('@/hooks/useNow', () => ({ useNow: () => Date.now() }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useShareLink', () => ({ useShareLink: () => '/voting/' }));
vi.mock('@/lib/graphql/coreQuery', () => ({ apolloProtocolQuery: () => { throw new Error('Unexpected query'); } }));
vi.mock('@/components/voting/VotePowerReceipt', () => ({ VotePowerReceipt: props => { fixture.receiptProps.push(props); return null; } }));
vi.mock('@/components/voting/meters/TurnoutMeter', () => ({ TurnoutMeter: props => { fixture.turnoutProps.push(props); return null; } }));
vi.mock('@/components/voting/meters/SupportMeter', () => ({ SupportMeter: props => { fixture.supportMeterProps.push(props); return null; } }));
vi.mock('@/components/voting/ResultBars', () => ({ ResultBars: props => { fixture.resultBarsProps.push(props); return null; } }));
vi.mock('@/components/voting/WeightedBallot', () => ({ WeightedBallot: () => null, weightedPairs: () => { throw new Error('Unexpected cast'); } }));
vi.mock('@/components/voting/VoterRoster', () => ({ VoterRoster: () => null }));

import { PollDetail } from '@/components/voting/PollDetail';

const START = 2100000000000;
const END = String(START / 1000 + 2);
let props;
function render(next = {}) {
  props = { ...props, ...next };
  let html;
  for (let attempts = 0; attempts < 10; attempts++) {
    fixture.cursor = 0; fixture.dirty = false; fixture.buttons.length = 0;
    html = renderToStaticMarkup(PollDetail(props));
    for (const effect of fixture.effects.splice(0)) effect();
    if (!fixture.dirty) return html;
  }
  throw new Error('Component did not settle');
}
const button = label => fixture.buttons.find(item => item.children === label);
const cleanup = () => { for (const slot of fixture.slots) slot?.cleanup?.(); };
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(START); vi.clearAllMocks();
  fixture.slots = []; fixture.effects = []; fixture.cursor = 0; fixture.buttons.length = 0;
  fixture.turnoutProps = []; fixture.receiptProps = []; fixture.resultBarsProps = []; fixture.supportMeterProps = []; fixture.poMembers = 2; fixture.leaderboardData = []; fixture.passkey = true;
  fixture.activation = { blocked: false };
  fixture.authenticated = true; fixture.powerById = {};
  fixture.services = null; fixture.snapshot = null; fixture.getObservation = () => ({ snapshot: fixture.snapshot });
  fixture.refresh.mockResolvedValue(); fixture.readDetail.mockReturnValue(null);
  props = { isOpen: true, onClose: vi.fn(), onVote: vi.fn(), onFinalize: vi.fn().mockResolvedValue({ success: false }),
    contractAddress: '0x2222222222222222222222222222222222222222',
    poll: { id: 'dd-11', proposalId: '11', title: 'Already open poll', type: 'Direct Democracy',
      startTimestamp: String(START / 1000 - 10), endTimestamp: END,
      status: 'Active', isOngoing: true, isExpired: false, options: [{ name: 'Yes' }, { name: 'No' }], votes: [], quorum: 1 } };
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('already-open poll deadline lifecycle', () => {
  it('keeps generated payout references in a disclosure without hiding prose', () => {
    const file = 'Qm' + 'b'.repeat(44);
    const code = '0x' + 'a'.repeat(64);
    const description = 'Pay the project team. Merkle tree: ipfs://' + file + ' Root: ' + code;
    const payment = render({ poll: { ...props.poll, description } });
    expect(payment).toContain('Pay the project team.</p>');
    expect(payment).toContain('Payout reference');
    expect(payment).toContain(file);
    expect(payment).toContain(code);
    const quoted = render({ poll: { ...props.poll, description: description + ' is the earlier reference.' } });
    expect(quoted).toContain('is the earlier reference.');
    expect(quoted).not.toContain('Payout reference');
  });

  it('refreshes personal voting power when navigating directly between live ballots', () => {
    render();
    render({ poll: { ...props.poll, id: 'dd-12', proposalId: '12' } });
    render();
    expect(fixture.refresh).toHaveBeenCalledTimes(2);
  });

  it('shows the activation block ahead of an eligibility message and withholds the ballot', () => {
    fixture.activation = { blocked: true, message: 'You joined after voting opened.' };
    const html = render({ poll: { ...props.poll, type: 'Hybrid' } });
    expect(html).toContain(fixture.activation.message);
    expect(html).not.toMatch(/eligible ✓|Checking your eligibility|Eligibility is checked when/);
    expect(button('Cast vote')).toBeUndefined();
    expect(fixture.resultBarsProps).toHaveLength(0);
  });

  it('shows visitors the choices and voting rules of this proposal without revealing the tally', () => {
    fixture.authenticated = false;
    const poll = { ...props.poll, type: 'Hybrid', isHatRestricted: true, restrictedHatIds: ['7'],
      options: [{ name: 'Orchard', percentage: 83 }, { name: 'Meadow', percentage: 17 }] };
    fixture.readDetail.mockReturnValue({ detail: { data: { proposal: { value: poll } } },
      classes: { state: 'known', value: [{ strategy: 'DIRECT', slicePct: 100 }] } });
    const html = render({ poll });
    expect(html).toContain('Sign in to check your eligibility');
    expect(html).toContain('Orchard');
    expect(html).toContain('Meadow');
    expect(html).toContain('Each eligible voter has equal weight.');
    expect(html).not.toMatch(/This poll|83%|17%/);
    expect(button('Cast vote')).toBeUndefined();
    expect(fixture.resultBarsProps).toHaveLength(0);
    expect(fixture.requestRuntime).not.toHaveBeenCalled();
  });

  it.each([
    ['visitor', false, {}],
    ['already voted', true, { userHasVoted: true }],
    ['awaiting count', true, { endTimestamp: String(START / 1000) }],
    ['closed', true, { isOngoing: false, status: 'Ended' }],
  ])('does not restart membership or voting power reads for %s', (_, authenticated, overrides) => {
    fixture.authenticated = authenticated;
    render({ poll: { ...props.poll, ...overrides } });
    expect(fixture.refresh).not.toHaveBeenCalled();
    expect(fixture.register).not.toHaveBeenCalled();
    expect(fixture.requestRuntime).not.toHaveBeenCalled();
    expect(button('Cast vote')).toBeUndefined();
  });

  it('reads personal voting power only against the fresh membership snapshot', async () => {
    const read = vi.fn().mockResolvedValue({ verified: true });
    fixture.services = { roleCreation: { getDDPowerEvidence: read } };
    fixture.snapshot = { block: 1 };
    fixture.refresh.mockImplementationOnce(async () => { fixture.snapshot = null; });
    render();
    expect(read).not.toHaveBeenCalled();
    fixture.snapshot = { block: 2 };
    render();
    await Promise.resolve();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0][0].authority).toBe(fixture.snapshot);
    expect(fixture.register).toHaveBeenLastCalledWith('dd-11', { verified: true });
  });

  it('keeps every choice and the count action for an empty vote without implying a winner', () => {
    const html = render({ poll: { ...props.poll, endTimestamp: String(START / 1000), tallyKnown: true,
      options: props.poll.options.map(o => ({ ...o, percentage: 0, votes: 0 })) } });
    expect(html).toContain('Choices');
    expect(html).toContain('Yes');
    expect(html).toContain('No');
    expect(fixture.resultBarsProps).toHaveLength(0);
    expect(button('Count the votes')).toBeDefined();
  });

  it('uses only known mounted ballot classes for a restricted Hybrid receipt', () => {
    const classes = [{ strategy: 'DIRECT', slicePct: 100 }];
    const detail = { data: { proposal: { value: props.poll } } };
    fixture.readDetail.mockReturnValue({ detail, classes: { state: 'known', value: classes } });
    render({ poll: { ...props.poll, type: 'Hybrid', isHatRestricted: true, restrictedHatIds: ['7'] } });
    expect(fixture.receiptProps.at(-1)).toMatchObject({ votingType: 'Hybrid', proposalClasses: classes });
    const bound = [{ ...classes[0], subjectId: { state: 'known', value: '7' } }];
    fixture.powerById = { [props.poll.id]: { proposal: { data: { classes: bound } } } };
    render();
    expect(fixture.receiptProps.at(-1).proposalClasses).toEqual(bound);
    fixture.powerById = {};
    render({ poll: { ...props.poll, id: 'other', proposalId: '12' } });
    expect(fixture.receiptProps.at(-1).proposalClasses).toBeNull();
    fixture.readDetail.mockReturnValue({ classes: { state: 'unknown' } });
    render();
    expect(fixture.receiptProps.at(-1).proposalClasses).toBeNull();
  });

  it('keeps organization size separate from a DD voter’s share', () => {
    fixture.poMembers = 11;
    render({ poll: { ...props.poll, isHatRestricted: false } });
    expect(fixture.turnoutProps.at(-1).memberEstimate).toBe(11);
    expect(fixture.receiptProps.at(-1).votingType).toBe('Direct Democracy');
    expect(fixture.receiptProps.at(-1).eligibleCount).toBeUndefined();
    expect(props.onVote).not.toHaveBeenCalled(); expect(props.onFinalize).not.toHaveBeenCalled();
  });

  it('does not infer a restricted DD electorate from matching leaderboard roles', () => {
    fixture.poMembers = 11;
    render({ poll: { ...props.poll, isHatRestricted: true, restrictedHatIds: ['7'] } });
    expect(fixture.receiptProps.at(-1).eligibleCount).toBeUndefined();
    expect(fixture.turnoutProps.at(-1).memberEstimate).toBeNull();
    fixture.leaderboardData = [{ address: '0x1111111111111111111111111111111111111111', hatIds: ['7'] },
      { address: '0x3333333333333333333333333333333333333333', hatIds: ['7'] },
      { address: '0x4444444444444444444444444444444444444444', hatIds: ['8'] }];
    render();
    expect(fixture.receiptProps.at(-1).eligibleCount).toBeUndefined();
    expect(fixture.turnoutProps.at(-1).memberEstimate).toBeNull();
    expect(props.onVote).not.toHaveBeenCalled(); expect(props.onFinalize).not.toHaveBeenCalled();
  });

  it('replaces the ballot with count at the deadline despite unchanged indexed Active/expiry flags', async () => {
    render(); expect(button('Cast vote')).toBeDefined(); expect(button('Count the votes')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1999);
    render(); expect(button('Cast vote')).toBeDefined(); expect(button('Count the votes')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(fixture.dirty).toBe(true); // The mounted detail itself requested a render.
    const ended = render();
    expect(ended).toContain('Provisional results');
    expect(ended).toContain('Who could vote:');
    expect(ended).not.toMatch(/Checking your eligibility|You&#x27;re eligible|Who can vote:/);
    expect(fixture.turnoutProps.at(-1).awaitingCount).toBe(true);
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeDefined();
    await vi.advanceTimersByTimeAsync(1000);
    render(); expect(button('Count the votes')).toBeDefined();
    expect(props.poll).toMatchObject({ status: 'Active', isExpired: false });
    expect(fixture.requestRuntime).toHaveBeenCalledTimes(1);
    expect(fixture.refresh).toHaveBeenCalledTimes(1);
    expect(props.onFinalize).not.toHaveBeenCalled(); expect(props.onVote).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();

    // Presentation only opens confirmation; the existing guarded onFinalize path
    // still decides whether a count succeeded and retains a rejected confirmation.
    button('Count the votes').onClick(); render();
    expect(props.onFinalize).not.toHaveBeenCalled();
    await fixture.buttons.filter(item => item.children === 'Count the votes').at(-1).onClick();
    expect(props.onFinalize).toHaveBeenCalledExactlyOnceWith(props.contractAddress, '11', false, props.poll);
    const notConfirmed = render();
    expect(notConfirmed).toContain('Cancel');
    expect(notConfirmed).toContain('The count could not be confirmed');
    props.onFinalize.mockRejectedValueOnce({ userMessage: 'The vote is still open.' });
    await fixture.buttons.filter(item => item.children === 'Count the votes').at(-1).onClick();
    expect(render()).toContain('The vote is still open.');
    props.onFinalize.mockResolvedValueOnce({ success: true });
    await fixture.buttons.filter(item => item.children === 'Count the votes').at(-1).onClick();
    expect(render()).not.toContain('Cancel');

    // A later indexed completion wins over the local deadline clock.
    render({ poll: { ...props.poll, status: 'Finalized', isOngoing: false, isExpired: true, isValid: true, winningOption: 0 } });
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeUndefined();
  });

  it('discards a count confirmation when changing ballots or returning from the list', () => {
    vi.setSystemTime(START + 3000);
    render();
    button('Count the votes').onClick();
    expect(render()).toContain('Cancel');
    expect(render({ poll: { ...props.poll, id: 'dd-12', proposalId: '12' } })).not.toContain('Cancel');
    button('Count the votes').onClick();
    expect(render()).toContain('Cancel');
    render({ isOpen: false });
    expect(render({ isOpen: true })).not.toContain('Cancel');
    expect(props.onFinalize).not.toHaveBeenCalled();
  });

  it('uses the newly selected deadline and cancels replaced, closed and unmounted timers', async () => {
    render(); await vi.advanceTimersByTimeAsync(1000);
    render({ poll: { ...props.poll, id: 'dd-12', proposalId: '12', endTimestamp: String(START / 1000 + 10) } });
    await vi.advanceTimersByTimeAsync(1000);
    render(); expect(button('Count the votes')).toBeUndefined(); expect(button('Cast vote')).toBeDefined();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(8000);
    render(); expect(button('Count the votes')).toBeDefined();
    expect(vi.getTimerCount()).toBe(0);
    render({ poll: { ...props.poll, id: 'dd-13', proposalId: '13', endTimestamp: String(START / 1000 + 30) } });
    expect(vi.getTimerCount()).toBe(1);
    render({ isOpen: false }); expect(vi.getTimerCount()).toBe(0);
    render({ isOpen: true });
    expect(vi.getTimerCount()).toBe(1);
    cleanup(); expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10000);
    expect(props.onFinalize).not.toHaveBeenCalled();
  });

  it('uses the actual deadline rather than an inconsistent feed expiry hint', async () => {
    render({ poll: { ...props.poll, isExpired: true } });
    expect(button('Count the votes')).toBeUndefined(); expect(button('Cast vote')).toBeDefined();
    await vi.advanceTimersByTimeAsync(2000); render();
    expect(button('Count the votes')).toBeDefined(); expect(button('Cast vote')).toBeUndefined();
  });

  it.each([null, undefined, '', '0', '-1', 'invalid', `${START / 1000 - 1}broken`, '2099999999.5', '1e12', true, '9007199254740993'])('keeps unknown/invalid deadline %s read-only even with a stale expired flag', async endTimestamp => {
    const html = render({ poll: { ...props.poll, endTimestamp, isExpired: true } });
    expect(html).toContain('The voting deadline is still being verified.');
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(5000); render();
    expect(button('Count the votes')).toBeUndefined(); expect(props.onFinalize).not.toHaveBeenCalled();
  });

  it('keeps completed proposals complete before and after their deadline', async () => {
    render({ poll: { ...props.poll, isOngoing: false, status: 'Finalized', winningOption: 0, isValid: true } });
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(3000); render();
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeUndefined();
  });

  it('keeps long windows live while safely rearming a bounded timer', async () => {
    const delay = 3000000000;
    render({ poll: { ...props.poll, endTimestamp: String((START + delay) / 1000) } });
    await vi.advanceTimersByTimeAsync(2147483647);
    expect(fixture.dirty).toBe(true); render();
    expect(button('Cast vote')).toBeDefined(); expect(button('Count the votes')).toBeUndefined();
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(delay - 2147483647);
    expect(fixture.dirty).toBe(true); render();
    expect(button('Cast vote')).toBeUndefined(); expect(button('Count the votes')).toBeDefined();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('completed vote oversight', () => {
  function settled(extra = {}) {
    return { ...props.poll, type: 'Hybrid', status: 'Ended', isOngoing: false, isExpired: true,
      isValid: true, wasExecuted: false, winningOption: 0, thresholdPct: 90,
      tallyKnown: false, tallyComplete: false,
      options: [{ name: 'Create project', percentage: null }, { name: 'Reject', percentage: null }],
      ...extra };
  }

  it('renders an earlier failed attempt as failed and a later successful retry as applied, without recounting against today’s rule', () => {
    const failed = settled({ executionFailed: true, executionError: '0x' });
    let html = render({ poll: failed });
    expect(html).toContain('Execution Failed');
    expect(html).not.toContain('Decision Applied');
    expect(html).not.toContain('0% support');
    html = render({ poll: { ...failed, status: 'Executed', wasExecuted: true } });
    expect(html).toContain('Decision Applied');
    expect(html).not.toContain('Execution Failed');
    expect(html).not.toContain('Did not pass');
    expect(fixture.resultBarsProps.at(-1)).toMatchObject({ winningIndex: 0, winnerConfirmed: true });
    expect(fixture.supportMeterProps).toHaveLength(0);
    expect(props.onFinalize).not.toHaveBeenCalled();
    expect(props.onVote).not.toHaveBeenCalled();
  });

  it('never highlights the invalid zero winner sentinel or guesses an incomplete tally as zero votes', () => {
    const html = render({ poll: settled({ isValid: false }) });
    expect(html.match(/No result/g)).toHaveLength(1);
    expect(html).not.toContain('No votes were counted');
    expect(fixture.resultBarsProps.at(-1)).toMatchObject({ winningIndex: null, winnerConfirmed: false });
    expect(fixture.supportMeterProps).toHaveLength(0);
  });

  it('shows a valid reject option as the winner without claiming it applied the proposed action', () => {
    const html = render({ poll: settled({ winningOption: 1, tallyKnown: true, tallyComplete: true,
      options: [{ name: 'Create project', percentage: 20 }, { name: 'Reject', percentage: 80 }] }) });
    expect(html).toContain('Reject&quot; won with 80% support');
    expect(html).toContain('No action recorded');
    expect(html).not.toContain('Decision Applied');
    expect(html).not.toContain('Pending Execution');
    expect(fixture.resultBarsProps.at(-1)).toMatchObject({ winningIndex: 1, winnerConfirmed: true });
    expect(fixture.supportMeterProps).toHaveLength(0);
  });
});

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function selectBallot() {
  render();
  fixture.choose('0');
  render();
  return button('Cast vote').onClick;
}

describe('vote signing and confirmation', () => {
  it('does not assume an electorate or personal share after confirming a restricted vote', async () => {
    fixture.poMembers = 11;
    fixture.leaderboardData = [
      { address: '0x1111111111111111111111111111111111111111', hatIds: ['7'] },
      { address: 'other', hatIds: ['7'] },
      { address: 'outside', hatIds: ['8'] },
    ];
    render({ poll: { ...props.poll, isHatRestricted: true, restrictedHatIds: ['7'] } });
    props.onVote.mockResolvedValue({ success: true, receipt: { status: 1 } });
    await selectBallot()();
    fixture.turnoutProps = [];
    const html = render();
    expect(html).toContain('Your vote is in!');
    expect(html).not.toContain('Counted as');
    expect(fixture.turnoutProps.at(-1).memberEstimate).toBeNull();
    expect(fixture.turnoutProps.at(-1).eligible).toBeUndefined();
  });

  it.each([
    [false, null, null, null], [true, 0, 0, null], [true, 50, 50, null], [true, 25, 75, 1],
  ])('highlights only a known unique leader on confirmation (%s, %s, %s)', async (tallyKnown, a, b, leader) => {
    render({ poll: { ...props.poll, type: 'Hybrid', tallyKnown, tallyComplete: false,
      options: [{ name: 'Yes', percentage: a }, { name: 'No', percentage: b }] } });
    props.onVote.mockResolvedValue({ success: true, receipt: { status: 1 } });
    await selectBallot()();
    const html = render();
    expect(html).toContain('Your vote is in!');
    expect(html).not.toContain('Counted as');
    expect(html).toContain(tallyKnown ? 'Based on the votes received so far.' : 'Vote totals could not yet be verified.');
    expect(fixture.resultBarsProps.at(-1).winningIndex ?? null).toBe(leader);
  });

  it('waits for the voting contract before offering the ballot on a deep link', () => {
    const contractAddress = props.contractAddress;
    render({ contractAddress: '' });
    expect(button('Cast vote')).toBeUndefined();
    render({ contractAddress });
    expect(button('Cast vote')).toBeDefined();
  });

  it.each(['Direct Democracy', 'Hybrid'])('waits for the receipt before revealing the outcome in %s', async type => {
    const signature = deferred();
    const submission = deferred();
    const receipt = deferred();
    props.onVote.mockImplementation(async (_contract, _id, _options, _weights, onState) => {
      onState('awaiting_signature');
      await signature.promise;
      onState('pending');
      await submission.promise;
      onState('confirming');
      return receipt.promise;
    });
    render({ poll: { ...props.poll, type } });
    const cast = selectBallot();
    const result = cast();
    await cast();
    expect(props.onVote).toHaveBeenCalledOnce();
    expect(render()).toContain('Confirm with your passkey');
    expect(button('Confirm with your passkey…').isDisabled).toBe(true);
    for (const [gate, label] of [[signature, 'Sending your vote'], [submission, 'Waiting for your vote to be confirmed']]) {
      expect(render()).not.toMatch(/Your vote is in|You voted|Provisional results/);
      expect(fixture.recordVote).not.toHaveBeenCalled();
      gate.resolve();
      await Promise.resolve();
      expect(render()).toContain(label);
    }
    expect(fixture.recordVote).not.toHaveBeenCalled();
    receipt.resolve({ success: true, receipt: { status: 1 } });
    await result;
    expect(render()).toContain('Your vote is in!');
    expect(fixture.recordVote).toHaveBeenCalledExactlyOnceWith('dd-11', expect.objectContaining({ optionIndexes: [0], optionWeights: [100] }));
  });

  it.each(['wallet cancellation', 'passkey cancellation', 'reverted receipt', 'void result'])('keeps the selected ballot available for retry after %s', async kind => {
    fixture.passkey = kind !== 'wallet cancellation';
    const gate = deferred();
    const cancellation = kind.endsWith('cancellation');
    props.onVote.mockImplementationOnce(async (_contract, _id, _options, _weights, onState) => {
      onState(cancellation ? 'awaiting_signature' : 'confirming');
      return gate.promise;
    });
    const result = selectBallot()();
    if (cancellation) expect(render()).toContain(fixture.passkey ? 'Confirm with your passkey' : 'Confirm in your wallet');
    gate.resolve(cancellation ? { success: false, error: { category: fixture.passkey ? 'user_rejected' : 'USER_REJECTED' } }
      : kind === 'void result' ? undefined : { success: false, error: { userMessage: 'The vote failed.' } });
    await result;
    expect(render()).toContain(cancellation ? 'Vote signing was cancelled' : kind === 'void result' ? 'Your vote could not be confirmed.' : 'The vote failed.');
    expect(fixture.recordVote).not.toHaveBeenCalled();
    expect(button('Cast vote').isDisabled).toBeFalsy();
    props.onVote.mockResolvedValueOnce({ success: true, receipt: { status: 1 } });
    await button('Cast vote').onClick();
    expect(props.onVote).toHaveBeenLastCalledWith(props.contractAddress, '11', [0], [100], expect.any(Function));
    expect(render()).toContain('Your vote is in!');
  });

  it('keeps an unknown submission unconfirmed and does not celebrate a late result over a different poll', async () => {
    props.onVote.mockResolvedValueOnce({ success: false, error: {
      category: 'submission_unknown', userMessage: 'Check its status before trying again.',
    } });
    await selectBallot()();
    expect(render()).toContain('Check its status before trying again.');
    expect(button('Cast vote').isDisabled).toBe(true);
    expect(fixture.recordVote).not.toHaveBeenCalled();

    const tiedToOriginalPoll = deferred();
    props.onVote.mockReturnValueOnce(tiedToOriginalPoll.promise);
    render({ poll: { ...props.poll, id: 'dd-12', proposalId: '12' } });
    const cast = selectBallot()();
    render({ poll: { ...props.poll, id: 'dd-13', proposalId: '13' } });
    tiedToOriginalPoll.resolve({ success: true, receipt: { status: 1 } });
    await cast;
    expect(render()).not.toContain('Your vote is in!');
    expect(fixture.recordVote).toHaveBeenCalledExactlyOnceWith('dd-12', expect.any(Object));
  });

  it('keeps a delayed unknown submission blocked after dismissing and reopening its ballot', async () => {
    const receipt = deferred();
    props.onVote.mockReturnValueOnce(receipt.promise);
    const cast = selectBallot()();
    render({ isOpen: false });
    receipt.resolve({ success: false, error: { category: 'submission_unknown', userMessage: 'Check its status before trying again.' } });
    await cast;
    render({ isOpen: true });
    await selectBallot()();
    expect(button('Cast vote').isDisabled).toBe(true);
    expect(render()).toContain('Check its status before trying again.');
    expect(props.onVote).toHaveBeenCalledOnce();
    expect(fixture.recordVote).not.toHaveBeenCalled();
  });
});
