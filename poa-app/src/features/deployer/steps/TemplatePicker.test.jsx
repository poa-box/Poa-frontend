import React, { act } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import TemplatePicker from '@/features/deployer/steps/TemplatePicker';
import TemplateStep from '@/features/deployer/steps/TemplateStep';
import { getRichTemplateById } from '@/features/deployer/templates';
import { DiscoveryQuestions } from '@/features/deployer/components/governance/DiscoveryQuestions';
import { TaskPermission } from '@/util/permissions';

const fixture = vi.hoisted(() => ({
  buttons: [],
  actions: {
    applyTemplate: vi.fn(),
    applyVariation: vi.fn(),
    setMatchedVariation: vi.fn(),
    setSelfAssessmentAnswer: vi.fn(),
    setCurrentQuestionIndex: vi.fn(),
  },
}));
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: '/create' }) }));
vi.mock('next/image', () => ({ default: () => null }));
vi.mock('next/link', () => ({ default: ({ children, href }) => <a href={href}>{children}</a> }));
vi.mock('@/components/marketing/primitives', () => ({
  MarketingRoot: props => { fixture.navigate = props.onClickCapture; return props.children; },
}));
vi.mock('@/features/deployer/context/DeployerContext', () => ({
  useDeployer: () => ({
    actions: fixture.actions,
    state: fixture.draft || {
      ui: { selectedTemplate: 'custom' },
      templateJourney: {
        currentQuestionIndex: 2,
        selfAssessmentAnswers: { why_custom: 'unique', experience_level: 'expert' },
        discoveryAnswers: {},
      },
    },
  }),
}));
vi.mock('@chakra-ui/react', async () => {
  const chakra = (await import('@/test/mockChakra')).mockChakra(fixture.buttons);
  chakra.useColorModeValue = light => light;
  chakra.Modal = function MockModal({ isOpen, children }) { return isOpen ? children : null; };
  chakra.RadioGroup = function MockRadioGroup({ onChange, children }) {
    fixture.answer = onChange;
    return children;
  };
  return chakra;
});

afterEach(() => {
  fixture.draft = null;
  fixture.buttons.length = 0;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it('lists student organizations first and worker cooperatives third', () => {
  const html = renderToStaticMarkup(<TemplatePicker isAuthHydrated />);
  const choices = [...html.matchAll(/aria-pressed="\w+"><span[^>]*>(\d+)<\/span>([^<]+)/g)];
  expect(choices.slice(0, 3).map(([, number, label]) => [number, label])).toEqual([
    ['01', 'Student organization'], ['02', 'Open-source project'], ['03', 'Worker cooperative'],
  ]);
});

it.each([
  [undefined, 'Student organization', 'Pass the mic to new hosts'],
  ['worker-coop', 'Worker cooperative', 'Run the bakery together'],
  ['open-source', 'Open-source project', 'Plan the next release'],
  ['creative-collective', 'Creative collective', 'Share a print studio'],
  ['community-dao', 'Community organization', 'Grow a neighborhood garden'],
  ['student-org', 'Student organization', 'Pass the mic to new hosts'],
  ['custom', 'Custom', 'Open a repair café'],
])('shows the active example when entering or returning to %s', (selectedId, label, title) => {
  const html = renderToStaticMarkup(<TemplatePicker selectedId={selectedId} isAuthHydrated />);
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(5);
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toMatch(new RegExp('aria-pressed="true"><span[^>]*>\\d+</span>' + label));
  expect(html).toContain(title);
  expect(html).toContain('Use this template');
  expect(html).toContain('Network fees may apply');
  expect(html).toContain('/docs/deployment-wizard');
});

it('requires confirmation before replacing an applied template', async () => {
  const host = createParityHost();
  const onUse = vi.fn();
  try {
    await host.render(<TemplatePicker selectedId="worker-coop" onRestartQuestions={vi.fn()} onUse={onUse} />);
    const click = label => host.click(host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.includes(label)));
    await click('Creative collective');
    await click('Use this template');
    expect(onUse).not.toHaveBeenCalled();
    act(() => fixture.buttons.find(b => b.children === 'Keep current setup').onClick());
    expect(host.container.textContent).toContain('Resume setup');
    await click('Creative collective');
    await click('Use this template');
    expect(onUse).not.toHaveBeenCalled();
    act(() => fixture.buttons.findLast(b => b.children === 'Switch templates').onClick());
    expect(onUse).toHaveBeenCalledWith(getRichTemplateById('creative-collective'));
  } finally { await host.unmount(); }
});

it('guards same-tab exits from a draft and leaves new tabs and fresh visits alone', () => {
  const onExit = vi.fn();
  const preventDefault = vi.fn();
  const click = (href, modifiers = {}, target = '') => fixture.navigate({
    button: 0, preventDefault, ...modifiers,
    target: { closest: () => ({ target, hasAttribute: () => false, getAttribute: () => href }) },
  });
  renderToStaticMarkup(<TemplatePicker onExit={onExit} />);
  click('/docs/create/');
  const html = renderToStaticMarkup(<TemplatePicker selectedId="worker-coop" onRestartQuestions={vi.fn()} onExit={onExit} />);
  expect(html).toContain('Resume setup');
  expect(html).toContain('Answer questions again');
  click('/docs/create/', { metaKey: true });
  click('/about/', { ctrlKey: true });
  click('/create/');
  click('https://example.org', {}, '_blank');
  expect(preventDefault).not.toHaveBeenCalled();
  expect(onExit).not.toHaveBeenCalled();
  for (const href of ['/docs/create/', '/explore/', '/#how-it-works', '/']) {
    click(href);
    expect(onExit).toHaveBeenLastCalledWith(href);
  }
  expect(preventDefault).toHaveBeenCalledTimes(4);
});

it('previews edited roles and grants when repeating questions, then applies only the variation', () => {
  const template = getRichTemplateById('creative-collective');
  fixture.draft = {
    ...template.defaults,
    ui: { selectedTemplate: template.id, templateApplied: true },
    roles: [{ name: 'Printmakers' }, { name: 'Organizers' }],
    permissions: { taskCreatorRoles: [1] },
    taskManagerPerms: { 0: TaskPermission.REVIEW, 1: TaskPermission.CLAIM },
    templateJourney: {
      currentQuestionIndex: 2, matchedVariation: 'consensus-focused',
      discoveryAnswers: { creative_process: 'consensus', conflict_style: 'discussion', collective_size: 'small' },
    },
  };
  const host = createParityHost();
  const onFinish = vi.fn();
  try {
    host.render(<TemplateStep onFinish={onFinish} />);
    const click = label => host.click(host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.includes(label)));
    expect(host.container.textContent).toContain('Keep current rules');
    click('See suggested rules');
    expect(host.container.textContent).toContain('Create tasksOrganizersReview tasksPrintmakersClaim tasksOrganizers');
    expect(host.container.textContent).toContain('Support needed to pass80%');
    click('Use these rules');
    expect(fixture.actions.applyVariation).toHaveBeenCalledWith(template.variations['consensus-focused'], template);
    expect(fixture.actions.applyTemplate).not.toHaveBeenCalled();
    expect(onFinish).toHaveBeenCalledOnce();
  } finally {
    host.unmount();
  }
});

