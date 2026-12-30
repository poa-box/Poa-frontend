import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const fixture = vi.hoisted(() => ({ po: {}, user: {}, actions: [] }));
vi.mock('@/hooks/useTransactionWithNotification', () => ({ useTransactionWithNotification: () => ({ executeWithNotification: vi.fn() }) }));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra(fixture.actions);
  chakra.Heading = React.forwardRef(function Heading({ children, tabIndex }, ref) {
    return <h2 tabIndex={tabIndex} ref={ref}>{children}</h2>;
  });
  chakra.Link = function Link({ href, children }) { return <a href={href}>{children}</a>; };
  const Box = chakra.Box;
  chakra.Box = function ProgressBox({ role, children, ...props }) {
    return role === 'progressbar'
      ? <div role={role} aria-valuenow={props['aria-valuenow']} aria-valuemax={props['aria-valuemax']}>{children}</div>
      : <Box {...props}>{children}</Box>;
  };
  chakra.Tabs = ({ index, onChange, children }) => {
    fixture.tabs = { index, onChange };
    return children;
  };
  return chakra;
});
vi.mock('@/context/POContext', () => ({ usePOContext: () => fixture.po }));
vi.mock('@/context/UserContext', () => ({ useUserContext: () => fixture.user }));
vi.mock('@/templateComponents/studentOrgDAO/NavBar', () => ({ default: () => null }));
vi.mock('@/components/shared/CommunityLoadingState', () => ({ default: () => null }));
vi.mock('@/components/shared/OrgDeadEnd', () => ({ useOrgGate: () => null }));
vi.mock('@/hooks/useOrgTheme', () => ({ useOrgTheme: () => ({ pageBackground: () => 'black' }) }));
vi.mock('@/hooks/useOrgName', () => ({ useOrgName: () => 'Test6' }));
vi.mock('@/hooks/useEducationCreateGate', () => ({ useEducationCreateGate: () => ({ canCreateModule: true }) }));
vi.mock('@/features/tour', () => ({ useTour: () => ({ isActive: false }) }));
vi.mock('@/components/eduHub/CreateModuleModal', () => ({ default: () => null }));
vi.mock('@/components/eduHub/QuizModal', () => ({ default: ({ primary }) => <span data-primary={primary}>Take quiz</span> }));
vi.mock('next/router', () => ({ useRouter: () => fixture.router }));
import EducationHub from '@/components/eduHub/EducationHub';
const render = () => renderToStaticMarkup(React.createElement(EducationHub));
beforeEach(() => {
  fixture.actions.length = 0;
  fixture.router = { isReady: true, pathname: '/learn', query: { org: 'Test6', chainId: '100' }, replace: vi.fn() };
  fixture.po = { orgStatus: 'ready', educationHubEnabled: true, poContextLoading: false, educationModules: [],
    educationModulesRead: { complete: true, loading: false, error: null, refetch: vi.fn() } };
  fixture.user = { address: 'member', completedModules: [], isAccountReady: true, userDataLoading: false,
    completedModulesRead: { complete: true, loading: false, error: null, refetch: vi.fn() } };
});
describe('actual education library completeness and retry presentation', () => {
  it('shows the empty invitation only for a complete known-empty library', () => {
    const empty = render();
    expect(empty).toContain('No learning modules yet.');
    expect(empty).not.toMatch(/progressbar|of 0 completed/);
    expect(fixture.actions.map(action => action.children)).toEqual(['Add module']);
    fixture.po.educationModulesRead = { ...fixture.po.educationModulesRead, complete: false, error: 'Unavailable' };
    const failed = render();
    expect(failed).toContain('The learning library is unavailable'); expect(failed).toContain('Try again');
    expect(failed).not.toContain('No learning modules yet.');
    fixture.po.educationModulesRead = { ...fixture.po.educationModulesRead, loading: true, error: null };
    expect(render()).toContain('Loading the learning library');
  });
  it('prioritizes the quiz when the module only has a metadata pointer or an invalid resource', () => {
    const lesson = { id: 'lesson', moduleId: '1', name: 'A lesson', ipfsHash: 'QmMetadata',
      question: 'Why?', answers: [{ index: 0, answer: 'Together' }, { index: 1, answer: 'Alone' }] };
    fixture.po.educationModules = [lesson];
    for (const link of [undefined, ' ', 'invalid', 'data:text/plain,lesson']) {
      lesson.link = link;
      const html = render();
      expect(html).not.toContain('Start reading');
      expect(html).toContain('data-primary="true">Take quiz');
    }
    lesson.link = 'https://example.org/reading';
    const html = render();
    expect(html).toContain('Start reading');
    expect(html).toContain('data-primary="false">Take quiz');
    fixture.user.completedModules = [{ moduleId: '1' }];
    expect(render()).toContain('Read again');
    lesson.link = '';
    expect(render()).not.toMatch(/Read again|Take quiz/);
  });
  it('counts only matching library modules once across every filter', () => {
    fixture.po.educationModules = ['1', '2', '3'].map(moduleId => ({ id: moduleId, moduleId, payoutRaw: '0' }));
    fixture.user.completedModules = ['1', '1', '9'].map(moduleId => ({ moduleId }));
    for (const filter of [undefined, 'to-learn', 'completed']) {
      fixture.router.query.filter = filter;
      const html = render();
      expect(html).toContain('1 of 3 completed');
      expect(html).toContain('role="progressbar" aria-valuenow="1" aria-valuemax="3"');
      expect(html).not.toContain('Earn Shares by passing');
    }
    fixture.user.completedModules = [];
    expect(render()).toContain('0 of 3 completed');
  });
  it('withholds personal counts until account, library and history are known', () => {
    fixture.po.educationModules = [{ id: '1', moduleId: '1' }];
    for (const change of [{ address: null }, { isAccountReady: false }, { userDataLoading: true },
      { completedModulesRead: undefined }, { completedModulesRead: { complete: false } }, { completedModules: undefined }]) {
      const user = fixture.user;
      fixture.user = { ...user, ...change };
      expect(render()).not.toMatch(/progressbar|of 1 completed|completed every module/);
      fixture.user = user;
    }
  });
  it('waits for the full library before declaring all modules complete', () => {
    fixture.router.query.filter = 'to-learn';
    fixture.po.educationModules = [{ id: 'lesson', moduleId: '1', name: 'Known lesson' }];
    fixture.user.completedModules = [{ moduleId: '1' }];
    fixture.po.educationModulesRead.complete = false;
    const partial = render();
    expect(fixture.tabs.index).toBe(0);
    expect(partial).toContain('Known lesson');
    expect(partial).toContain('Progress pending');
    expect(partial).not.toMatch(/progressbar|of 1 completed/);
    expect(partial).not.toContain('You’ve completed every module.');
    fixture.po.educationModulesRead.complete = true;
    const complete = render();
    expect(complete).toContain('You’ve completed every module.');
    expect(complete).toContain('1 of 1 completed');
    expect(fixture.tabs.index).toBe(1);
  });
  it('restores valid filters and preserves organization and other parameters on shallow changes', () => {
    fixture.po.educationModules = [{ id: 'lesson', moduleId: '1', name: 'Lesson' }];
    const { router } = fixture;
    const original = { ...router.query, tag: ['one', 'two'] };
    router.query = { ...original, filter: 'completed' };
    render();
    expect(fixture.tabs.index).toBe(2);
    fixture.tabs.onChange(1);
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/learn', query: { ...original, filter: 'to-learn' } },
      undefined, { shallow: true, scroll: false });
    router.query.filter = 'to-learn';
    render();
    expect(fixture.tabs.index).toBe(1);
    fixture.tabs.onChange(0);
    expect(router.replace).toHaveBeenLastCalledWith({ pathname: '/learn', query: original },
      undefined, { shallow: true, scroll: false });
    for (const value of [undefined, 'invalid', ['completed']]) {
      router.query.filter = value;
      render();
      expect(fixture.tabs.index).toBe(0);
    }
    router.query.filter = 'completed';
    fixture.user.isAccountReady = false;
    render();
    expect(fixture.tabs.index).toBe(0);
    expect(router.replace).toHaveBeenCalledTimes(2);
  });
  it('keeps known cards/rewards and quiz access while progress is unknown on a partial learner refresh', () => {
    fixture.po.educationModules = [{ id: 'raw-module-id', moduleId: '9007199254740993', name: 'Historic lesson',
      payoutRaw: '1', payout: '0', description: 'Shared knowledge', question: 'Why?', answers: [{ index: 0, answer: 'Together' }, { index: 1, answer: 'Alone' }] }];
    fixture.user.completedModulesRead = { ...fixture.user.completedModulesRead, complete: false, error: 'Incomplete' };
    const html = render();
    expect(html).toContain('Historic lesson'); expect(html).toContain('0.000000000000000001');
    expect(html).toContain('Progress pending'); expect(html).toContain('Completed<div>—</div>'); expect(html).toContain('Take quiz');
    fixture.actions.find(action => action.children === 'Try again').onClick();
    expect(fixture.po.educationModulesRead.refetch).toHaveBeenCalledOnce(); expect(fixture.user.completedModulesRead.refetch).toHaveBeenCalledOnce();
    fixture.po.educationModulesRead.loading = true; render();
    expect(fixture.actions.findLast(action => action.children === 'Try again').isDisabled).toBe(true);
  });
  it('keeps signed-out quiz reading available and explains why personal progress is unavailable', () => {
    fixture.po.educationModules = [{ id: 'module', moduleId: '1', name: 'A shared lesson', payoutRaw: '1', question: 'Why?', answers: [{ index: 0, answer: 'Together' }, { index: 1, answer: 'Alone' }] }];
    fixture.user.address = null; fixture.user.completedModulesRead.complete = false;
    const html = render();
    expect(html).toContain('Sign in to see progress'); expect(html).toContain('Take quiz'); expect(html).toContain('Completed<div>—</div>');
  });
  it('matches exact raw module IDs against the complete learner history and includes modules beyond the old 50-row cap', () => {
    fixture.po.educationModules = Array.from({ length: 51 }, (_, n) => ({ id: `hub-${9007199254740993n + BigInt(n)}`,
      moduleId: (9007199254740993n + BigInt(n)).toString(), name: `Historic lesson ${n}`, payoutRaw: '9007199254740993123456789012345678' }));
    fixture.user.completedModules = [{ id: 'completion', moduleId: fixture.po.educationModules.at(-1).moduleId }];
    const html = render(); expect(html).toContain('Historic lesson 50'); expect(html).toContain('All modules<div>51</div>');
    expect(html).toContain('Completed<div>1</div>');
    expect(html).toContain('9007199254740993.123456789012345678');
    expect(html).not.toContain('Progress pending');
  });
});

