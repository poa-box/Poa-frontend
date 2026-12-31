import React, { useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { orgEntryPath } from '@/config/hostDefaultOrg';
import SEOHead from '@/components/common/SEOHead';
import { getPoaSchema, POA_DESCRIPTION } from '@/lib/seo.mjs';
import { useLandingAccount } from '@/components/marketing/LandingAccountContext';
import { MarketingRoot } from '@/components/marketing/primitives';
import MarketingNav from '@/components/marketing/chrome/MarketingNav';
import MarketingFooter from '@/components/marketing/chrome/MarketingFooter';
import Bakery from '@/components/marketing/landing/Bakery';
import OvenVote from '@/components/marketing/landing/OvenVote';
import { resolveTokenLabel } from '@/util/tokenLabel';
import Campus from '@/components/marketing/landing/Campus';
import GroupsAndQuestions from '@/components/marketing/landing/GroupsAndQuestions';
import styles from '@/components/marketing/landing/Stories.module.css';

// The fictional bakery and radio station use Poa's default organization settings.
const sampleLabel = resolveTokenLabel();

function Examples() {
  const [rule, setRule] = useState(0);
  const oven = useRef(null);

  function showVote(selectedRule) {
    setRule(selectedRule);
    oven.current.focus({ preventScroll: true });
    oven.current.scrollIntoView({ block: 'start' });
  }

  return (
    <>
      <Bakery tokenLabel={sampleLabel} onVote={() => showVote(1)} />
      <section id="how-it-works" className={styles.decision} ref={oven} tabIndex={-1} aria-label="How it works">
        <div className={styles.vote}>
          <OvenVote rule={rule} onRule={setRule} tokenLabel={sampleLabel} />
        </div>
      </section>
      <Campus tokenLabel={sampleLabel} onCompare={() => showVote(0)} />
    </>
  );
}

export default function LandingPage() {
  const router = useRouter();
  const { accountNav, isSignInOpen, setIsSignInOpen } = useLandingAccount();
  const [openingOrg, setOpeningOrg] = useState(null);

  // Never begin the marketing directory reads while resolving an organization
  // deep link or a custom domain from the statically exported root.
  useEffect(() => {
    if (!router.isReady) return;
    const path = orgEntryPath(window.location);
    setOpeningOrg(Boolean(path));
    if (path) router.replace(path);
  }, [router, router.asPath]);

  if (openingOrg) return <div className={styles.opening} />;

  return (
    <>
      <SEOHead
        title="Poa (poa.box) | Worker & community ownership software"
        description={POA_DESCRIPTION}
        path="/"
        ogImageAlt="Poa.box — Build together. Own Together"
        jsonLd={getPoaSchema()}
      />
      <Head>
        <link rel="preload" href="/fonts/caveat.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </Head>
      <MarketingRoot className="pa-landing">
        <a href="#main-content" className="pa-skip">Skip to content</a>
        <MarketingNav
          mounted
          isAuthHydrated={!!accountNav?.isAuthHydrated}
          onAccountIntent={accountNav?.preloadRuntime}
          isPasskeyUser={accountNav?.isPasskeyUser}
          isConnected={accountNav?.isConnected}
          isAuthenticated={accountNav?.isAuthenticated}
          accountMenuItem={accountNav?.accountMenuItem}
          onSignInOpen={() => setIsSignInOpen(true)}
          signInPending={isSignInOpen && !accountNav}
        />
        <main id="main-content" tabIndex={-1}>
          <Examples />
          <GroupsAndQuestions enabled={openingOrg === false} />
          <section id="start" className={styles.closing}>
            <div className="pa-shell">
              <h2>What will you build together?</h2>
              <Link href="/create" prefetch={false} className="pa-action">Start an organization <span aria-hidden>→</span></Link>
            </div>
          </section>
        </main>
        <MarketingFooter />
      </MarketingRoot>
    </>
  );
}
