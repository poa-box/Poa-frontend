import React, { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { useOrgName } from '@/hooks/useOrgName';
const f = vi.hoisted(() => ({ roles: [], snapshot: null, authenticated: false, states: {}, refetch: vi.fn(), claim: vi.fn(), quickJoin: vi.fn(), share: vi.fn(), push: vi.fn(), replace: vi.fn(), retry: vi.fn(), router: {}, member: {}, org: {}, hydrated: true, account: `0x${'33'.repeat(20)}`, solidarity: null, atomic: null }));
vi.mock('@chakra-ui/react', async () => (await import('@/test/parityHost')).parityChakra());
vi.mock('@/components/shared/useOnboardingColors', () => ({ default: () => ({ ink: 'black', muted: 'gray', line: 'gray', primary: 'purple', surface: 'white' }) }));
vi.mock('next/router', () => ({ useRouter: () => f.router }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthHydrated: f.hydrated, isAuthenticated: f.authenticated, accountAddress: f.authenticated ? f.account : null, accountHint: { address: f.account } }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ orgName: useOrgName(), orgStatus: 'ready', quickJoinContractAddress: `0x${'11'.repeat(20)}`, ...f.org }) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ graphUsername: f.authenticated ? 'fresh_user' : null, address: f.authenticated ? f.account : null, refetchUserData: f.retry, ...f.member }) }));
vi.mock('@/context/WalletContext', () => ({ useWalletUI: () => ({ openConnectModal: vi.fn() }), useWalletRuntimeControl: () => ({}) }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3: () => ({ organization: { quickJoinWithUser: f.quickJoin }, isReady: true, executeWithNotification: fn => fn() }) }));
vi.mock('@/hooks/useZkEmailInviteSummary', () => ({ useZkEmailInviteSummary: () => ({ status: 'absent' }) }));
vi.mock('@/hooks/useAuthorityJoinRoles', () => ({ useAuthorityJoinRoles: () => ({ roles: f.roles, snapshot: f.snapshot, states: f.states, authority: { enabled: true, paused: false }, refetch: f.refetch }) }));
vi.mock('@/hooks/accessV2', () => ({ useAuthorityActions: () => ({ claim: f.claim, isBusy: () => false }) }));
vi.mock('@/components/accessV2/SubjectVouchPanel', () => ({ default: ({ user }) => <span>Vouch target: {user}</span> }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/components/common/SEOHead', () => ({ default: () => null }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/components/common/AccountControl', () => ({ default: () => <span>Account</span> }));
vi.mock('@/components/common/WalletActionButton', () => ({ default: ({ children }) => <button>{children}</button> }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: props => { f.solidarity = props; return props.isOpen ? <span>Account-only creation</span> : null; } }));
vi.mock('@/components/passkey/PasskeyOnboardingModal', () => ({ default: props => { f.atomic = props; return props.isOpen ? <span>Atomic account and membership</span> : null; } }));
vi.mock('@/components/account/SignupModal', () => ({ default: () => null }));
vi.mock('@/components/zkEmail/EmailInviteCard', () => ({ default: () => <span>Email invite options</span> }));
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));
vi.mock('@/util/shortLinks', () => ({ shareUrl: (...args) => f.share(...args) }));
import JoinPage from '@/components/join/JoinPage';
const role = (id, defaultAllow, quorum = 0) => ({ subjectId: id, name: `Role ${id}`, defaultAllow, vouchConfig: quorum ? { quorum, enabled: true, voucherSubjectId: '9', epoch: '0' } : null, permEffective: () => '1' });
const configure = configs => { f.roles = configs; f.snapshot = { coverage: { status: 'complete' }, data: { subjects: configs } }; };
let host;
const render = () => act(async () => { await host.render(<JoinPage />); });
beforeEach(() => { vi.clearAllMocks(); f.authenticated = false; f.hydrated = true; f.member = {}; f.router = { isReady: true, query: { org: 'Any community' }, push: f.push, replace: f.replace }; f.replace.mockResolvedValue(true); f.states = { 7: { reason: 3 } }; f.solidarity = null; f.atomic = null; configure([role('7', false, 1)]); f.refetch.mockResolvedValue(); f.quickJoin.mockResolvedValue({ success: true }); f.share.mockResolvedValue('https://public.invalid/vouch'); vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn() } }); vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No network in mounted test'); })); host = createParityHost(); });
afterEach(async () => { await host.unmount(); f.org = {}; expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });
describe('newcomer account creation before vouching', () => {
 it('routes a known closed vouch-gated autojoin role through account-only creation', async () => {
  await render(); expect(host.container.textContent).toContain('Create your account first');
  expect(host.container.textContent).not.toContain('Join as Role 7');
  await host.click(host.button('Create account'));
  expect(f.solidarity).toMatchObject({ isOpen: true, variant: 'join', needsVouch: true }); expect(f.atomic).toBeNull();
  expect(host.container.textContent).toContain('Account-only creation'); expect(f.quickJoin).not.toHaveBeenCalled();
 });
 it('preserves atomic creation for every explicitly observed open autojoin role', async () => {
  configure([role('7', true)]); await render(); await host.click(host.button('Create account'));
  expect(f.atomic).toMatchObject({ isOpen: true, variant: 'join', paymasterHatId: '7' }); expect(f.solidarity).toBeNull();
  expect(host.container.textContent).toContain('Atomic account and membership');
 });
 it('honors an explicit zero autojoin permission without inferring atomic signup from an open role', async () => {
  configure([{ ...role('7', true), permEffective: () => 0n }]);
  await render(); await host.click(host.button('Create account'));
  expect(f.atomic).toBeNull();
  expect(f.solidarity).toMatchObject({ isOpen: true, needsVouch: false });
  expect(f.quickJoin).not.toHaveBeenCalled();
 });
 it('requires account-first for a mixture of open and known vouch-gated roles', async () => {
  configure([role('7', true), role('8', false, 1)]); await render(); await host.click(host.button('Create account'));
  expect(f.solidarity.needsVouch).toBe(true); expect(f.atomic).toBeNull();
 });
 it.each(['missing-default','open-plus-unknown','vouch-plus-unknown','closed-no-quorum','incomplete'])('withholds signup when configuration is %s', async state => {
  const unknown = role('8', undefined);
  if (state === 'missing-default') { configure([role('7', false, 1)]); f.snapshot.data.subjects = [{ ...f.roles[0], defaultAllow: undefined }]; }
  if (state === 'open-plus-unknown') configure([role('7', true), unknown]);
  if (state === 'vouch-plus-unknown') configure([role('7', false, 1), unknown]);
  if (state === 'closed-no-quorum') configure([role('7', false)]);
  if (state === 'incomplete') f.snapshot.coverage.status = 'incomplete';
  await render(); expect(host.button('Create account')).toBeUndefined(); expect(host.container.textContent).toContain('Membership options unavailable');
  expect(f.atomic).toBeNull(); expect(f.solidarity).toBeNull(); await host.click(host.button('Try again')); expect(f.refetch).toHaveBeenCalledOnce();
 });
 it('keeps the new account on Join for a real vouch link and waits for current eligibility before joining', async () => {
  await render(); await host.click(host.button('Create account'));
  f.states = { 7: { reason: 9 } }; f.authenticated = true; await act(async () => { f.solidarity.onSuccess({ accountAddress: f.account }); }); await render();
  expect(f.refetch).toHaveBeenCalledOnce();
  expect(f.push).not.toHaveBeenCalled(); expect(host.container.textContent).toContain('Your membership');
  expect(host.container.textContent).toContain(f.account); expect(host.props(host.button('Join organization')).disabled).toBe(true);
  await host.click(host.button('Copy your vouch link')); expect(f.share).toHaveBeenCalledWith('/join/', { org: 'Any community', hatId: '7', vouch: f.account });
  expect(f.quickJoin).not.toHaveBeenCalled(); f.states = { 7: { reason: 0 } }; await render();
  await host.click(host.button('Join organization')); expect(f.quickJoin).toHaveBeenCalledExactlyOnceWith(`0x${'11'.repeat(20)}`, { paymasterHatIds: ['7'] });
  expect(f.refetch).toHaveBeenCalledOnce();
 });
});


