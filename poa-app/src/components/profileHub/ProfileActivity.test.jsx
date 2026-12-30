import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { MY_WORK_ID } from '@/components/TaskManager/taskViewIds';
import ProfileActivity from '@/components/profileHub/ProfileActivity';
import RoleProgressionCard from '@/components/profileHub/RoleProgressionCard';

const votes = vi.hoisted(() => ({}));
vi.mock('next/link', () => ({ default: ({ children, ...props }) => <a {...props}>{children}</a> }));
vi.mock('@/hooks/useNow', () => ({ useNow: () => 3600000 }));
vi.mock('@/hooks/useVoteLanes', () => ({ useVoteLanes: () => votes }));

let host;
const org = 'People & places';
const open = { id: 't-1', projectId: 'p-1', status: 'Open', title: 'Write a guide', projectTitle: 'Garden', payoutRaw: '1250000000000000000' };
const hrefs = () => host.nodes().filter(node => node.tagName === 'A').map(node => new URL(host.props(node).href, 'https://poa.test'));
beforeEach(() => {
  host = createParityHost();
  Object.assign(votes, { all: [], loading: false, error: null });
});
afterEach(async () => {
  await host.unmount();
  vi.unstubAllGlobals();
});

it('keeps direct links for active tasks and decisions, with review, deadline and voted states', async () => {
  votes.all = [{ id: 'poll-1', title: 'Garden hours', userHasVoted: true, status: 'Active', endTimestamp: 10800 }];
  const work = ['Submitted', 'Assigned', 'Assigned', 'Submitted'].map((status, index) => ({
    id: 't-' + index, title: 'Work ' + index, status, claimedBy: '0xabc', projectId: open.projectId, projectName: 'Garden', dueDate: 7200,
  }));
  await host.render(<ProfileActivity userDAO={org} userAddress="0xabc" flatTasks={work} recommendedTasks={[open]} />);
  expect(host.container.textContent).toContain('View all 4');
  expect(host.container.textContent).toContain('1h left');
  expect(host.container.textContent).toContain('In review');
  expect(host.container.textContent).not.toContain(open.title);
  expect(host.container.textContent).toContain('Voted');
  const links = hrefs();
  expect(links.every(url => url.searchParams.get('org') === org)).toBe(true);
  expect(links[0].searchParams.get('projectId')).toBe(MY_WORK_ID);
  expect(links[1].searchParams.get('projectId')).toBe(open.projectId);
  expect(links.filter(url => url.searchParams.has('task')).map(url => url.searchParams.get('task'))).toEqual(['t-1', 't-2', 't-0']);
  expect(links.at(-1).searchParams.get('poll')).toBe('poll-1');
});

it.each([
  [{}, 'Shares'],
  [{ useTokenSymbol: false, symbol: 'PoA' }, 'Shares'],
  [{ useTokenSymbol: true, symbol: 'PoA' }, 'PoA'],
  [{ useTokenSymbol: true, symbol: ' ' }, 'Shares'],
])('shows exact suggested rewards with the configured name for %o', async (config, expected) => {
  await host.render(<ProfileActivity userDAO={org} recommendedTasks={[open]} tokenLabel={resolveTokenLabel(config)} />);
  expect(host.container.textContent).toContain('1.25 ' + expected);
  expect(host.container.textContent).toContain(open.projectTitle);
});

it('does not present failed reads as empty activity or promote stale suggestions', async () => {
  votes.error = new Error();
  const retry = vi.fn().mockRejectedValue(new Error('Still unavailable'));
  await host.render(<ProfileActivity userDAO={org} projectsError refetchProjects={retry} recommendedTasks={[open]} />);
  expect(host.container.textContent).not.toContain(open.title);
  expect(host.container.textContent).not.toContain('No tasks');
  expect(host.container.textContent).not.toContain('No decisions');
  await host.click(host.button('Try again'));
  expect(retry).toHaveBeenCalledTimes(1);
  expect(host.button('Try again').disabled).toBe(false);
});

it('distinguishes an explicitly claimable role from endorsements still in progress', async () => {
  const role = { hatId: '7', name: 'Gardener' };
  await host.render(<RoleProgressionCard userDAO={org} progressionItems={[{ role, current: 1, quorum: 2 }]}
    claimableRoleItems={[{ hatId: '8', name: 'Mentor', claimLabel: 'Invited' }]} />);
  expect(host.container.textContent).toContain('1 of 2 endorsements');
  expect(host.container.textContent).toContain('Invited');
  expect(hrefs().every(url => url.pathname === '/team/' && url.searchParams.get('org') === org)).toBe(true);
  await host.render(<RoleProgressionCard userDAO={org} roles={[{ ...role, defaultEligible: true }]} />);
  expect(host.container.textContent).toBe('');
});
