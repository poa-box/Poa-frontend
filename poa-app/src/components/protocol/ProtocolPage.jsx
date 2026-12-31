import React, { useRef, useState } from 'react';
import { Button, Spinner } from '@chakra-ui/react';
import { MarketingRoot } from '@/components/marketing/primitives';
import MarketingNav from '@/components/marketing/chrome/MarketingNav';
import MarketingFooter from '@/components/marketing/chrome/MarketingFooter';
import { getNetworkByChainId } from '@/config/networks';
import { useProtocolData } from '@/hooks/useProtocolData';
import { useAuth } from '@/context/authState';
import HeroSection from '@/components/protocol/HeroSection';
import InfrastructureSection from '@/components/protocol/InfrastructureSection';
import SolidaritySection from '@/components/protocol/SolidaritySection';
import SponsorshipSection from '@/components/protocol/SponsorshipSection';
import BeaconSection from '@/components/protocol/BeaconSection';
import StatsSection from '@/components/protocol/StatsSection';
import GasUsageSection from '@/components/protocol/GasUsageSection';
import styles from '@/components/protocol/Protocol.module.css';

export default function ProtocolPage() {
  const { isAuthHydrated, isAuthenticated } = useAuth();
  const { isLoading, chains, aggregated, unavailableChains, refetch } = useProtocolData();
  const [isRetrying, setIsRetrying] = useState(false);
  const retryInFlight = useRef(false);
  const retry = async () => {
    if (retryInFlight.current) return;
    retryInFlight.current = true;
    setIsRetrying(true);
    try { await refetch(); }
    finally { retryInFlight.current = false; setIsRetrying(false); }
  };
  const failed = unavailableChains.length > 0;
  const hasRecords = Object.keys(chains).length > 0;
  const refresh = (
    <Button size="sm" onClick={retry} isLoading={isRetrying} isDisabled={isRetrying}
      loadingText={failed ? 'Trying again' : 'Refreshing'}>
      {failed ? 'Try again' : 'Refresh figures'}
    </Button>
  );

  return (
    <MarketingRoot className="pa-protocol">
      <MarketingNav isAuthHydrated={isAuthHydrated} isAuthenticated={isAuthenticated} />
      <main className={`pa-shell ${styles.dashboard}`}>
        <HeroSection aggregated={aggregated} isLoading={isLoading} />
        {isLoading ? (
          <div className={styles.status} role="status"><Spinner /> Loading protocol data…</div>
        ) : (
          <>
            {failed && (
              <div className={styles.status} role="status">
                <p>Unavailable networks — {unavailableChains.map(id => getNetworkByChainId(id)?.name || id).join(', ')}.
                  {' '}Totals will appear when every source responds. Any figures shown for these networks are from the last successful update.</p>
                {refresh}
              </div>
            )}
            {hasRecords && (
              <>
                <SolidaritySection chains={chains} />
                <h2>Network records</h2>
                <StatsSection chains={chains} aggregated={aggregated} />
                <GasUsageSection chains={chains} />
                <SponsorshipSection chains={chains} />
                <InfrastructureSection chains={chains} />
                <BeaconSection chains={chains} />
              </>
            )}
            <div className={styles.status}>
              <p>Updates may be delayed. A dash means the figure is unavailable.</p>
              {!failed && refresh}
            </div>
          </>
        )}
      </main>
      <MarketingFooter />
    </MarketingRoot>
  );
}
