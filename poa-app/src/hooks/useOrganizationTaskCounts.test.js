import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fixture = vi.hoisted(() => ({ slots: [], cursor: 0, effects: [] }));
const reader = vi.hoisted(() => vi.fn());
vi.mock('react', async original => {
  const actual = await original();
  const memo = (fn, deps) => {
    const index = fixture.cursor++, previous = fixture.slots[index];
    if (!previous || deps.some((value, i) => value !== previous.deps[i])) fixture.slots[index] = { deps, value: fn() };
    return fixture.slots[index].value;
  };
  return { ...actual,
    useMemo: memo,
    useCallback: (fn, deps) => memo(() => fn, deps),
    useRef: initial => { const index = fixture.cursor++; return fixture.slots[index] ||= { current: initial }; },
    useState: initial => { const index = fixture.cursor++; fixture.slots[index] ||= { value: initial };
      return [fixture.slots[index].value, next => { fixture.slots[index].value = typeof next === 'function' ? next(fixture.slots[index].value) : next; }]; },
    useEffect: (fn, deps) => { const index = fixture.cursor++, previous = fixture.slots[index];
      if (!previous || deps.some((value, i) => value !== previous.deps[i])) fixture.effects.push(() => {
        previous?.cleanup?.(); fixture.slots[index] = { deps, cleanup: fn() };
      }); },
  };
});
vi.mock('@/util/orgTaskCounts', () => ({ readOrganizationTaskCounts: reader }));

import { useOrganizationTaskCounts } from '@/hooks/useOrganizationTaskCounts';

const ORG_A = `0x${'aa'.repeat(32)}`;
const ORG_B = `0x${'bb'.repeat(32)}`;
const MANAGER_A = `0x${'11'.repeat(20)}`;
const MANAGER_B = `0x${'22'.repeat(20)}`;
let options;

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

function OrganizationTaskCountsHarness(next, effects = true) {
  if (next) options = { ...options, ...next };
  fixture.cursor = 0;
  const result = useOrganizationTaskCounts(options);
  if (effects) for (const effect of fixture.effects.splice(0)) effect();
  return result;
}

beforeEach(() => {
  fixture.slots = [];
  fixture.cursor = 0;
  fixture.effects = [];
  reader.mockReset();
  options = { chainId: 100, endpoint: 'https://counts-a.invalid/graphql', orgId: ORG_A, taskManager: MANAGER_A };
});

afterEach(() => {
  for (const slot of fixture.slots) slot?.cleanup?.();
});

describe('useOrganizationTaskCounts lifecycle', () => {
  it('keeps loading distinct from a complete known zero', async () => {
    const pending = deferred();
    reader.mockReturnValueOnce(pending.promise);
    expect(OrganizationTaskCountsHarness().loading).toBe(true);
    await vi.waitFor(() => expect(reader).toHaveBeenCalledOnce());
    expect(OrganizationTaskCountsHarness().counts).toBeUndefined();
    pending.resolve({ counts: { active: 0, completed: 0 }, coverage: { status: 'complete' } });
    await vi.waitFor(() => expect(OrganizationTaskCountsHarness().loading).toBe(false));
    expect(OrganizationTaskCountsHarness()).toMatchObject({ counts: { active: 0, completed: 0 }, coverage: { status: 'complete' }, error: undefined });
  });

  it('reports failure, exposes retry loading and recovers complete counts', async () => {
    reader.mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ counts: { active: 4, completed: 2 }, coverage: { status: 'complete' } });
    OrganizationTaskCountsHarness();
    await vi.waitFor(() => expect(OrganizationTaskCountsHarness().error).toMatch(/unavailable/));
    const retry = OrganizationTaskCountsHarness().refetch();
    expect(OrganizationTaskCountsHarness()).toMatchObject({ loading: true, error: undefined });
    expect(OrganizationTaskCountsHarness().counts).toBeUndefined();
    await retry;
    expect(OrganizationTaskCountsHarness()).toMatchObject({ loading: false, counts: { active: 4, completed: 2 }, coverage: { status: 'complete' } });
  });

  it('masks old-organization counts immediately and ignores a late old-scope result', async () => {
    const oldRead = deferred();
    const newRead = deferred();
    reader.mockImplementation(({ source }) => source.orgId === ORG_A ? oldRead.promise : newRead.promise);
    OrganizationTaskCountsHarness();
    await vi.waitFor(() => expect(reader).toHaveBeenCalledOnce());

    const switched = OrganizationTaskCountsHarness({ endpoint: 'https://counts-b.invalid/graphql', orgId: ORG_B, taskManager: MANAGER_B });
    expect(switched.loading).toBe(true);
    expect(switched.counts).toBeUndefined();
    await vi.waitFor(() => expect(reader).toHaveBeenCalledTimes(2));
    newRead.resolve({ counts: { active: 1, completed: 3 }, coverage: { status: 'complete' } });
    await vi.waitFor(() => expect(OrganizationTaskCountsHarness().counts).toEqual({ active: 1, completed: 3 }));
    oldRead.resolve({ counts: { active: 99, completed: 99 }, coverage: { status: 'complete' } });
    await Promise.resolve();
    expect(OrganizationTaskCountsHarness().counts).toEqual({ active: 1, completed: 3 });
    expect(reader.mock.calls[1][0].source).toMatchObject({ chainId: 100, endpoint: options.endpoint, orgId: ORG_B });
  });

  it('does not read or offer retry without an explicit organization binding', async () => {
    expect(OrganizationTaskCountsHarness({ taskManager: undefined })).toMatchObject({ loading: false, canRetry: false });
    expect(OrganizationTaskCountsHarness().counts).toBeUndefined();
    await Promise.resolve();
    expect(reader).not.toHaveBeenCalled();
  });
});
