import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const f = vi.hoisted(() => ({ props: null, onboarding: vi.fn(), start: vi.fn(), connect: vi.fn() }));
vi.mock('@/context/WalletContext', () => ({ useConnectModal: () => ({ openConnectModal: f.connect }) }));
vi.mock('@/hooks/useSolidarityOnboarding', () => ({ useSolidarityOnboarding: f.onboarding }));
vi.mock('@/components/passkey/PasskeyOnboardingDialog', () => ({ default: props => { f.props = props; return null; } }));
import SolidarityOnboardingModal from '@/components/passkey/SolidarityOnboardingModal';
beforeEach(() => { f.props = null; f.onboarding.mockReturnValue({ startOnboarding: f.start }); });
describe('account-only onboarding copy', () => {
 it('distinguishes account creation from joining a vouch-gated organization', () => {
  const onSuccess = vi.fn(); renderToStaticMarkup(<SolidarityOnboardingModal variant="join" needsVouch onSuccess={onSuccess} />);
  expect(f.props).toMatchObject({ variant: 'join', accountOnly: true, successTitle: 'Your account is ready', successActionLabel: 'Continue joining', onSuccess });
  expect(f.props.successMessage).toContain('before you join'); expect(f.props.successMessage).not.toContain("you've joined");
 });
 it('guides a native open-role account back to separate membership selection', () => {
  renderToStaticMarkup(<SolidarityOnboardingModal variant="join" />); expect(f.props.successMessage).toContain('Choose a role below');
 });
 it('lets founders create an account without an existing organization and retains the wallet choice', () => {
  renderToStaticMarkup(<SolidarityOnboardingModal variant="founder" isOpen />);
  expect(f.onboarding).toHaveBeenLastCalledWith(true);
  expect(f.props).toMatchObject({ variant: 'join', accountOnly: true, successTitle: 'Your account is ready', successActionLabel: 'Continue setup', onConnectWallet: f.connect });
  expect(f.props.successMessage).toContain('setting up your organization');
  expect(f.props.successMessage).toContain('before launch');
 });
 it('keeps signup coverage checks idle while the dialog is closed', () => {
  renderToStaticMarkup(<SolidarityOnboardingModal variant="join" isOpen={false} />);
  expect(f.onboarding).toHaveBeenLastCalledWith(false);
  expect(f.props.onConnectWallet).toBeUndefined();
 });
 it('preserves the homepage account-only presentation and action', () => {
  renderToStaticMarkup(<SolidarityOnboardingModal />); expect(f.props.successTitle).toBeUndefined(); expect(f.props.successActionLabel).toBe('Start Exploring');
  expect(f.props.startOnboarding).toBe(f.start);
 });
});
