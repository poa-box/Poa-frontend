import React from 'react';
import { renderToStaticMarkup as render } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { resolveTokenLabel } from '@/util/tokenLabel';
import UserOrgCard from '@/components/profile/UserOrgCard';
import Leaderboard from '@/features/application/pages/LeaderboardPage';
import LeaderboardCard from '@/components/leaderboard/LeaderboardCard';
import LeaderboardUserModal from '@/components/leaderboard/LeaderboardUserModal';

const ui = vi.hoisted(() => ({ toast: vi.fn(), actions: [], context: {} }));
vi.mock('@chakra-ui/react', async () => {
  const { mockChakra } = await import('@/test/mockChakra');
  const chakra = mockChakra(ui.actions);
  chakra.useToast = () => ui.toast;
  chakra.useColorModeValue = light => light;
  chakra.IconButton = chakra.Button;
  chakra.HStack = function Stack({ children, onClick }) {
    if (onClick) ui.rowClick = onClick;
    return <div>{children}</div>;
  };
  chakra.Badge = function Badge({ children, colorScheme }) {
    return <span data-color={colorScheme}>{children}</span>;
  };
  return chakra;
});
vi.mock('@/context/ipfsContext', () => ({ useIPFScontext: () => ({}) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ui.context }));
vi.mock('@/context/IdentityContext', () => ({ useIdentity: () => null, useIdentities: () => new Map() }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/hooks/useOrgTheme', () => ({ useOrgTheme: () => ({ pageBackground: () => 'white', onBackground: 'black' }) }));
vi.mock('@/components/common/UserIdentity', () => ({ default: ({ usernameHint }) => <a href="#profile">{usernameHint}</a> }));
vi.mock('@/components/common/UsernameLink', () => ({ default: ({ username }) => username }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));

const user = { id: 'a', address: '0x123456789000', name: 'alice', hasUsername: true, token: '5', totalVotes: 1, totalTasksCompleted: 1 };
beforeEach(() => {
  ui.context = { leaderboardDisplayData: [user] };
  ui.actions.length = 0;
  ui.toast.mockClear();
});
afterEach(() => vi.unstubAllGlobals());

it.each([
  [undefined, 'PT', 'Shares'],
  [false, 'PT', 'Shares'],
  [true, 'CoOp', 'CoOp'],
  [true, '  ', 'Shares'],
  [true, undefined, 'Shares'],
])('preserves organization units for flag %s and symbol %s', (useTokenSymbol, symbol, expected) => {
  const tokenLabel = resolveTokenLabel({ useTokenSymbol, symbol });
  ui.context.tokenLabel = tokenLabel;
  const card = render(<UserOrgCard userOrg={{ tokenLabel, organization: { participationToken: { symbol } }, participationTokenBalance: '5000000000000000000' }} />);
  expect(card).toContain('Balance');
  expect(card).toContain('5 ' + expected);
  const page = render(<Leaderboard />);
  expect(page).toContain('5 ' + expected);
  expect(page).toContain('>1 task<');
  expect(page).toContain('>1 vote<');
  expect(render(<LeaderboardUserModal isOpen user={user} rank={1} />)).toContain(expected + ' balance');
});

it('distinguishes missing history from zero and inactive membership from active', () => {
  const html = render(<UserOrgCard userOrg={{ membershipStatus: 'Inactive', participationTokenBalance: null, totalVotes: null, totalTasksCompleted: '0' }} />);
  expect(html).toContain('data-color="gray">Inactive');
  expect(html).toContain('— Shares');
  expect(html.match(/>0</g)).toHaveLength(1);
});

it('distinguishes pending, failed, empty and refreshing reads', () => {
  ui.context = { poContextLoading: true };
  expect(render(<Leaderboard />)).toContain('Loading contributors');
  ui.context.error = {};
  expect(render(<Leaderboard />)).toContain('Leaderboard unavailable');
  ui.context = { leaderboardDisplayData: [] };
  expect(render(<Leaderboard />)).toContain('No contributors to show');
  ui.context = { loading: true, leaderboardDisplayData: [user] };
  expect(render(<Leaderboard />)).toContain('alice');
});

it('provides a separate details button and ignores link clicks and selection', () => {
  const open = vi.fn();
  const html = render(<LeaderboardCard user={user} rank={4} onClick={open} />);
  expect(html).toContain('<button aria-label="View details for alice"');
  const selection = { isCollapsed: false };
  vi.stubGlobal('window', { getSelection: () => selection });
  const click = { target: { closest: () => null } };
  ui.rowClick(click);
  selection.isCollapsed = true;
  ui.rowClick({ target: { closest: () => ({ tagName: 'A' }) } });
  expect(open).not.toHaveBeenCalled();
  ui.rowClick(click);
  ui.actions[0].onClick();
  expect(open).toHaveBeenCalledTimes(2);
  expect(open).toHaveBeenCalledWith(user, 4);
});

it('reports clipboard success only after write and handles denial', async () => {
  const writeText = vi.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('denied'));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  expect(render(<LeaderboardUserModal isOpen user={user} rank={1} />)).toContain('<button aria-label="Copy address"');
  const pending = ui.actions[0].onClick();
  expect(ui.toast).not.toHaveBeenCalled();
  await pending;
  expect(writeText).toHaveBeenCalledWith(user.address);
  expect(ui.toast).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
  await ui.actions[0].onClick();
  expect(ui.toast).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'error' }));
});

it('uses the batched username for the details control and the member profile', () => {
  const identity = { address: user.address, username: 'renamed' };
  expect(render(<LeaderboardCard user={user} rank={1} batchIdentity={identity} />)).toContain('View details for renamed');
  const details = render(<LeaderboardUserModal isOpen user={user} rank={1} identity={identity} />);
  expect(details).toContain('renamed');
  expect(details).not.toContain('alice');
});
