import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import JoinPage from '@/components/join/JoinPage';
import SubjectVouchPanel from '@/components/accessV2/SubjectVouchPanel';
import { PERM_KEYS } from '@/lib/accessV2/permKeys';

const state = vi.hoisted(() => ({
  viewer: '0x' + 'a'.repeat(40), vouchStatus: null,
  query: {}, actions: [], vouch: null, revoke: null, viewerHasVouched: false, username: null,
  authenticated: true, hydrated: true, roles: [], authority: {}, states: {}, loading: false, error: null,
  claim: null, refetch: null, connect: null, share: null, push: null, quickJoin: null, ready: true,
  snapshot: null, inviteInfo: false, inviteStatus: 'absent', inviteRefresh: null, passkeyProps: null, solidarityProps: null,
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/mockChakra')).mockChakra(state.actions));
vi.mock('next/router', () => ({ useRouter: () => ({ query: state.query, push: state.push }) }));
vi.mock('next/link', () => ({ default: ({ children }) => children }));
vi.mock('@/context/authState', () => ({ useAuth: () => ({ isAuthenticated: state.authenticated, isAuthHydrated: state.hydrated, accountAddress: state.authenticated ? state.viewer : null }) }));
vi.mock('@/context/WalletContext', () => ({ useWalletUI: () => ({ openConnectModal: state.connect, preloadRuntime: vi.fn() }), useWalletRuntimeControl: () => ({ runtimeError: null }) }));
vi.mock('@/context/POContext', () => ({ usePOContext: () => ({ orgName: 'Test6', quickJoinContractAddress: '0x' + '1'.repeat(40) }) }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => ({ graphUsername: 'alice' }) }));
vi.mock('@/context/IdentityContext', () => ({ useIdentity: () => ({ username: state.username }) }));
vi.mock('@/hooks/useIpfsImage', () => ({ default: () => null }));
vi.mock('@/hooks/useWeb3Services', () => ({ useWeb3: () => ({ organization: { quickJoinWithUser: state.quickJoin }, isReady: state.ready, executeWithNotification: fn => fn() }) }));
vi.mock('@/hooks/useZkEmailInviteSummary', () => ({ useZkEmailInviteSummary: () => ({ status: state.inviteStatus, claimableInfoFor: () => ({ claimable: state.inviteInfo }), refresh: state.inviteRefresh }) }));
vi.mock('@/util/shortLinks', () => ({ shareUrl: (...args) => state.share(...args) }));
vi.mock('@/components/shared/useOnboardingColors', () => ({ default: () => ({ ink: 'black', muted: 'gray', line: 'gray', primary: 'purple', surface: 'white' }) }));
vi.mock('@/hooks/useAuthorityJoinRoles', () => ({ useAuthorityJoinRoles: () => ({
  roles: state.roles, authority: state.authority, loading: state.loading, error: state.error,
  states: state.states, snapshot: state.snapshot, refetch: state.refetch,
}) }));
vi.mock('@/hooks/accessV2', () => ({
  useAuthorityActions: () => ({ claim: state.claim, vouch: state.vouch, revokeVouch: state.revoke, isBusy: () => false }),
  useSubjectVouches: () => ({
    config: { enabled: true, quorum: 1 }, records: [],
    progress: { count: 0, quorum: 1, met: false, stale: 0 }, progressCopy: '0 of 1 vouches',
    vouchGate: { can: true }, viewerHasVouched: state.viewerHasVouched, enabled: true,
    refetch: vi.fn(), subject: { name: 'Delegates' }, ...state.vouchStatus,
  }),
}));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/components/common/SEOHead', () => ({ default: () => null }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/components/common/AccountControl', () => ({ default: () => 'Signed in as Alice' }));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: props => { state.solidarityProps = props; return null; } }));
vi.mock('@/components/passkey/PasskeyOnboardingModal', () => ({ default: props => { state.passkeyProps = props; return null; } }));
vi.mock('@/components/account/SignupModal', () => ({ default: () => null }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/components/shared/PulseLoader', () => ({ default: () => null }));

describe('shared vouch links identify the authority action recipient', () => {
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    state.query = {};
    state.actions.length = 0;
    state.vouch = vi.fn().mockResolvedValue({ success: true });
    state.revoke = vi.fn().mockResolvedValue({ success: true });
    state.viewerHasVouched = false;
    state.vouchStatus = null;
    state.username = null;
    state.authenticated = true;
    state.hydrated = true;
    state.roles = [{ subjectId: '123', name: 'Delegates', vouchConfig: { quorum: 1, enabled: true, voucherSubjectId: '9', epoch: '0' } }];
    state.authority = { enabled: true, paused: false, loading: false };
    state.states = { 123: { reason: 3 } };
    state.loading = false;
    state.error = null;
    state.ready = true;
    state.inviteStatus = 'absent';
    state.inviteInfo = false;
    state.claim = vi.fn().mockResolvedValue({ success: true });
    state.refetch = vi.fn();
    state.connect = vi.fn().mockResolvedValue(undefined);
    state.share = vi.fn().mockResolvedValue('https://poa.box/join/?short-code&a=target&h=role');
    state.push = vi.fn();
    state.quickJoin = vi.fn().mockResolvedValue({ success: true });
    state.inviteRefresh = vi.fn();
    state.snapshot = null;
    state.passkeyProps = null;
    state.solidarityProps = null;
  });
  const button = label => {
    const action = state.actions.find(candidate => (Array.isArray(candidate.children) ? candidate.children.join('') : candidate.children) === label);
    expect(action).toBeDefined();
    expect(action.isDisabled).toBeFalsy();
    return action;
  };

  it.each([
    ['subjectId', '0x' + 'b'.repeat(40), 'bob'],
    ['hatId', '0x' + 'Ab'.repeat(20), null],
  ])('shows the exact recipient before vouching through a %s link', async (key, target, username) => {
    state.query = { [key]: '123', vouch: target };
    state.username = username;
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(target.toLowerCase()).not.toBe(state.viewer);
    expect(html).toContain('Check the person and role');
    expect(html).toContain('Vouching for');
    expect(html).toContain(target);
    if (username) expect(html).toContain(username);
    expect(html.indexOf(target)).toBeLessThan(html.indexOf('Vouch for them'));
    await button('Vouch for them').onClick();
    expect(state.vouch).toHaveBeenCalledWith('123', target);
  });

  it('puts signing in first for an unauthenticated member following a vouch request', () => {
    state.authenticated = false;
    state.query = { hatId: '123', vouch: '0x' + 'b'.repeat(40) };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Sign in to vouch');
    expect(html).toContain(state.query.vouch);
    expect(html.indexOf('Sign in')).toBeLessThan(html.indexOf('Create account'));
    expect(state.vouch).not.toHaveBeenCalled();
  });

  it('shows the viewer as recipient when checking their own vouches', () => {
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain(state.viewer);
    expect(html).toContain('Vouching for');
  });

  it.each([true, false])('never presents unknown progress as zero (checking=%s)', async checking => {
    const retryVouches = vi.fn().mockResolvedValue(undefined);
    const progressCopy = checking ? 'Checking vouches…' : 'Current vouches could not be verified.';
    state.vouchStatus = {
      checking, progressCopy, retryVouches, progress: { count: null, known: false, quorum: 1 },
      vouchGate: { can: false, reason: progressCopy },
    };
    const html = renderToStaticMarkup(React.createElement(SubjectVouchPanel, { subjectId: '456', user: '0x' + 'c'.repeat(40) }));
    expect(html.split(progressCopy)).toHaveLength(2);
    expect(html).not.toContain('Nobody has vouched');
    expect(html).not.toContain('aria-label="Vouches for Delegates"');
    expect(html.includes('Retry vouch check')).toBe(!checking);
    if (!checking) {
      await button('Retry vouch check').onClick();
      expect(retryVouches).toHaveBeenCalledTimes(1);
    }
  });

  it('never offers a self-vouch action, including differently cased addresses', () => {
    state.query = { subjectId: '123', vouch: state.viewer.toUpperCase().replace('0X', '0x') };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('aria-label="Vouches for Delegates"');
    expect(html).toContain('0 of 1 vouches');
    expect(html).toContain('Copy your vouch link');
    expect(html).not.toContain('Vouch for them');
    expect(html).not.toContain('Take back my vouch');
    expect(state.vouch).not.toHaveBeenCalled();
  });

  it('keeps an email route visible alongside held roles without enabling a premature join', async () => {
    state.inviteStatus = 'active'; state.inviteInfo = true;
    state.roles.push({ subjectId: '456', name: 'Invited role' });
    state.states[456] = { reason: 9 };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Roles you hold');
    expect(html).toContain('Email invitation');
    expect(html.match(/Continue with email/g)).toHaveLength(1);
    const join = state.actions.find(x => Array.isArray(x.children) && x.children.join('') === 'Join Invited role');
    expect(join.isDisabled).toBe(true);
    await button('Continue with email').onClick();
    expect(state.push).toHaveBeenCalledWith('/claim/?org=Test6');
    expect(state.claim).not.toHaveBeenCalled();
  });

  it('keeps recipient identity on the shared panel when revoking from another caller', async () => {
    const target = '0x' + 'c'.repeat(40);
    state.viewerHasVouched = true;
    const html = renderToStaticMarkup(React.createElement(SubjectVouchPanel, { subjectId: '456', user: target }));
    expect(html).toContain(target);
    expect(html.indexOf(target)).toBeLessThan(html.indexOf('Take back my vouch'));
    await button('Take back my vouch').onClick();
    expect(state.revoke).toHaveBeenCalledWith('456', target);
    expect(state.vouch).not.toHaveBeenCalled();
  });

  it.each([true, false])('withholds account and membership actions until identity is hydrated (authenticated=%s)', authenticated => {
    state.hydrated = false;
    state.authenticated = authenticated;
    state.query = { subjectId: '123', vouch: '0x' + 'b'.repeat(40) };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Getting your account ready');
    expect(html).not.toContain('Create account');
    expect(html).not.toContain('Vouch for them');
    expect(html).not.toContain('Choose a role');
  });

  it.each(['loading', 'disabled', 'error'])('withholds membership controls when authority is %s', condition => {
    if (condition === 'loading') state.authority.loading = true;
    if (condition === 'disabled') state.authority.enabled = false;
    if (condition === 'error') state.error = new Error('Unavailable');
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).not.toContain('Choose a role');
    expect(html).not.toContain('Vouch for them');
    expect(html).toContain(condition === 'loading' ? 'Loading membership options' : 'Membership options unavailable');
  });

  it('explains the routes before signup, shows the default role first and offers email only once', () => {
    state.authenticated = false;
    state.inviteStatus = 'active';
    state.inviteInfo = true;
    state.roles.push({ subjectId: '456', name: 'Member', defaultAllow: true, permEffective: key => key === PERM_KEYS.QJ_AUTOJOIN ? 1n : 0n });
    state.snapshot = { coverage: { status: 'complete' }, data: { subjects: [{ subjectId: '456', defaultAllow: true }] } };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Ways to join');
    expect(html).not.toContain('Choose a role');
    expect(html.indexOf('Open signup')).toBeLessThan(html.indexOf('Delegates'));
    expect(html).toContain('Email invitation or 1 vouch');
    expect(html.match(/Continue with email/g)).toHaveLength(1);
  });

  it('prioritizes the requested role and avoids live vouch panels for closed groups', () => {
    state.roles.push({ ...state.roles[0], subjectId: '456', name: 'Coaches' });
    state.states[456] = { reason: 0 };
    const normal = renderToStaticMarkup(React.createElement(JoinPage));
    expect(normal.match(/Vouching for/g)).toHaveLength(1);
    expect(normal.indexOf('Coaches')).toBeLessThan(normal.indexOf('Roles you hold'));
    state.query = { subjectId: '123', vouch: '0x' + 'c'.repeat(40) };
    const deepLink = renderToStaticMarkup(React.createElement(JoinPage));
    expect(deepLink.indexOf(state.query.vouch)).toBeLessThan(deepLink.indexOf('Coaches'));
    expect(deepLink).toContain(state.query.vouch);
  });

  it('claims a preflight-approved role through the authority callback', async () => {
    state.states = { 123: { reason: 0 } };
    renderToStaticMarkup(React.createElement(JoinPage));
    await button('Join Delegates').onClick();
    expect(state.claim).toHaveBeenCalledWith('123', 'Delegates');
    expect(state.refetch).not.toHaveBeenCalled();
  });

  it.each(['paused', 'unknown', 'denied'])('does not submit a role claim when %s, even if its handler is invoked', async condition => {
    state.states = { 123: { reason: 0 } };
    if (condition === 'paused') state.authority.paused = true;
    if (condition === 'unknown') state.states = {};
    if (condition === 'denied') state.states = { 123: { reason: 1 } };
    renderToStaticMarkup(React.createElement(JoinPage));
    const action = state.actions.find(candidate => Array.isArray(candidate.children) && candidate.children.join('') === 'Join Delegates');
    expect(action.isDisabled).toBeTruthy();
    await action.onClick();
    expect(state.claim).not.toHaveBeenCalled();
  });

  it('keeps mixed auto-join and vouched roles available and uses configured authority ids for onboarding', async () => {
    state.roles.push({ subjectId: '456', name: 'Member', permEffective: key => key === PERM_KEYS.QJ_AUTOJOIN ? 1n : 0n });
    state.states[456] = { reason: 0 };
    state.snapshot = { coverage: { status: 'complete' }, data: { subjects: [{ subjectId: '456', defaultAllow: true, vouchConfig: null }] } };
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Delegates');
    expect(state.passkeyProps).toMatchObject({ variant: 'join', showWalletOption: true, paymasterHatId: '456' });
    expect(state.solidarityProps).toBeNull();
    await button('Join organization').onClick();
    expect(state.quickJoin).toHaveBeenCalledWith('0x' + '1'.repeat(40), { paymasterHatIds: ['456'] });
  });

  it('uses shared account creation for a native open role without auto-join configuration', async () => {
    state.authenticated = false;
    state.roles = [{ subjectId: '789', name: 'Open role', defaultAllow: true }];
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Get started');
    expect(html).toContain('Join Test6');
    expect(html).toContain('Create account');
    expect(state.solidarityProps).not.toBeNull();
    expect(state.passkeyProps).toBeNull();
    await button('Use a wallet instead').onClick();
    expect(state.connect).toHaveBeenCalledOnce();
    expect(state.connect.mock.calls[0][0].signal).toBeInstanceOf(AbortSignal);
  });

  it('can retry email discovery independently when joining by vouch is also available', async () => {
    state.inviteStatus = 'unknown';
    const html = renderToStaticMarkup(<JoinPage />);
    expect(html).not.toContain('Continue with email');
    expect(html).toContain('Copy your vouch link');
    await button('Retry email invitations').onClick();
    expect(state.inviteRefresh).toHaveBeenCalledOnce();
    expect(state.refetch).not.toHaveBeenCalled();
  });

  it.each(['active', 'degraded'])('honors %s email invitations without advertising direct signup', async status => {
    state.authenticated = false;
    state.roles = [{ subjectId: '789', name: 'Invited role', defaultAllow: false }];
    state.inviteStatus = status;
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).toContain('Join Test6 by email');
    expect(html).not.toContain('Create account');
    await button('Continue with email').onClick();
    expect(state.push).toHaveBeenCalledWith('/claim/?org=Test6');
  });

  it.each(['absent', 'dormant', 'loading', 'unknown'])('does not advertise an email claim when invitations are %s', status => {
    state.authenticated = false;
    state.roles = [];
    state.inviteStatus = status;
    const html = renderToStaticMarkup(React.createElement(JoinPage));
    expect(html).not.toContain('Continue with email');
    expect(html).not.toContain('Create account');
  });

  it('copies a short vouch link with the same authority subject and resolved account', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    renderToStaticMarkup(React.createElement(JoinPage));
    await button('Copy your vouch link').onClick();
    expect(state.share).toHaveBeenCalledWith('/join/', { org: 'Test6', hatId: '123', vouch: state.viewer });
    expect(writeText).toHaveBeenCalledWith('https://poa.box/join/?short-code&a=target&h=role');
  });
});