it('keeps completion authoritative through failed/loading material, and retries failed quizzes', () => {
  fixture.po.educationModules = [{ id: 'module', moduleId: '1', name: 'Lesson', contentUnavailable: true }];
  fixture.user.completedModules = [{ moduleId: '1' }];
  expect(render()).not.toContain('Quiz unavailable');
  expect(render()).not.toContain('Preparing quiz');
  expect(render()).not.toContain('Take quiz');
  fixture.po.educationModules[0].contentLoading = true;
  expect(render()).not.toContain('Preparing quiz');
  fixture.user.completedModules = [];
  expect(render()).toContain('Quiz unavailable');
  fixture.actions.findLast(action => action.children === 'Retry learning material').onClick();
  expect(fixture.po.educationModulesRead.refetch).toHaveBeenCalledOnce();
});

it('retains complete quiz access when a library refresh fails', () => {
  fixture.po.educationModules = [{ id: 'module', moduleId: '1', name: 'Retained lesson', question: 'Why?', answers: [{ index: 0, answer: 'Together' }, { index: 1, answer: 'Alone' }] }];
  fixture.po.educationModulesRead.error = 'Refresh failed';
  const html = render();
  expect(html).toContain('Some learning data is unavailable');
  expect(html).toContain('Take quiz');
  expect(html).not.toContain('Quiz unavailable');
});

it('targets exact module links and clears the target on a deliberate filter change', () => {
  fixture.po.educationModules = ['1', '2'].map(moduleId => ({ id: 'hub-' + moduleId, moduleId, name: 'Lesson ' + moduleId }));
  for (const key of ['hub-2', '2']) {
    fixture.router.query.module = key;
    const html = render();
    expect(html).toContain('<h2 tabindex="-1">Lesson 2</h2>');
    expect(html).not.toContain('<h2 tabindex="-1">Lesson 1</h2>');
  }
  fixture.tabs.onChange(1);
  expect(fixture.router.replace).toHaveBeenCalledWith({
    pathname: '/learn', query: { org: 'Test6', chainId: '100', filter: 'to-learn' },
  }, undefined, { shallow: true, scroll: false });
});

it('returns a signed-out reader to the same lesson after account access', () => {
  fixture.po.educationModules = [{ id: 'hub-2', moduleId: '2', name: 'Lesson 2' }];
  fixture.router.asPath = '/learn/?org=Test6&module=hub-2';
  fixture.user.address = null;
  const html = render();
  expect(html).toContain('/account/?org=Test6&amp;returnTo=' + encodeURIComponent(fixture.router.asPath));
});
