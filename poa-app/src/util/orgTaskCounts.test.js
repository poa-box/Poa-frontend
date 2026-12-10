import { describe, expect, it, vi } from 'vitest';
import { fetchOrgTaskCounts, readOrganizationTaskCounts } from '@/util/orgTaskCounts';

const respond = tasks => ({ ok: true, json: async () => ({ data: { tasks } }) });

describe('fetchOrgTaskCounts', () => {
  it('separates open from total tasks and keeps counts per manager', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(respond([
      { id: 'a-1', taskManager: 'a', status: 'Open' },
      { id: 'a-2', taskManager: 'a', status: 'Assigned' },
      { id: 'a-3', taskManager: 'a', status: 'Submitted' },
      { id: 'a-4', taskManager: 'a', status: 'Completed' },
      { id: 'b-1', taskManager: 'b', status: 'Open' },
    ]));

    await expect(fetchOrgTaskCounts('/registry', ['a', 'b', 'empty'], fetchImpl, { chainId: 100 })).resolves.toEqual({
      a: { open: 1, total: 4 },
      b: { open: 1, total: 1 },
      empty: { open: 0, total: 0 },
    });
  });

  it('counts beyond the first thousand tasks using the last ID as its cursor', async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `a-${String(index).padStart(4, '0')}`, taskManager: 'a', status: 'Completed',
    }));
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(respond(firstPage))
      .mockResolvedValueOnce(respond([{ id: 'a-1000', taskManager: 'a', status: 'Open' }]));

    await expect(fetchOrgTaskCounts('/registry', ['a'], fetchImpl, { chainId: 100 })).resolves.toEqual({
      a: { open: 1, total: 1001 },
    });
    expect(JSON.parse(fetchImpl.mock.calls[1][1].body).variables).toEqual({ taskManagers: ['a'], cursor: 'a-0999', first: 1000 });
  });

  it('does not turn request failures or partial responses into zero counts', async () => {
    for (const response of [
      { ok: false },
      { ok: true, json: async () => ({ errors: [{ message: 'Unavailable' }], data: { tasks: [] } }) },
      { ok: true, json: async () => ({ data: {} }) },
    ]) {
      await expect(fetchOrgTaskCounts('/registry', ['a'], vi.fn().mockResolvedValue(response), { chainId: 100 }))
        .rejects.toThrow('public data is unavailable');
    }
  });

  it('rejects partial totals when a later page fails', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(respond(Array.from({ length: 1000 }, (_, index) => ({
        id: `a-${String(index).padStart(4, '0')}`, taskManager: 'a', status: 'Open',
      }))))
      .mockRejectedValueOnce(new Error('Connection lost'));
    await expect(fetchOrgTaskCounts('/registry', ['a'], fetchImpl, { chainId: 100 })).rejects.toThrow('public data is unavailable');
  });

  it('does not request tasks when there are no managers', async () => {
    const fetchImpl = vi.fn();
    await expect(fetchOrgTaskCounts('/registry', [], fetchImpl, { chainId: 100 })).resolves.toEqual({});
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('directory-qualified task counts', () => {
  const manager = '0x' + '1'.repeat(40);
  const orgId = '0x' + 'a'.repeat(64);
  const endpoint = 'https://counts.invalid/graphql';
  const source = { chainId: 100, endpoint, method: 'graph', indexed: true, snapshot: 'latest' };
  const directory = {
    source, coverage: { status: 'complete', receivedKeys: [orgId], missingIds: [], failedIds: [], issues: [] },
    data: [{ id: orgId, membershipAuthority: { id: manager, isRouterBound: true, cutoverAt: '1' },
      taskManager: { id: manager, organization: { id: orgId } }, source: { ...source, orgId } }],
  };
  const row = (status, organization = orgId) => ({ id: `${manager}-${status}`, status, taskManager: manager,
    project: { id: manager + '-project', deleted: false, taskManager: { id: manager, organization: { id: organization } } } });
  it('uses the complete core module/org projection while preserving the host visible-status count policy', async () => {
    const fetch = vi.fn().mockResolvedValue(respond([row('Assigned'), row('Cancelled'), row('Completed'), row('Open')]));
    await expect(fetchOrgTaskCounts(endpoint, [manager], fetch, { chainId: 100, directory })).resolves.toEqual({ [manager]: { open: 1, total: 3 } });
    expect(JSON.parse(fetch.mock.calls[0][1].body).variables.taskManagers).toEqual([manager]);
  });
  it('rejects a wrong organization binding and incomplete directory instead of returning plausible totals', async () => {
    await expect(fetchOrgTaskCounts(endpoint, [manager], vi.fn().mockResolvedValue(respond([row('Open', '0x' + 'b'.repeat(64))])), { chainId: 100, directory }))
      .rejects.toMatchObject({ name: 'PublicDataUnavailable' });
    const fetch = vi.fn();
    await expect(fetchOrgTaskCounts(endpoint, [manager], fetch, { chainId: 100, directory: { ...directory, coverage: { ...directory.coverage, status: 'incomplete' } } }))
      .rejects.toMatchObject({ name: 'PublicDataUnavailable' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('organization-scoped active/completed task counts', () => {
  const orgId = `0x${'ab'.repeat(32)}`;
  const otherOrgId = `0x${'cd'.repeat(32)}`;
  const manager = `0x${'12'.repeat(20)}`;
  const hash = `0x${'ef'.repeat(32)}`;
  const source = { chainId: 100, endpoint: 'https://counts.invalid/graphql', orgId,
    indexed: true, snapshot: 'latest', method: 'graph:organization-task-counts' };
  const meta = { deployment: 'fixture', hasIndexingErrors: false,
    block: { number: '123', hash, timestamp: '456' } };
  const scope = { _meta: meta, organization: { id: orgId,
    taskManager: { id: manager, organization: { id: orgId } } } };
  const task = (id, status, overrides = {}) => ({ id, status, taskManager: manager,
    project: { id: `${manager}-project`, deleted: false,
      taskManager: { id: manager, organization: { id: orgId } } }, ...overrides });
  const queryFor = (pages) => vi.fn(async (document, variables) => {
    if (document.includes('OrgTaskCountScope')) return scope;
    const index = pages.findIndex(page => page.cursor === variables.cursor);
    const rows = index >= 0 ? pages[index].rows : [];
    return { _meta: { block: meta.block }, tasks: rows };
  });

  it('counts all active states, completed work and honest zero while excluding cancelled work', async () => {
    const query = queryFor([{ cursor: '', rows: [
      task('1', 'Open'), task('2', 'Assigned'), task('3', 'Submitted'),
      task('4', 'Completed'), task('5', 'Cancelled'),
    ] }]);
    await expect(readOrganizationTaskCounts({ source, taskManager: manager, query })).resolves.toMatchObject({
      coverage: { status: 'complete' }, counts: { active: 3, completed: 1 },
      source: { chainId: 100, endpoint: source.endpoint, orgId, contract: manager, snapshot: 'pinned', block: meta.block },
    });
    await expect(readOrganizationTaskCounts({ source, taskManager: manager, query: queryFor([{ cursor: '', rows: [] }]) }))
      .resolves.toMatchObject({ coverage: { status: 'complete' }, counts: { active: 0, completed: 0 } });
  });

  it('paginates at one pinned block and rejects capped partial coverage', async () => {
    const query = queryFor([
      { cursor: '', rows: [task('1', 'Open'), task('2', 'Completed')] },
      { cursor: '2', rows: [task('3', 'Completed')] },
    ]);
    await expect(readOrganizationTaskCounts({ source, taskManager: manager, query, pageSize: 2 }))
      .resolves.toMatchObject({ coverage: { status: 'complete', pages: 2 }, counts: { active: 1, completed: 2 } });
    expect(query.mock.calls.filter(([document]) => document.includes('OrgTaskCountPage'))
      .map(([, variables]) => variables.block)).toEqual([{ hash }, { hash }]);

    await expect(readOrganizationTaskCounts({ source, taskManager: manager,
      query: queryFor([{ cursor: '', rows: [task('1', 'Open'), task('2', 'Completed')] }]), pageSize: 2, maxPages: 1 }))
      .rejects.toThrow('INCOMPLETE_SNAPSHOT');
  });

  it('rejects wrong organization bindings and mismatched task rows instead of returning plausible totals', async () => {
    const wrongScope = vi.fn(async (document) => document.includes('OrgTaskCountScope')
      ? { ...scope, organization: { ...scope.organization, id: otherOrgId } }
      : { _meta: { block: meta.block }, tasks: [] });
    await expect(readOrganizationTaskCounts({ source, taskManager: manager, query: wrongScope }))
      .rejects.toThrow('binding unavailable');

    const wrongRow = task('1', 'Open', { project: { ...task('1', 'Open').project,
      taskManager: { id: manager, organization: { id: otherOrgId } } } });
    await expect(readOrganizationTaskCounts({ source, taskManager: manager,
      query: queryFor([{ cursor: '', rows: [wrongRow] }]) })).rejects.toThrow('INCOMPLETE_SNAPSHOT');
  });
});