describe('resolved membership summary', () => {
 it('explains held organization membership while keeping additional roles reachable', async () => {
  f.authenticated = true;
  configure([role('7', true), { ...role('8', true), permEffective: () => '0' }]);
  f.states = { 7: { reason: 3 }, 8: { reason: 0 } };
  await render();
  expect(host.container.textContent).toContain('You’re a member of Any community');
  expect(host.button('Join organization')).toBeUndefined();
  expect(host.button('Join Role 8')).toBeDefined();
 });
 it('does not infer complete organization membership from one held autojoin role', async () => {
  f.authenticated = true; configure([role('7', true), role('8', true)]);
  f.states = { 7: { reason: 3 }, 8: { reason: 9 } }; await render();
  expect(host.container.textContent).not.toContain('You’re a member of Any community');
  expect(host.container.textContent).toContain('Role 8: ');
  expect(host.props(host.button('Join organization')).disabled).toBe(true);
 });
 it.each([undefined, { error: true }, { reason: 6 }])('explains unresolved or unavailable membership %j', async preflight => {
  f.authenticated = true; f.states = { 7: preflight }; await render();
  expect(host.container.textContent).toContain('Role 7: ');
  expect(host.container.textContent).not.toContain('You’re a member of Any community');
  expect(host.props(host.button('Join organization')).disabled).toBe(true);
 });
});

