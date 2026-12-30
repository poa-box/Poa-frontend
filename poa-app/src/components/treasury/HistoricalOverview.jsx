import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Box,
  Button,
  VStack,
  Text,
  Skeleton,
  VisuallyHidden,
} from '@chakra-ui/react';
import { formatTokenAmount } from '@/util/formatToken';
import { usePOContext } from '@/context/POContext';
import { getNetworkByChainId } from '@/config/networks';
import { treasuryHistorySummary, treasuryActivityDays } from '@/components/treasury/historySummary';
import { getBountyTokenOptions } from '@/util/tokens';
import { ACCENT, INK } from '@/components/treasury/treasuryStyles';
import styles from '@/components/treasury/Activity.module.css';

function ChartLoading({ error, retry }) {
  if (!error) {
    return <VisuallyHidden role="status">Loading activity chart…</VisuallyHidden>;
  }
  return (
    <VStack h="100%" justify="center" role="alert" spacing={2}>
      <Text color={INK.secondary} fontSize="sm">The activity chart couldn’t load.</Text>
      <Button size="sm" variant="ghost" color={INK.primary} onClick={retry}>Try again</Button>
    </VStack>
  );
}

const HistoricalActivityChart = dynamic(
  () => import('@/components/treasury/HistoricalActivityChart'),
  { ssr: false, loading: ChartLoading },
);

function ActivityChartSlot({ data }) {
  const slotRef = useRef(null);
  const [hasApproached, setHasApproached] = useState(false);

  useEffect(() => {
    if (hasApproached) return;
    if (typeof IntersectionObserver === 'undefined') {
      setHasApproached(true);
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        setHasApproached(true);
        observer.disconnect();
      }
    }, { rootMargin: '240px 0px' });
    if (slotRef.current) observer.observe(slotRef.current);
    return () => observer.disconnect();
  }, [hasApproached]);

  // Reserve the chart's original dimensions while keeping its runtime out of
  // the page's startup. Once approached, keep it mounted when scrolling away.
  return (
    <Box ref={slotRef} h={{ base: '170px', md: '200px' }}>
      {hasApproached && <HistoricalActivityChart data={data} />}
    </Box>
  );
}

function displayAmount(raw, decimals) {
  const value = formatTokenAmount(raw, decimals, 4);
  if (BigInt(raw) > 0n && Number(value) === 0) return '<0.0001';
  return value.replace(/(\.\d{2})0{2}$/, '$1');
}

// Compare each currency on its own scale. Claims are a portion of allocations,
// so the three rows are never summed or shown as slices of a single balance.
function Comparison({ row, metrics }) {
  const { asset } = row;
  const largest = BigInt(row.totalReceived) > BigInt(row.totalDistributed)
    ? BigInt(row.totalReceived) : BigInt(row.totalDistributed);

  return (
    <dl className={styles.summary}>
      {metrics.map(({ key, label, note, color }) => {
        const width = largest ? Number(BigInt(row[key]) * 10000n / largest) / 100 : 0;
        return (
          <div className={styles.metric} key={key}>
            <dt>{label} {note && <span>{note}</span>}</dt>
            <dd>
              {displayAmount(row[key], asset.decimals)} <span>{asset.symbol}</span>
              <div aria-hidden className={styles.track}><span style={{ width: `${width}%`, backgroundColor: color }} /></div>
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

const HistoricalOverview = ({ distributions = [], payments = [], financialFacts, isLoading = false }) => {
  const { orgChainId } = usePOContext();
  const stats = useMemo(() => {
    const network = getNetworkByChainId(orgChainId);
    if (!network) return { state: 'unknown' };
    const assets = getBountyTokenOptions(orgChainId).map(token => ({ ...token, address: token.address.toLowerCase(), chainId: orgChainId }));
    assets.push({ chainId: orgChainId, address: '0x0000000000000000000000000000000000000000',
      decimals: network.nativeCurrency.decimals, symbol: network.nativeCurrency.symbol });
    return treasuryHistorySummary(financialFacts, assets);
  }, [financialFacts, orgChainId]);
  const timelineData = useMemo(() => {
    if (stats.state !== 'known' || stats.assets.length !== 1) return [];
    return treasuryActivityDays(stats.assets[0].asset, payments, distributions);
  }, [distributions, payments, stats]);

  if (isLoading) {
    return (
      <VStack role="status" align="stretch" spacing={5} py={3}>
        <VisuallyHidden>Loading treasury history…</VisuallyHidden>
        <Skeleton h="32px" /><Skeleton h="32px" /><Skeleton h="32px" />
      </VStack>
    );
  }
  if (stats.state !== 'known') {
    return <p className={styles.notice} role="status">Complete deposit and payout totals are unavailable.</p>;
  }
  if (!stats.paymentCount && !stats.distributionCount) {
    return <p className={styles.notice}>Totals will appear after the first deposit or payout.</p>;
  }

  const deposits = `${stats.paymentCount} deposit${stats.paymentCount === 1 ? '' : 's'}`;
  const payouts = `${stats.distributionCount} payout${stats.distributionCount === 1 ? '' : 's'}`;
  const single = stats.assets.length === 1;

  return (
    <>
      {!single && <p className={styles.caption}>{deposits} and {payouts} across {stats.assets.length} currencies</p>}
      {stats.assets.map(row => (
        <Comparison key={row.asset.address} row={row} metrics={[
          { key: 'totalReceived', label: 'Received', note: single && deposits, color: ACCENT.in },
          { key: 'totalDistributed', label: 'Allocated to members', note: single && payouts, color: ACCENT.out },
          { key: 'totalClaimed', label: 'Claimed by members', color: '#533a83',
            note: BigInt(row.totalDistributed) > 0n && `${row.claimRate}% of allocations` },
        ]} />
      ))}
      {timelineData.length === 1 && (
        <p className={styles.caption}>Activity on {timelineData[0].label} (UTC).</p>
      )}
      {timelineData.length > 1 && (
        <>
          <ActivityChartSlot data={timelineData} />
          <p className={styles.caption}>Deposits and payouts in {stats.assets[0].asset.symbol} by date (UTC). Payouts are dated when allocated.</p>
        </>
      )}
    </>
  );
};

export default HistoricalOverview;
