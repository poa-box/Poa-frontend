import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useDisclosure } from '@chakra-ui/react';
import { displayRawUnits } from '@/lib/graphql/protocolData';
import { useAuth } from '@/context/authState';
import { amount, count, NetworkTable, Records } from '@/components/protocol/Records';
import styles from '@/components/protocol/Protocol.module.css';

const DonateModal = dynamic(() => import('@/components/protocol/ProtocolDonateModal'), { ssr: false });

const measures = [
  ['Status', ({ solidarity }) => {
    if (solidarity?.distributionPaused == null) return 'Unavailable';
    return solidarity.distributionPaused ? 'Paused' : 'Active';
  }],
  ['Balance', chain => amount(chain.solidarity?.balance, chain)],
  ['Fees collected', chain => amount(chain.solidarity?.totalFeesCollected, chain)],
  ['Fee rate', ({ solidarity }) => solidarity?.feePercentageBps == null ? 'Unavailable' : `${solidarity.feePercentageBps / 100}%`],
  ['Grace period', ({ grace }) => grace?.initialGraceDays == null ? '—' : `${count(grace.initialGraceDays)} days`],
  ['Maximum during grace period', chain => amount(chain.grace?.maxSpendDuringGrace, chain)],
];

function Donation({ chain }) {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const [opened, setOpened] = useState(false);
  return (
    <>
      <button type="button" className="pa-action" onClick={() => { setOpened(true); onOpen(); }}>
        Donate on {chain.name}
      </button>
      {opened && <DonateModal isOpen={isOpen} onClose={onClose} chain={chain} />}
    </>
  );
}

function RecentActivity({ chain }) {
  const unavailable = chain.historyCoverage?.solidarity?.status === 'unavailable';
  const rows = (chain.solidarityEvents || []).slice(0, 10).map(event => [
    event.eventAt ? new Date(Number(event.eventAt) * 1000).toLocaleDateString() : '—',
    event.eventType === 'FeeCollected' ? 'Fee collected' : event.eventType,
    amount(displayRawUnits(event.amount), chain),
    event.transactionHash && (
      <a href={`${chain.blockExplorer}/tx/${event.transactionHash}`} target="_blank" rel="noopener noreferrer"
        aria-label={`View ${chain.name} fund activity ending in ${event.transactionHash.slice(-6)}`}>View ↗</a>
    ),
  ]);
  const title = `${chain.name} · recent activity`;
  return (
    <details>
      <summary>{title}</summary>
      {unavailable && <p role="status">Recent activity is unavailable.</p>}
      {rows.length > 0 && <Records title={title} columns={['Date', 'Type', 'Amount', 'Record']} rows={rows} />}
      {!unavailable && !rows.length && <p>No recent activity.</p>}
    </details>
  );
}

export default function SolidaritySection({ chains }) {
  const { isAuthenticated, isPasskeyUser } = useAuth();
  const networks = Object.values(chains);
  const days = networks[0]?.grace?.initialGraceDays;
  const commonPeriod = days != null && BigInt(days) > 0n && networks.every(chain => chain.grace?.initialGraceDays === days);

  return (
    <section className={styles.fund}>
      <div>
        <h2>The solidarity fund</h2>
        <p>A small fee from sponsored actions helps new organizations cover costs {commonPeriod ? `during their first ${count(days)} days` : 'during their grace period'}. Each network manages its own balance.</p>
        <Link className={styles.guide} href="/docs/gas-sponsor">How sponsorship works</Link>
        {isAuthenticated && !isPasskeyUser && (
          <div className={styles.donations}>
            {networks.map(chain => <Donation key={chain.chainId} chain={chain} />)}
          </div>
        )}
      </div>
      <div>
        <NetworkTable title="The solidarity fund" chains={chains} measures={measures} />
        {networks.map(chain => <RecentActivity key={chain.chainId} chain={chain} />)}
      </div>
    </section>
  );
}
