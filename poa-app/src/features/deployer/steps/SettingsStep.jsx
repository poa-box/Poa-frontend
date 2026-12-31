import React from 'react';
import { PiGraduationCap, PiGlobe, PiVault, PiEnvelopeSimple, PiIdentificationCard } from 'react-icons/pi';
import { NETWORKS, DEFAULT_DEPLOY_CHAIN_ID } from '@/config/networks';
import { useDeployer } from '@/features/deployer/context/DeployerContext';
import { NavigationButtons } from '@/features/deployer/components/common';
import { PaymasterConfigSection } from '@/features/deployer/components/paymaster/PaymasterConfigSection';
import { BootstrapSection } from '@/features/deployer/components/bootstrap/BootstrapSection';
import { RewardLimits } from '@/features/deployer/steps/RewardLimits';
import ToolToggle from '@/features/deployer/steps/ToolToggle';
import { toolsIssue } from '@/features/deployer/validation/stepStatus';
import s from './DecisionSettings.module.css';
import tools from './Tools.module.css';

export function SettingsStep() {
  const { state, actions } = useDeployer();
  const { features } = state;
  const issue = toolsIssue(state);
  return (
    <div className={s.flow}>
      <header><h1>What will members use?</h1></header>
      <section aria-label="Member tools" className={`${s.panel} ${tools.board}`}>
        <div className={tools.choices}>
          <ToolToggle icon={PiGraduationCap} title="Education Hub" hint="Create and take lessons."
            enabled={features.educationHubEnabled} onChange={on => actions.toggleFeature('educationHubEnabled', on)} />
          <ToolToggle icon={PiEnvelopeSimple} title="Email invites"
            hint={features.zkEmailInvitesEnabled
              ? 'After launch, add emails or domains in Settings, then vote to activate.'
              : 'Join with a verified email.'}
            enabled={features.zkEmailInvitesEnabled} onChange={on => actions.toggleFeature('zkEmailInvitesEnabled', on)} />
          <ToolToggle icon={PiVault} title="Treasury link" hint={features.hideTreasury
            ? 'Hidden from navigation. Members still have access.' : 'Show in navigation.'}
            enabled={!features.hideTreasury} onChange={on => actions.toggleFeature('hideTreasury', !on)} />
        </div>
        <label className={`${tools.pair} ${tools.profile}`}>
          <span className={tools.caption}><PiIdentificationCard aria-hidden />
            <span><strong>Who can edit the organization profile?</strong>
              <small id="profile-access">{state.metadataAdminRoleIndex == null
                ? 'Changing the name, logo, description or role and group names takes a vote.'
                : 'Change the name, logo and description, or rename roles and groups without a vote.'}</small>
            </span>
          </span>
          <select className={s.control} aria-label="Who can edit the organization profile?" aria-describedby="profile-access"
            value={state.metadataAdminRoleIndex ?? ''}
            onChange={e => actions.setMetadataAdminRole(e.target.value === '' ? null : Number(e.target.value))}>
            <option value="">No individual role</option>
            {state.roles.map((role, index) => <option key={role.id} value={index}>{role.name}</option>)}
          </select>
        </label>
      </section>
      <div className={`${s.panel} ${tools.group}`}>
        <RewardLimits />
        <BootstrapSection />
      </div>
      <div className={`${s.panel} ${tools.group}`}>
        <label className={tools.pair}>
          <span className={tools.caption}><PiGlobe aria-hidden />
            <span><strong>Organization network</strong>
              <small id="network-impact">Runs votes, rewards and payments. Switching resets the deposit and role spending cap.</small>
            </span>
          </span>
          <select className={s.control} aria-label="Organization network" aria-describedby="network-impact"
            value={state.selectedChainId || DEFAULT_DEPLOY_CHAIN_ID}
            onChange={e => actions.setSelectedChainId(Number(e.target.value))}>
            {Object.values(NETWORKS).map(network => (
              <option key={network.chainId} value={network.chainId}>
                {network.name} ({network.nativeCurrency.symbol})
              </option>
            ))}
          </select>
        </label>
        <PaymasterConfigSection />
      </div>
      <NavigationButtons onBack={actions.prevStep} onNext={actions.nextStep} nextLabel="Review setup" nextDisabled={!!issue} />
    </div>
  );
}

export default SettingsStep;
