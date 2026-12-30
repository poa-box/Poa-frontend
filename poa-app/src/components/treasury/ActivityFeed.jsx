import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { FiChevronDown, FiExternalLink } from 'react-icons/fi';
import { useIdentities } from '@/context/IdentityContext';
import { usePOContext } from '@/context/POContext';
import { getNetworkByChainId } from '@/config/networks';
import { formatTokenAmount } from '@/util/formatToken';
import { getBountyTokenOptions } from '@/util/tokens';
import UserIdentity from '@/components/common/UserIdentity';
import { ACCENT } from '@/components/treasury/treasuryStyles';
import styles from '@/components/treasury/Activity.module.css';

const FILTERS = { all: 'All', in: 'Deposits', out: 'Payouts', gas: 'Fees' };
const TYPES = {
  in: { label: 'Deposit', color: ACCENT.in, sign: '+' },
  out: { label: 'Payout', color: ACCENT.out, sign: '−' },
  'gas-in': { label: 'Fees added', color: ACCENT.gas, sign: '+' },
  'gas-out': { label: 'Fee covered', color: ACCENT.gas, sign: '−' },
  'gas-group': { label: 'Fees covered', color: ACCENT.gas, sign: '−' },
};
const PAGE_SIZE = 12;
const EMPTY = [];
const date = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: 'numeric', timeZone: 'UTC' });

function amount(raw, currency, digits) {
  if (!currency || !/^\d+$/.test(raw)) return null;
  const formatted = formatTokenAmount(raw, currency.decimals, digits);
  const tiny = BigInt(raw) > 0n && Number(formatted) === 0;
  return `${tiny ? '<' + (10 ** -digits).toFixed(digits) : formatted} ${currency.symbol}`;
}

// In the combined list, consecutive fees on the same UTC day take one line.
// The Fees filter always lists individual events, including each proof.
function groupFees(rows, native) {
  const grouped = [];
  for (let start = 0; start < rows.length;) {
    const first = rows[start++];
    if (first.kind !== 'gas-out') {
      grouped.push(first);
      continue;
    }
    const children = [first];
    const day = Math.floor(first.timestamp / 86400);
    while (rows[start]?.kind === 'gas-out' && Math.floor(rows[start].timestamp / 86400) === day) {
      children.push(rows[start++]);
    }
    if (children.length === 1) {
      grouped.push(first);
      continue;
    }
    const total = children.every(row => row.amount)
      ? children.reduce((sum, row) => sum + BigInt(row.raw), 0n).toString() : null;
    grouped.push({
      id: `group-${first.id}`, kind: 'gas-group', timestamp: first.timestamp, children,
      detail: `${children.length} actions`, amount: amount(total, native, 6),
    });
  }
  return grouped;
}