it('returns from questions without applying a template and applies the selected defaults on skip', () => {
  const onBack = vi.fn();
  const onFinish = vi.fn();
  renderToStaticMarkup(<TemplateStep onBack={onBack} onFinish={onFinish} />);
  fixture.buttons.find(b => b.children === 'Back to templates').onClick();
  expect(onBack).toHaveBeenCalledOnce();
  expect(fixture.actions.applyTemplate).not.toHaveBeenCalled();
  fixture.buttons.find(b => b.children === 'Use template defaults').onClick();
  expect(fixture.actions.applyTemplate).toHaveBeenCalledWith('custom');
  expect(onFinish).toHaveBeenCalledOnce();
});

it('keeps feedback visible until Next and lets Previous cross the planning questions', () => {
  const template = getRichTemplateById('custom');
  const last = template.selfAssessment.at(-1);
  const answer = last.options[0];
  const journey = {
    currentQuestionIndex: 2, discoveryAnswers: {}, selfAssessmentAnswers: {},
  };
  fixture.draft = { ui: {}, templateJourney: journey };
  const host = createParityHost();
  try {
    const render = () => host.render(<DiscoveryQuestions template={template} />);
    render();
    fixture.answer(answer.value);
    expect(fixture.actions.setSelfAssessmentAnswer).toHaveBeenCalledWith(last.id, answer.value);
    expect(fixture.actions.setCurrentQuestionIndex).not.toHaveBeenCalled();
    journey.selfAssessmentAnswers[last.id] = answer.value;
    render();
    expect(host.container.textContent).toContain('Planning 3 of 6');
    expect(host.container.textContent).toContain(answer.feedback);
    host.click(host.button('Next'));
    expect(fixture.actions.setCurrentQuestionIndex).toHaveBeenLastCalledWith(3);
    journey.currentQuestionIndex = 3;
    render();
    expect(host.container.textContent).toContain(template.discoveryQuestions[0].question);
    host.click(host.button('Previous'));
    expect(fixture.actions.setCurrentQuestionIndex).toHaveBeenLastCalledWith(2);
  } finally {
    host.unmount();
  }
});
