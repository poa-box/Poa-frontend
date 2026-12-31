import React from 'react';
import { amount, count, NetworkTable } from '@/components/protocol/Records';

const measures = [
  ['Actions sponsored', chain => count(chain.gasUsage?.totalUserOps)],
  ['Fees covered', chain => amount(chain.gasUsage?.totalGasSponsored, chain)],
  ['Pool balance', chain => amount(chain.gasUsage?.currentBalance, chain)],
  ['Deposited', chain => amount(chain.gasUsage?.totalDeposited, chain)],
  ['Spent from deposits', chain => amount(chain.gasUsage?.totalSpent, chain)],
  ['Groups with pools', chain => count(chain.gasUsage?.orgCount)],
];

export default function GasUsageSection({ chains }) {
  return (
    <details>
      <summary>Fees covered for members</summary>
      <p>Groups can deposit funds to pay the fees for members’ actions. Reported balances can lag behind the funds available.</p>
      <NetworkTable title="Fees covered for members" chains={chains} measures={measures} />
    </details>
  );
}