describe('returning members entering an organization', () => {
  it('withholds role options through auth restoration and a delayed membership read, then replaces Join with the selected profile', async () => {
    f.hydrated = false;
    f.member = { hasMemberRole: true, userDataLoading: true };
    await render();
    expect(host.container.textContent).toContain('Getting your account ready');
    expect(host.container.textContent).not.toContain('Choose a role');
    expect(f.replace).not.toHaveBeenCalled();

    f.hydrated = true;
    f.authenticated = true;
    const membership = Promise.withResolvers();
    const resolved = membership.promise.then(async value => { f.member = value; await render(); });
    await render();
    expect(host.container.textContent).toContain('Checking your membership');
    expect(host.container.textContent).not.toMatch(/Choose a role|Join organization|You’re a member of/);
    expect(f.replace).not.toHaveBeenCalled();

    membership.resolve({ hasMemberRole: true, userDataLoading: false });
    await resolved;
    expect(f.replace).toHaveBeenCalledExactlyOnceWith('/profile/?org=Any+community');
    expect(host.container.textContent).toContain('Opening your profile');
    expect(host.container.textContent).not.toContain('Choose a role');
  });

  it('checks the default organization on a white-label host and ignores an earlier account result', async () => {
    f.router.query = {};
    window.location = { hostname: 'poa.earth', search: '' };
    f.authenticated = true;
    f.member = { address: `0x${'99'.repeat(20)}`, hasMemberRole: true, userDataLoading: false };
    await render();
    expect(f.replace).not.toHaveBeenCalled();
    expect(host.container.textContent).toContain('Checking your membership');
    f.member = { hasMemberRole: true, userDataLoading: false };
    await render();
    expect(f.replace).toHaveBeenCalledExactlyOnceWith('/profile/?org=Test6');
  });

  it('carries a verified deep-link organization and chain to its own profile', async () => {
    const orgId = `0x${'22'.repeat(32)}`;
    f.router.query = { org: 'Any community', orgId, chainId: '100' };
    f.authenticated = true;
    f.org = { orgStatus: 'loading' };
    f.member = { hasMemberRole: true, userDataLoading: false };
    await render();
    expect(host.container.textContent).toContain('Checking your membership');
    expect(f.replace).not.toHaveBeenCalled();
    f.org = { orgId, orgChainId: 100, orgStatus: 'ready' };
    await render();
    expect(f.replace).toHaveBeenCalledExactlyOnceWith(`/profile/?org=Any+community&orgId=${orgId}&chainId=100`);
  });

  it('allows a retry on an unavailable membership read and shows genuine newcomers their joining options', async () => {
    f.authenticated = true;
    f.member = { userDataLoading: false, error: { message: 'Unavailable' } };
    await render();
    expect(host.container.textContent).toContain('We couldn’t check your membership');
    expect(host.container.textContent).not.toContain('Choose a role');
    await host.click(host.button('Try again'));
    expect(f.retry).toHaveBeenCalledOnce();
    f.member = { userDataLoading: false, hasMemberRole: false };
    await render();
    expect(host.container.textContent).toContain('Choose a role');
    expect(host.container.textContent).toContain('Copy your vouch link');
    expect(f.replace).not.toHaveBeenCalled();
  });

  it('lets a member retry a failed profile navigation without offering role claims', async () => {
    f.authenticated = true;
    f.member = { hasMemberRole: true, userDataLoading: false };
    f.replace.mockRejectedValueOnce(new Error('Navigation unavailable'));
    await render();
    expect(host.container.textContent).toContain('We couldn’t open your profile.');
    expect(host.container.textContent).not.toContain('Choose a role');
    await host.click(host.button('Try again'));
    expect(f.replace).toHaveBeenCalledTimes(2);
    expect(host.container.textContent).toContain('Opening your profile');
  });

  it.each([{ view: 'roles' }, { hatId: '7', vouch: `0x${'99'.repeat(20)}` }])('preserves intentional role navigation %j', async query => {
    f.router.query = { ...f.router.query, ...query };
    f.authenticated = true;
    f.member = { hasMemberRole: true, userDataLoading: false };
    await render();
    expect(host.container.textContent).toContain(query.vouch ? 'Vouch request' : 'Choose a role');
    if (query.vouch) expect(host.container.textContent).toContain(query.vouch);
    expect(f.replace).not.toHaveBeenCalled();
  });
});
