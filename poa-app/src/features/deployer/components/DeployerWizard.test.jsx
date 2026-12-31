import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChakraProvider } from '@chakra-ui/react';
import { expect, it, vi } from 'vitest';
import DeployerWizard from '@/features/deployer/components/DeployerWizard';
import { NavigationButtons } from '@/features/deployer/components/common/NavigationButtons';

import { getRichTemplateById } from '@/features/deployer/templates';

const fixture = vi.hoisted(() => ({
  state: { currentStep: 2, ui: {} },
  actions: { applyTemplate: vi.fn(), selectTemplate: vi.fn(), resetTemplateJourney: vi.fn(), nextStep: vi.fn() },
}));
vi.mock('@/features/deployer/steps/TemplatePicker', () => ({
  default: props => { fixture.picker = props; return null; },
}));
vi.mock('@/features/deployer/context/DeployerContext', () => ({
  STEPS: { TEMPLATE: 0, IDENTITY: 1, TEAM: 2, GOVERNANCE: 3, SETTINGS: 4, LAUNCH: 5 },
  useDeployer: () => ({
    STEPS: { TEMPLATE: 0, IDENTITY: 1, ORGANIZATION: 1, REVIEW: 5 },
    state: fixture.state,
    actions: fixture.actions,
    selectors: { getStepValidationStatus: index => ({ isValid: index !== 1 }) },
  }),
}));
vi.mock('@/features/deployer/steps/TemplateStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/steps/IdentityStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/steps/TeamStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/steps/GovernanceStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/steps/SettingsStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/steps/ReviewStep', () => ({ default: () => null }));
vi.mock('@/features/deployer/components/layout', () => ({ ModeToggle: () => null }));
vi.mock('@/features/deployer/components/LegacyDraftNotice', () => ({ default: () => null }));
vi.mock('@/features/deployer/utils/deploymentMapper', () => ({}));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: () => null }));
vi.mock('@/util/queries', () => ({ FETCH_INFRASTRUCTURE_ADDRESSES: {} }));
vi.mock('@/util/apolloClient', () => ({ getClient: () => ({}) }));
vi.mock('@apollo/client', () => ({ useQuery: () => ({}) }));

it('renders one native button per step with visited status and only visited destinations enabled', () => {
  fixture.state = { currentStep: 2, ui: {} };
  const html = renderToStaticMarkup(<DeployerWizard deployerAddress="connected" />);
  const buttons = html.split('<nav')[1].split('</nav>')[0].match(/<button\b[^>]*>/g);
  expect(buttons).toHaveLength(6);
  buttons.forEach((button, index) => {
    expect(button).toContain('type="button"');
    expect(button.includes('disabled')).toBe(index >= 2);
    expect(button.includes('aria-current="step"')).toBe(index === 2);
  });
  expect(buttons[0]).toContain('aria-label="Template, complete"');
  expect(buttons[1]).toContain('aria-label="Details, needs attention"');
  expect(buttons[2]).toContain('aria-label="Roles"');
});

it('allows Back from Identity even when Continue is disabled', () => {
  fixture.state = { currentStep: 1, ui: {} };
  const html = renderToStaticMarkup(<ChakraProvider><NavigationButtons isNextDisabled /></ChakraProvider>);
  const [back, next] = html.match(/<button\b[^>]*>/g);
  expect(back).not.toContain('disabled');
  expect(next).toContain('disabled');
});

it('starts discovery for a new selection and resumes an applied template without replacing edits', () => {
  const template = getRichTemplateById('student-org');
  fixture.state = { currentStep: 0, ui: {} };
  renderToStaticMarkup(<DeployerWizard />);
  expect(fixture.picker.onRestartQuestions).toBeUndefined();
  fixture.picker.onQuestions(template);
  expect(fixture.actions.selectTemplate).toHaveBeenCalledWith(template.id);
  expect(fixture.actions.resetTemplateJourney).toHaveBeenCalledOnce();
  expect(fixture.actions.nextStep).not.toHaveBeenCalled();

  fixture.state.ui = { selectedTemplate: template.id, templateApplied: true };
  renderToStaticMarkup(<DeployerWizard />);
  expect(fixture.picker.selectedId).toBe(template.id);
  fixture.picker.onUse(template);
  expect(fixture.actions.nextStep).toHaveBeenCalledOnce();
  expect(fixture.actions.selectTemplate).toHaveBeenCalledOnce();
  expect(fixture.actions.resetTemplateJourney).toHaveBeenCalledOnce();
  fixture.picker.onRestartQuestions();
  expect(fixture.actions.resetTemplateJourney).toHaveBeenCalledTimes(2);
  expect(fixture.actions.selectTemplate).toHaveBeenCalledOnce();
  expect(fixture.actions.nextStep).toHaveBeenCalledOnce();
});

it.each(['simple', 'advanced'])('shows the same six steps in %s mode before the first edit', mode => {
  fixture.state = { currentStep: 1, ui: { selectedTemplate: 'student-org', mode } };
  const html = renderToStaticMarkup(<DeployerWizard />);
  expect(html.split('<nav')[0]).toContain('type="submit" form="setup-details" hidden');
  const progress = html.split('<nav')[1].split('</nav>')[0];
  expect([...progress.matchAll(/aria-label="([^",]+)/g)].map(match => match[1])).toEqual([
    'Setup progress', 'Template', 'Details', 'Roles', 'Voting', 'Tools', 'Review',
  ]);
});
