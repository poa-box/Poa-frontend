import React from 'react';
import Link from 'next/link';
import { count } from '@/components/protocol/Records';
import styles from '@/components/protocol/Protocol.module.css';

const figures = [
  ['chainsActive', 'Networks reporting'],
  ['totalOrgs', 'Organizations created'],
  ['totalAccounts', 'Accounts'],
  ['totalUserOps', 'Actions sponsored'],
];

export default function HeroSection({ aggregated, isLoading }) {
  return (
    <>
      <div className={styles.intro}>
        <div>
          <h1>Poa in public.</h1>
          <p>Explore the networks that keep Poa running, the fees that groups cover for members and the fund that helps new groups get started.</p>
          <Link className={styles.guide} href="/docs/TheGraph">How Poa collects these figures</Link>
        </div>
        <div className={styles.art} aria-hidden="true">
          <svg viewBox="0 0 540 300">
            <image href="/images/poa_logo.webp" x="20" y="95" width="155" height="116" transform="rotate(-5 98 153)" />
            <path d="M175 156 Q241 143 244 158 T229 166 Q205 136 234 135 Q250 134 249 151 Q246 168 291 153 H326" fill="none" stroke="currentColor" strokeWidth="3.2" />
            <image href="/images/poa-hardhat.webp" x="305" y="61" width="185" height="185" transform="rotate(5 397 153)" />
          </svg>
        </div>
      </div>
      <div className={styles.snapshot}>
        <strong>Protocol activity</strong>
        {!isLoading && aggregated.chainsActive > 0 && (
          <span>Viewed · {new Date().toLocaleDateString('en-US', { dateStyle: 'long' })}</span>
        )}
      </div>
      <dl className={styles.counts} aria-busy={isLoading}>
        {figures.map(([key, label]) => (
          <div key={key}><dt>{label}</dt><dd>{isLoading ? '…' : count(aggregated[key])}</dd></div>
        ))}
      </dl>
      <p className={styles.note}>Network totals include organizations created over time. The <Link href="/explore">organization directory</Link> shows groups currently supported by Poa.</p>
    </>
  );
}
