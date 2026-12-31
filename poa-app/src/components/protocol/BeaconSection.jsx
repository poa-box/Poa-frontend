import React from 'react';
import { Records } from '@/components/protocol/Records';

const timestamp = event => Number(event.upgradedAt || event.blockTimestamp || 0);

export default function BeaconSection({ chains }) {
  const networks = Object.values(chains);
  const unavailable = networks.some(chain => chain.historyCoverage?.beacon?.status === 'unavailable');
  const rows = networks.flatMap(chain => (chain.beaconUpgrades || []).map(event => ({ chain, event })))
    .sort((a, b) => timestamp(b.event) - timestamp(a.event))
    .slice(0, 30)
    .map(({ chain, event }) => {
      const address = event.newImplementation || event.implementation;
      const hash = event.transactionHash;
      return [
        timestamp(event) ? new Date(timestamp(event) * 1000).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '—',
        chain.name, event.version || '—',
        address && <a href={`${chain.blockExplorer}/address/${address}`} target="_blank" rel="noopener noreferrer">
          {address.slice(0, 6)}…{address.slice(-4)} ↗
        </a>,
        hash && <a href={`${chain.blockExplorer}/tx/${hash}`} target="_blank" rel="noopener noreferrer"
          aria-label={`View ${chain.name} upgrade ending in ${hash.slice(-6)}`}>View ↗</a>,
      ];
    });

  return (
    <details>
      <summary>Upgrade history</summary>
      <p>Each network reports up to 50 recent upgrades. The table shows the latest 30 across available networks.</p>
      {unavailable && rows.length > 0 && <p role="status">Some upgrade history is unavailable.</p>}
      {rows.length ? (
        <Records title="Upgrade history" columns={['Date', 'Network', 'Version', 'Implementation', 'Record']} rows={rows} />
      ) : <p>{unavailable ? 'Upgrade history is unavailable' : 'No upgrade history indexed yet'}</p>}
    </details>
  );
}
