import React from 'react';
import { requireRawUint } from '@poa-box/core/amounts';
import styles from '@/components/protocol/Protocol.module.css';

export function count(value) {
  try {
    return BigInt(requireRawUint(value)).toLocaleString('en-US');
  } catch {
    return '—';
  }
}
export const amount = (value, chain) => `${value ?? '—'} ${chain.nativeCurrency}`;

export function Records({ title, columns, rows }) {
  return (
    <table className={styles.records} aria-label={title}>
      <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
      <tbody>
        {rows.map(([label, ...values], index) => (
          <tr key={index}>
            <th scope="row">{label}</th>
            {values.map((value, i) => (
              <td key={columns[i + 1]}>
                <span aria-hidden="true">{columns[i + 1]}</span>
                <div>{value ?? '—'}</div>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function NetworkTable({ title, chains, measures, heading = 'Measure' }) {
  const networks = Object.values(chains);
  return (
    <Records title={title} columns={[heading, ...networks.map(chain => chain.name)]}
      rows={measures.map(([label, read]) => [label, ...networks.map(read)])} />
  );
}
