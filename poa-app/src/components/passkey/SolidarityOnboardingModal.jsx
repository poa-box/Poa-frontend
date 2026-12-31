import { useConnectModal } from '@/context/WalletContext';
import { useSolidarityOnboarding } from '@/hooks/useSolidarityOnboarding';
import PasskeyOnboardingDialog from './PasskeyOnboardingDialog';

/** Account-only creation; organization membership is completed separately. */
export default function SolidarityOnboardingModal({ isOpen, onClose, onSuccess, variant, needsVouch = false }) {
  const onboarding = useSolidarityOnboarding(isOpen);
  const { openConnectModal } = useConnectModal();
  const founder = variant === 'founder';

  return (
    <PasskeyOnboardingDialog
      isOpen={isOpen}
      onClose={onClose}
      onSuccess={onSuccess}
      variant={founder ? 'join' : variant}
      accountOnly
      onConnectWallet={founder ? openConnectModal : undefined}
      onboarding={onboarding}
      startOnboarding={onboarding.startOnboarding}
      successTitle={founder || variant === 'join' ? 'Your account is ready' : undefined}
      successMessage={variant === 'join'
        ? needsVouch
          ? 'Your account is ready. Copy your vouch link below and ask a member to vouch before you join.'
          : 'Your account is ready. Choose a role below to finish joining the community.'
        : founder
          ? 'Continue setting up your organization and review the rules before launch.'
          : 'Your passkey account has been created. Browse and join organizations to get started!'}
      successActionLabel={variant === 'join' ? 'Continue joining' : founder ? 'Continue setup' : 'Start Exploring'}
    />
  );
}