function ActivityRows({ rows, explorer }) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [expanded, setExpanded] = useState(() => new Set());
  const visible = rows.slice(0, limit);
  const identities = useIdentities([...new Set(visible.map(r => r.address).filter(Boolean))]);
  const toggle = id => setExpanded(previous => {
    const next = new Set(previous);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  const renderRow = (row, child = false) => {
    const type = TYPES[row.kind];
    const open = expanded.has(row.id);
    const moment = row.timestamp * 1000;
    const hasDate = Number.isFinite(moment) && moment > 0 && moment <= 8.64e15;
    const day = hasDate ? date.format(moment) : 'Date unavailable';
    const proof = row.kind === 'out' ? 'View a member claim' : 'View transaction proof';
    const content = (
      <>
        <span className={styles.when}>{child && hasDate ? time.format(moment) : day}</span>
        <span className={styles.kind}><i style={{ backgroundColor: type.color }} />{type.label}</span>
        <span className={styles.detail}>
          {row.address ? (
            <><span className={styles.from}>From </span><UserIdentity address={row.address} usernameHint={row.username} batchIdentity={identities.get(row.address.toLowerCase())}
              size="2xs" nameFontSize="sm" nameColor="var(--commons-ink)" isTruncated /></>
          ) : row.detail}
        </span>
        <span className={styles.amount}>{row.amount ? type.sign + row.amount : 'Unavailable'}</span>
        {row.children ? (
          <FiChevronDown className={styles.toggle} aria-hidden />
        ) : explorer && row.hash ? (
          <a className={styles.proof} href={`${explorer}/tx/${row.hash}`} target="_blank" rel="noopener noreferrer"
            aria-label={`${proof} for ${type.label.toLowerCase()} on ${day}`} title={proof}>
            <FiExternalLink aria-hidden />
          </a>
        ) : null}
      </>
    );

    return (
      <li key={row.id}>
        {row.children ? (
          <>
            <button type="button" className={styles.row} aria-expanded={open} onClick={() => toggle(row.id)}>
              {content}
            </button>
            {open && <ol className={styles.children}>{row.children.map(item => renderRow(item, true))}</ol>}
          </>
        ) : <div className={styles.row}>{content}</div>}
      </li>
    );
  };

  return (
    <>
      <div className={`${styles.row} ${styles.head}`} aria-hidden>
        <span>Date (UTC)</span><span>Activity</span><span>Details</span><span>Amount</span><span>Proof</span>
      </div>
      <ol className={styles.list} aria-label="Treasury activity ledger">{visible.map(row => renderRow(row))}</ol>
      {rows.length > limit && (
        <button type="button" className={styles.more} onClick={() => setLimit(n => n + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, rows.length - limit)} more
        </button>
      )}
    </>
  );
}

export default function ActivityFeed({
  distributions = EMPTY, payments = EMPTY, gasDepositEvents = EMPTY, gasUsageEvents = EMPTY,
  isLoading = false, isUnavailable = false,
}) {
  const { orgChainId, orgId } = usePOContext();
  const network = getNetworkByChainId(orgChainId);
  const native = network?.nativeCurrency;
  const router = useRouter();
  const selected = router.query.activity;
  const filter = typeof selected === 'string' && Object.hasOwn(FILTERS, selected) ? selected : 'all';
  const setFilter = key => {
    if (filter === key) return;
    const query = { ...router.query };
    if (key === 'all') delete query.activity;
    else query.activity = key;
    void router.replace({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: false });
  };
  const rows = useMemo(() => {
    // The zero address represents native currency in payment history, unlike
    // the task picker where the same address means a participation reward.
    const assets = new Map(getBountyTokenOptions(orgChainId).map(token => [token.address.toLowerCase(), token]));
    assets.set('0x0000000000000000000000000000000000000000', native);
    const asset = address => assets.get(address?.toLowerCase());
    return [
      ...payments.map(p => ({
        id: `pay-${p.id}`, kind: 'in', timestamp: Number(p.receivedAt), amount: amount(p.amount, asset(p.token), 2),
        address: p.payer, username: p.payerUsername, hash: p.transactionHash,
      })),
      ...distributions.map(d => {
        const n = d.claims?.length;
        return {
          id: `dist-${d.id}`, kind: 'out', timestamp: Number(d.createdAt || d.finalizedAt),
          amount: amount(d.totalAmount, asset(d.payoutToken), 2),
          detail: n == null ? 'Claim count unavailable' : `${n}${n >= 200 ? '+' : ''} member${n === 1 ? '' : 's'} claimed`,
          hash: d.claims?.[0]?.transactionHash,
        };
      }),
      ...gasDepositEvents.map(e => ({
        id: `gasd-${e.id}`, kind: 'gas-in', timestamp: Number(e.eventAt), amount: amount(e.amount, native, 6),
        address: e.from, hash: e.transactionHash,
      })),
      ...gasUsageEvents.map(e => ({
        id: `gasu-${e.id}`, kind: 'gas-out', timestamp: Number(e.eventAt), amount: amount(e.delta, native, 6),
        raw: e.delta, hash: e.transactionHash,
      })),
    ].sort((a, b) => b.timestamp - a.timestamp);
  }, [distributions, payments, gasDepositEvents, gasUsageEvents, native, orgChainId]);

  const filtered = useMemo(() => {
    if (filter === 'all') return groupFees(rows, native);
    return rows.filter(row => filter === 'gas' ? row.kind.startsWith('gas') : row.kind === filter);
  }, [rows, native, filter]);

  const counts = { all: rows.length, in: payments.length, out: distributions.length, gas: gasDepositEvents.length + gasUsageEvents.length };
  if (!rows.length) {
    return <p className={styles.notice} role="status">{isLoading ? 'Loading activity…' : isUnavailable
      ? 'Activity is unavailable right now.' : 'Deposits, payouts and fees will appear here.'}</p>;
  }
  return (
    <>
      <div className={styles.filters} role="group" aria-label="Filter treasury activity">
        {Object.entries(FILTERS).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
            {label} <span>{counts[key]}</span>
          </button>
        ))}
      </div>
      {isUnavailable && !isLoading && <p className={styles.notice} role="status">Some activity is unavailable.</p>}
      {filtered.length ? (
        <ActivityRows key={`${orgChainId}-${orgId}-${filter}`} rows={filtered} explorer={network?.blockExplorer} />
      ) : (
        <p className={styles.notice} role="status">
          {isLoading ? 'Loading activity…' : isUnavailable ? 'No entries to show.' : `No ${FILTERS[filter].toLowerCase()} yet.`}
        </p>
      )}
    </>
  );
}
