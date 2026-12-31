import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import DeployerWizard from '@/features/deployer/components/DeployerWizard';

vi.mock('@/features/deployer/context/DeployerContext', () => ({
  STEPS: { TEMPLATE: 0, IDENTITY: 1, TEAM: 2, GOVERNANCE: 3, SETTINGS: 4, LAUNCH: 5 },
  useDeployer: () => ({
    state: { currentStep: 2, ui: {} },
    actions: {},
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
vi.mock('@/features/deployer/templates', () => ({}));
vi.mock('@/components/passkey/SignInModal', () => ({ default: () => null }));
vi.mock('@/components/passkey/SolidarityOnboardingModal', () => ({ default: ({ variant }) => <span>{variant}</span> }));
vi.mock('@/util/queries', () => ({ FETCH_INFRASTRUCTURE_ADDRESSES: {} }));
vi.mock('@/util/apolloClient', () => ({ getClient: () => ({}) }));
vi.mock('@apollo/client', () => ({ useQuery: () => ({}) }));

it('renders one native button per step with visited status and only visited destinations enabled', () => {
  const html = renderToStaticMarkup(<DeployerWizard deployerAddress="connected" />);
  expect(html).toContain('founder');
  const buttons = html.match(/<button\b[^>]*>/g);
  expect(buttons).toHaveLength(6);
  buttons.forEach((button, index) => {
    expect(button).toContain('type="button"');
    expect(button.includes('disabled')).toBe(index >= 2);
    expect(button.includes('aria-current="step"')).toBe(index === 2);
  });
  expect(buttons[0]).toContain('aria-label="Template, complete"');
  expect(buttons[1]).toContain('aria-label="Identity, needs attention"');
  expect(buttons[2]).toContain('aria-label="Team"');
});
