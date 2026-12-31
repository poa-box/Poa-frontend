import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeSubjectId } from '@poa-box/core/authority/ids';
import { readOrganizationTotals } from '@/util/organizationTotals';
import { createParityHost } from '@/test/parityHost';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { PRODUCT_SHOTS } from '@/components/marketing/productShots';
const f = vi.hoisted(() => ({ directory: {} }));
vi.mock('@/context/profileHubContext', () => ({ useProfileHubContext: () => f.directory }));
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('next/image', () => ({ default: ({ src, alt }) => <span role="img" data-src={src} aria-label={alt} /> }));
vi.mock('next/dynamic', () => ({ default: () => () => <LedgerStrip /> }));
vi.mock('@/hooks/useLandingInflows', () => ({ default: () => ({ isLoading: true }) }));
import LedgerStrip from '@/components/marketing/landing/LedgerStrip';
import GroupsAndQuestions from '@/components/marketing/landing/GroupsAndQuestions';
const ORG = `0x${'ee'.repeat(32)}`, HASH = `0x${'ab'.repeat(32)}`, AUTH = `0x${'12'.repeat(20)}`;
let host;
async function members(endpoint, users) {
  const subject = { id: composeSubjectId(AUTH, 1), subjectId: composeSubjectId(AUTH, 1), kind: 'Role', defaultAllow: true,
    vouchConfig: null, organization: { id: ORG }, authority: { id: AUTH } };
  const query = vi.fn(async document => ({ _meta: { deployment: 'fixture', hasIndexingErrors: false, block: { number: 100, hash: HASH, timestamp: 1000 } },
    ...(document.includes('CurrentMemberTotalState') ? { organization: { id: ORG, executorContract: null, eligibilityModule: null,
      membershipAuthority: { id: AUTH, isRouterBound: true, cutoverAt: '1', acceptedMembershipCount: users } } }
      : { subjectMemberships: Array.from({ length: users }, (_, n) => ({ id: `${subject.id}-0x${(n + 1).toString(16).padStart(40, '0')}`, user: `0x${(n + 1).toString(16).padStart(40, '0')}`,
        accepted: true, emailVerified: false, ruleKind: 'None', vouchCount: 0, vouchEpoch: '0', subject, organization: { id: ORG }, authority: { id: AUTH } })) }) }));
  const result = await readOrganizationTotals({ source: { chainId: 100, endpoint, orgId: ORG, indexed: true, snapshot: 'latest', method: 'graphql' },
    authority: AUTH, kinds: ['members'], query, force: true });
  expect(query).toHaveBeenCalled(); return result.totals.members;
}
beforeEach(() => { f.directory = { isLoading: true, isComplete: false, perpetualOrganizations: [] };
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unexpected network'); })); host = createParityHost(); });
afterEach(async () => { await host.unmount(); expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });
describe('mounted landing membership aggregate', () => {
  it('mounts actual proof counts from separate real core totals and preserves unknown coverage', async () => {
    await host.render(<LedgerStrip />); expect(host.container.textContent).not.toContain('memberships');
    const first = await members('https://first.invalid/graphql', 2), second = await members('https://second.invalid/graphql', 3);
    expect([first, second]).toEqual([2, 3]);
    f.directory = { isLoading: false, isComplete: true, perpetualOrganizations: [{ id: 'Community', totalMembers: first }, { id: 'Another', totalMembers: second }] };
    await host.render(<LedgerStrip />);
    expect(host.container.textContent).toContain('2 organizations and 5 memberships');
    f.directory = { ...f.directory, isComplete: false }; await host.render(<LedgerStrip />);
    expect(host.container.textContent).toContain('2 organizations'); expect(host.container.textContent).not.toContain('5 memberships');
    f.directory = { ...f.directory, isComplete: true, perpetualOrganizations: [{ id: 'Community', totalMembers: null }] };
    await host.render(<LedgerStrip />); expect(host.container.textContent).not.toContain('memberships');
    expect(host.container.textContent).toContain('1 organization');
  });
  it('serves questions and links statically without requiring a directory or preloading evidence', () => {
    const markup = renderToStaticMarkup(<GroupsAndQuestions enabled={false} />);
    expect(markup).toContain(`What do ${DEFAULT_TOKEN_LABEL} give me?`);
    expect(markup).toContain('href="/explore/"');
    expect(markup).toContain('href="/docs/treasury-management/"');
    expect(markup.match(/<summary>/g)).toHaveLength(6);
    expect(markup).not.toContain('role="img"');
  });

  it.each([
    ['See a completed task', PRODUCT_SHOTS.taskDetail],
    ['See a past distribution', PRODUCT_SHOTS.treasury],
  ])('loads the matching archive only after %s', async (label, shot) => {
    await host.render(<GroupsAndQuestions enabled={false} />);
    const trigger = host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.startsWith(label));
    const dialog = trigger.parentNode.childNodes.find(node => node.tagName === 'DIALOG');
    dialog.showModal = vi.fn();
    trigger.focus = vi.fn();
    act(() => host.props(trigger).onClick({ currentTarget: trigger }));
    expect(trigger.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    const images = host.nodes().filter(node => node.attributes.role === 'img');
    expect(images).toHaveLength(1);
    expect(images[0].attributes).toMatchObject({ 'data-src': shot.src, 'aria-label': shot.alt });
  });

  it('waits for a resolved root route and a nearby section, then shows only public rows and stays mounted', async () => {
    let notify;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal('IntersectionObserver', class {
      constructor(callback) { notify = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    f.directory = { isLoading: false, isComplete: true, perpetualOrganizations: [
      { id: 'Test6', totalMembers: 300 },
      { id: 'Local & Remote', totalMembers: '0', logoCid: 'https://not-a-verified-logo.invalid/img.png' },
      { id: 'Poa', totalMembers: 9 },
      { id: 'Kansas Blockchain', totalMembers: '21', taskCounts: { open: 1 } },
      { id: 'Fourth', totalMembers: 4 },
    ] };
    await host.render(<GroupsAndQuestions enabled={false} />);
    expect(observe).not.toHaveBeenCalled();
    await host.render(<GroupsAndQuestions />);
    expect(observe).toHaveBeenCalledTimes(1);
    act(() => notify([{ isIntersecting: false }]));
    expect(host.container.textContent).not.toContain('Local & Remote');
    act(() => notify([{ isIntersecting: true }]));
    expect(disconnect).toHaveBeenCalledTimes(1);
    const links = host.nodes().map(node => node.attributes.href).filter(href => href?.startsWith('/home/'));
    expect(links).toEqual(['/home/?org=Kansas%20Blockchain', '/home/?org=Poa', '/home/?org=Local%20%26%20Remote']);
    expect(host.container.textContent).toContain('21 members · 1 open task');
    expect(host.container.textContent).toContain('0 members');
    expect(host.container.textContent).toContain('4 organizations and 34 memberships');
    expect(host.nodes().some(node => node.attributes.role === 'img')).toBe(false);
  });

  it('never reports a failed directory as zero and offers a retry', async () => {
    f.directory = { isLoading: false, isComplete: false, perpetualOrganizations: [], refetch: vi.fn() };
    await host.render(<GroupsAndQuestions />);
    expect(host.container.textContent).toContain('Directory unavailable');
    expect(host.container.textContent).not.toContain('0 organizations');
    await host.click(host.button('Retry directory'));
    expect(f.directory.refetch).toHaveBeenCalledTimes(1);
  });
});
