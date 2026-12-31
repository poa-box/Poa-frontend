import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { createParityHost } from '@/test/parityHost';
import { TaskPermission } from '@/util/permissions';
import { initialState, STEPS } from '@/features/deployer/context/deployerReducer';
import { getRichTemplateById, applyVariationSettings, RICH_TEMPLATE_LIST } from '@/features/deployer/templates';
import TemplateStep, { TemplateDetailPanel } from '@/features/deployer/steps/TemplateStep';
import { RecommendationView } from '@/features/deployer/components/governance/RecommendationView';

const fixture = vi.hoisted(() => ({ actions: {
  setMatchedVariation: vi.fn(), applyTemplate: vi.fn(), applyVariation: vi.fn(),
} }));
vi.mock('@/features/deployer/context/DeployerContext', () => ({
  useDeployer: () => ({ ...fixture, STEPS }),
}));
vi.mock('@chakra-ui/react', async () => (await import('@/test/mockChakra')).mockChakra());
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const template = getRichTemplateById('student-org');

it.each([[undefined, 'MiXeD', 'Shares'], [false, 'MiXeD', 'Shares'], [true, 'MiXeD', 'MiXeD'],
  [true, '  ', 'Shares'], [true, undefined, 'Shares']])('shows the configured label for %s and %s', (flag, symbol, expected) => {
  fixture.state = initialState;
  const html = renderToStaticMarkup(<RecommendationView template={template} variationKey="social-club"
    organization={{ useTokenSymbol: flag, tokenSymbol: symbol }} />);
  expect(html).toContain('Based on ' + expected);
  expect(html).toContain('1 person with the Executive role must vouch');
  expect(html).not.toMatch(/elections|quorum|granted through governance/i);
  expect(html).toContain('No minimum');
});

it('keeps edits while changing voting weights and support, with an explicit return to answers', async () => {
  const host = createParityHost();
  const onFinish = vi.fn();
  const draft = {
    ...initialState, ...template.defaults,
    ui: { selectedTemplate: template.id, templateApplied: true },
    roles: [{ name: 'Hosts' }, { name: 'Producers' }],
    permissions: { taskCreatorRoles: [1] },
    taskManagerPerms: { 0: TaskPermission.REVIEW, 1: TaskPermission.CLAIM },
    features: { educationHubEnabled: false },
    voting: { ...template.defaults.voting, hybridVoterQuorum: 3, ddVoterQuorum: 2 },
    templateJourney: { currentQuestionIndex: 2, matchedVariation: 'social-club',
      discoveryAnswers: { org_purpose: 'advocacy', member_turnover: 'low', org_size: 'small' } },
  };
  fixture.state = draft;
  const click = label => host.click(host.nodes().find(node => node.tagName === 'BUTTON' && node.textContent.includes(label)));
  try {
    await host.render(<TemplateStep onFinish={onFinish} />);
    await click('See suggested rules');
    expect(host.container.textContent).toContain('Support needed to pass40%');
    expect(host.container.textContent).toContain('Minimum voters for proposals3Minimum voters for polls2');
    expect(host.container.textContent).toContain('Create tasksProducersReview tasksHostsClaim tasksProducers');
    expect(host.container.textContent).toContain('Education hubOff');
    await click('Edit answers');
    expect(fixture.actions.applyVariation).not.toHaveBeenCalled();
    await click('See suggested rules');
    await click('Use these rules');
    expect(fixture.actions.applyTemplate).not.toHaveBeenCalled();
    expect(fixture.actions.applyVariation).toHaveBeenCalledWith(template.variations['student-government'], template);
    expect(onFinish).toHaveBeenCalledOnce();
    const applied = applyVariationSettings(template, 'student-government', draft);
    for (const field of ['roles', 'permissions', 'taskManagerPerms', 'features']) expect(applied[field]).toEqual(draft[field]);
  } finally { await host.unmount(); }
});

it.each(RICH_TEMPLATE_LIST)('shows actual starting rules in the $name picker details', preset => {
  fixture.state = { ...initialState, organization: { useTokenSymbol: true, tokenSymbol: 'MiXeD' } };
  const html = renderToStaticMarkup(<TemplateDetailPanel template={preset} />);
  const { roles, voting } = preset.defaults;
  expect(html).toContain('Based on MiXeD');
  expect(html).toContain('Support needed to pass</dt><dd>' + voting.hybridQuorum + '%');
  expect(html).toContain(voting.ddQuorum + '% of votes cast');
  for (const role of roles) {
    expect(html).toContain(role.name);
    if (role.vouching.enabled) expect(html).toContain('1 person with the ' + roles[role.vouching.voucherRoleIndex].name + ' role must vouch');
  }
  if (preset.id === 'custom') {
    expect(html).toContain('Quick Join');
    expect(html).toContain('Members vote to grant this role');
  }
});
