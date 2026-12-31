import React from 'react';
import Link from 'next/link';
import { count, NetworkTable } from '@/components/protocol/Records';

const measures = [
  ['Organizations created', chain => count(chain.orgStats?.totalOrgs)],
  ['Accounts', chain => count(chain.accountStats?.totalAccounts)],
  ['Contracts', chain => count(chain.orgStats?.totalContracts)],
  ['Beacon types', chain => count(chain.infrastructure?.beaconCount)],
  ['Currency', chain => chain.nativeCurrency],
  ['Network ID', chain => chain.chainId],
];

export default function StatsSection({ chains, aggregated }) {
  return (
    <details>
      <summary>Activity by network</summary>
      <p>Each network reports its own records. Beacon types can overlap across networks, so Poa shows the highest count ({count(aggregated.totalBeacons)}) instead of adding them together.</p>
      <NetworkTable title="Activity by network" chains={chains} measures={measures} />
      <p><Link href="/docs/what-is-poa">Introduction to Poa</Link></p>
    </details>
  );
}
