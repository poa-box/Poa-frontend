import React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { FOOTER_COLUMNS } from '@/components/marketing/landingCopy';
import styles from './Chrome.module.css';

export default function MarketingFooter() {
  return (
    <footer className={styles.footer}>
      <div className="pa-shell">
        <div className={styles.columns}>
          <div>
            <Link prefetch={false} href="/" aria-label="Poa home" className={styles.logo}>
              <Image src="/images/poa_logo.webp" alt="Poa" width={82} height={62} />
            </Link>
            <p>We make the tools.<br />You make the rules.</p>
          </div>
          {FOOTER_COLUMNS.map(({ heading, links }) => (
            <nav key={heading} aria-label={heading}>
              {links.map(({ label, href, external }) => external ? (
                <a key={href} href={href} target="_blank" rel="noopener noreferrer">
                  {label} <span aria-hidden>↗</span>
                </a>
              ) : <Link prefetch={false} key={href} href={href}>{label}</Link>)}
            </nav>
          ))}
        </div>
        <div className={styles.credit}>
          <span>© {new Date().getFullYear()} Poa</span>
          <span>Open source under the AGPL</span>
        </div>
      </div>
    </footer>
  );
}
