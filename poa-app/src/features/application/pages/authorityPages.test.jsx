import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DashboardPage from '@/features/application/pages/DashboardPage';
import HomePage from '@/features/application/pages/HomePage';
import TeamPage from '@/features/application/pages/TeamPage';
import { PERM_KEYS } from '@/lib/accessV2/permKeys';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { createParityHost } from '@/test/parityHost';

const state = vi.hoisted(() => ({ authority: null, matrix: null, card: null, members: null, vouchPanels: 0, label: undefined, loading: false, shareArgs: null, modules: [], educationRead: null, taskTotals: null }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra();
  chakra.useClipboard = () => ({ hasCopied: false, onCopy() {} });
  return chakra;
});
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('next/dynamic', () => ({ default: loader => {
  const Panel = React.lazy(loader);
  return function LazyPanel() { return <React.Suspense fallback={null}><Panel /></React.Suspense>; };
} }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthHydrated: false }) }));
vi.mock('next/router', () => ({ useRouter: () => ({ query: {}, push() {} }) }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/components/shared/CommunityLoadingState', () => ({ default: ({ label }) => label }));
vi.mock('@/components/shared/PostDeployLoadingScreen', () => ({ default: () => null }));
vi.mock('@/components/userPage/OngoingPolls', () => ({ default: () => null }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/context/IdentityContext', () => ({
  useIdentities: addresses => {
    state.batch = addresses;
    return new Map(addresses.map(address => [address.toLowerCase(), { address: address.toLowerCase(), isPending: true }]));
  },
  useIdentity: address => { if (address) state.singleReads.push(address); return null; },
}));
vi.mock('@/components/dashboard/OrgStructureCard', () => ({ OrgStructureCard: props => { state.card = props; return null; } }));
vi.mock('@/components/accessV2/RolesGroupsPanel', () => ({ default: () => { state.vouchPanels += 1; return 'Current role vouches'; } }));
vi.mock('@/components/accessV2', () => ({ AccessV2TeamSection: () => 'Current role controls' }));
vi.mock('@/components/accessV2/MembersSpotlight', () => ({ default: props => { state.members = props; return null; } }));
vi.mock('@/components/orgStructure', () => ({
  OrgOverviewCard: () => null,
  PermissionsMatrix: props => { state.matrix = props; return null; },
  GovernanceConfigSection: () => null,
  DeveloperInfoSection: () => null,
}));
vi.mock('@/context/VotingContext', () => ({ useVotingContext: () => ({ ongoingPolls: [], votingClasses: [] }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ tokenLabel: state.label, poContextLoading: state.loading, ptTokenBalance: '42', educationHubEnabled: true, educationModules: state.modules, educationModulesRead: state.educationRead, leaderboardDisplayData: state.contributors }) }));
vi.mock('@/context/ProjectContext', () => ({ useProjectContext: () => ({ recommendedTasks: [], taskTotals: state.taskTotals, ...state.projects }) }));
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({ fetchImageFromIpfs() {} }) }));
vi.mock('@/features/tour', () => ({ useTour: () => ({ isActive: false, startTour() {} }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useOrgTheme', () => ({ useOrgTheme: () => ({ pageBackground: () => 'white' }) }));
vi.mock('@/hooks/useShareLink', () => ({ useShareLink: (...args) => { state.shareArgs = args; return '/s/test6-invite'; } }));
vi.mock('@/hooks/useOrgStructure', () => ({ useOrgStructure: () => ({
  orgName: 'Test6', orgMetadata: {}, roles: [{ hatId: 'old', name: 'Retired hat', vouchingEnabled: true }],
  permissionsMatrix: { old: { TaskManager_Create: true } }, permissionColumns: [{ key: 'TaskManager_Create' }],
  membersByRole: { old: [{ address: 'historic-member', totalTasksCompleted: 42 }] },
  totalMembers: 1, loading: state.loading,
}) }));
vi.mock('@/hooks/accessV2', () => ({
  useAuthoritySubjects: () => state.authority,
  useAuthorityMemberships: () => ({ membersOf: () => [{}], groupMembers: new Map() }),
}));

beforeEach(() => {
  state.singleReads = [];
  state.contributors = [];
  state.batch = null;
  state.taskTotals = null;
  state.projects = {};
  state.modules = [{ id: 'lesson', name: 'Historic lesson', payout: '3' }];
  state.educationRead = { complete: true, refetch: vi.fn() };
  const role = {
    subjectId: 'current', hatId: 'current', name: 'Current member', memberCount: 1, groups: [],
    vouchConfig: { enabled: true },
    permGlobal: key => key === PERM_KEYS.TM_PERMS ? { exists: true, value: '3' } : null,
    permEffective: key => key === PERM_KEYS.TM_PERMS ? '3' : '0',
    permFacts: key => ({ value: { state: 'known', value: key === PERM_KEYS.TM_PERMS ? '3' : '0' }, contributions: [{ subjectId: 'current', context: { state: 'known', value: { value: key === PERM_KEYS.TM_PERMS ? '3' : '0' } } }] }),
  };
  Object.assign(state, { authority: { enabled: true, complete: true, loading: false, roles: [role], groups: [] }, matrix: null, card: null, members: null, vouchPanels: 0, label: undefined, loading: false, shareArgs: null });
});

describe('relocated organization pages', () => {
  it('requests the five visible contributor profiles as one batch with no single lookups', () => {
    state.contributors = Array.from({ length: 8 }, (_, i) => ({
      address: '0x' + 'A'.repeat(39) + i, name: `Person ${i}`, token: '1',
    }));
    const html = renderToStaticMarkup(<DashboardPage />);
    expect(state.batch).toEqual(state.contributors.slice(0, 5).map(entry => entry.address));
    expect(state.singleReads).toEqual([]);
    expect(html).toContain('Person 4');
    expect(html).not.toContain('Person 5');
  });
  it('withholds join while identity is unresolved', () => {
    expect(renderToStaticMarkup(<HomePage />)).not.toContain('Join or Sign In');
  });

  it('uses a vouch disclosure and one link per lesson', () => {
    const html = renderToStaticMarkup(<DashboardPage />);
    expect(html).toContain('aria-expanded="false" aria-controls="dashboard-vouching"');
    const lessons = html.match(/<a href="\/learn\/\?org=Test6&amp;module=lesson">.*?<\/a>/g);
    expect(lessons).toHaveLength(1);
    expect(lessons[0]).toContain('Historic lesson');
    expect(lessons[0]).not.toContain('<button');
  });

  it('links to all open tasks across projects when the preview cuts off open tasks', () => {
    state.projects.recommendedTasks = [1, 2, 3].map(id => ({ id, projectId: '1', title: `Task ${id}` }));
    expect(renderToStaticMarkup(<DashboardPage />)).not.toContain('View all 3');
    state.projects.recommendedTasks.push({ id: 4, projectId: '1', title: 'Fourth task' });
    const html = renderToStaticMarkup(<DashboardPage />);
    expect(html).toContain('Task 3');
    expect(html).not.toContain('Fourth task');
    expect(html).toContain('View all 4');
    expect(html).toContain('/tasks/?org=Test6&amp;projectId=__all__&amp;view=list&amp;filters=open');
  });

  it('certifies empty tasks only after a complete read and keeps known tasks on refresh errors', () => {
    const render = () => renderToStaticMarkup(<DashboardPage />);
    state.projects = { projectsLoading: true };
    expect(render()).toContain('Loading open tasks');
    expect(render()).not.toContain('No open tasks');
    state.projects = { projectsError: new Error('unavailable') };
    expect(render()).toContain('Couldn’t load open tasks');
    expect(render()).toContain('Try again');
    expect(render()).not.toContain('No open tasks');
    state.projects.recommendedTasks = [{ id: '3', projectId: '1', title: 'Help organize', payout: '4' }];
    state.label = resolveTokenLabel({ useTokenSymbol: true, symbol: 'MiXeD' });
    expect(render()).toContain('Open tasks may be out of date');
    expect(render()).toContain('4 MiXeD');
    expect(render()).toContain('/tasks/?org=Test6&amp;task=3&amp;projectId=1');
    state.projects = {};
    expect(render()).toContain('Open tasks are unavailable');
    state.taskTotals = { active: 0, completed: 0 };
    expect(render()).toContain('No open tasks right now');
  });

  it.each([
    [{ active: 17, completed: 9 }, '17', '9'],
    [{ active: 0, completed: 0 }, '0', '0'],
    [{ active: null, completed: null }, '—', '—'],
    [undefined, '—', '—'],
  ])('renders observed task totals and explicit unavailable values', (totals, active, completed) => {
    state.taskTotals = totals;
    const markup = renderToStaticMarkup(<DashboardPage />);
    expect(markup).toContain(`${active}</strong><span>Active tasks</span>`);
    expect(markup.replace(/<[^>]+>/g, '')).toContain(`${completed}Completed tasks`);
  });
  it('uses current roles and defers vouch queries until the disclosure opens', async () => {
    const markup = renderToStaticMarkup(<DashboardPage />);
    expect(state.card.roles.map(role => role.name)).toEqual(['Current member']);
    expect(state.vouchPanels).toBe(0);
    expect(markup).not.toContain('Current role vouches');
    expect(state.shareArgs.slice(0, 2)).toEqual(['/join/', { org: 'Test6' }]);
    const host = createParityHost();
    try {
      await host.render(<DashboardPage />);
      await host.click(host.nodes().find(node => host.props(node)?.['aria-controls'] === 'dashboard-vouching'));
      expect(host.container.textContent).toContain('Current role vouches');
    } finally {
      await host.unmount();
      vi.unstubAllGlobals();
    }
  });

  it('does not restore historical hats or vouches while authority is unresolved', () => {
    state.authority.enabled = false;
    renderToStaticMarkup(<DashboardPage />);
    expect(state.card.roles).toEqual([]);
    expect(state.vouchPanels).toBe(0);
    renderToStaticMarkup(<TeamPage />);
    expect(state.matrix.roles).toEqual([]);
    expect(state.matrix.permissionsMatrix).toEqual({});
    expect(state.matrix.permissionColumns).toEqual([]);
  });

  it('feeds the current permissions matrix and retains historical member statistics', () => {
    const markup = renderToStaticMarkup(<TeamPage />);
    expect(markup).toContain('Current role controls');
    expect(state.matrix.roles.map(role => role.name)).toEqual(['Current member']);
    expect(state.matrix.permissionsMatrix.current).toMatchObject({ TaskManager_Create: true, TaskManager_Claim: true, EducationHub_Creator: false });
    expect(state.members.legacyMembersByRole.old[0].totalTasksCompleted).toBe(42);
  });

  it.each([
    [undefined, 'Shares'],
    [resolveTokenLabel({ useTokenSymbol: false, symbol: 'MiXeD' }), 'Shares'],
    [resolveTokenLabel({ useTokenSymbol: true, symbol: 'MiXeD' }), 'MiXeD'],
    [resolveTokenLabel({ useTokenSymbol: true, symbol: '' }), 'Shares'],
  ])('preserves the organization ownership label %s', (label, expected) => {
    state.label = label;
    const markup = renderToStaticMarkup(<DashboardPage />);
    expect(markup).toContain(`Total ${expected}`);
    expect(markup).toContain('Pass the quiz');
    expect(markup).toContain(`+3 ${expected}`);
  });

  it('retains the new loading presentation on both pages', () => {
    state.loading = true;
    expect(renderToStaticMarkup(<DashboardPage />)).toContain('Loading your community');
    expect(renderToStaticMarkup(<TeamPage />)).toContain('Loading your community');
  });
  it('keeps exact known education cards on a failed refresh and separates first-load failures from empty libraries', () => {
    state.modules = [{ id: 'one-wei', name: 'A known lesson', payout: '0', payoutRaw: '1' }];
    state.educationRead = { complete: false, error: 'Unavailable', refetch: vi.fn() };
    const known = renderToStaticMarkup(<DashboardPage />);
    expect(known).toContain('A known lesson'); expect(known).toContain('+0.000000000000000001 Shares');
    expect(known).toContain('Try again'); expect(known).not.toContain('No modules available yet');
    state.modules = [];
    expect(renderToStaticMarkup(<DashboardPage />)).toContain('Learning modules are unavailable');
    state.educationRead = { complete: false, loading: true };
    expect(renderToStaticMarkup(<DashboardPage />)).toContain('Loading learning modules');
    state.educationRead = { complete: true };
    expect(renderToStaticMarkup(<DashboardPage />)).toContain('No modules available yet');
  });

});
