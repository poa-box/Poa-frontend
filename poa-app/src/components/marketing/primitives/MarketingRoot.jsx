import React from 'react';
import Head from 'next/head';
import styles from './MarketingRoot.module.css';

// Keep public type, colors and layout scoped away from the member application.
export default function MarketingRoot({ children, className = '', ...rest }) {
  return (
    <div className={`pa-root ${styles.root} ${className}`} {...rest}>
      <Head>
        <link key="poa-display" rel="preload" href="/fonts/bricolagegrotesque.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link key="poa-body" rel="preload" href="/fonts/public-sans-vf.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </Head>
      {children}
    </div>
  );
}
