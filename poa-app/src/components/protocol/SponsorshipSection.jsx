import React from 'react';
import { amount, count, NetworkTable } from '@/components/protocol/Records';

function status(config) {
  if (config?.enabled == null) return 'Configuration unavailable';
  return config.enabled ? 'Enabled' : 'Disabled';
}

const measures = [
  ['New accounts', chain => status(chain.onboarding)],
  ['Limit per account creation', chain => amount(chain.onboarding?.maxGasPerCreation, chain)],
  ['Accounts per day', chain => count(chain.onboarding?.dailyCreationLimit)],
  ['New organizations', chain => status(chain.orgDeploy)],
  ['Limit per launch', chain => amount(chain.orgDeploy?.maxGasPerDeploy, chain)],
  ['Launches per day', chain => count(chain.orgDeploy?.dailyDeployLimit)],
  ['Lifetime launches per account', chain => count(chain.orgDeploy?.maxDeploysPerAccount)],
];

export default function SponsorshipSection({ chains }) {
  return (
    <details>
      <summary>Account and launch limits</summary>
      <p>These settings determine whether the network covers costs when someone creates an account or starts a group.</p>
      <NetworkTable title="Account and launch limits" chains={chains} measures={measures} />
    </details>
  );
}
