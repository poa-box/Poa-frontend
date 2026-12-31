import React, { startTransition, useEffect, useId, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { NAV } from '@/components/marketing/landingCopy';
import styles from './Chrome.module.css';

function AccountAction({
  mounted, isAuthHydrated = true, onAccountIntent, isAuthenticated,
  isPasskeyUser, isConnected, accountMenuItem, onSignInOpen, signInPending, closeMenu,
}) {
  // Reading routes have no wallet providers. Ask the landing bridge to resolve
  // the session only after a visitor explicitly requests an account action.
  if (!onSignInOpen) {
    const signedIn = isAuthHydrated && isAuthenticated;
    return (
      <Link prefetch={false} className={styles.account} href={signedIn ? '/account' : '/?signin=1'} onClick={closeMenu}>
        {signedIn ? 'My account' : isAuthHydrated ? 'Sign in' : 'Account'}
      </Link>
    );
  }
  const ready = mounted && isAuthHydrated;
  const hasSession = ready && (isAuthenticated || isPasskeyUser || isConnected);
  const action = hasSession ? accountMenuItem?.onClick : onSignInOpen;
  const text = hasSession ? accountMenuItem?.text : ready ? 'Sign in' : 'Account';
  return (
    <button
      type="button"
      className={styles.account}
      onMouseEnter={onAccountIntent}
      onFocus={onAccountIntent}
      onClick={() => { closeMenu(); startTransition(action); }}
      disabled={!action || signInPending}
      aria-busy={signInPending || undefined}
    >
      {signInPending ? 'Opening…' : text || 'Account'}
    </button>
  );
}

export default function MarketingNav({ hideStart = false, ...account }) {
  const { pathname } = useRouter();
  const landing = pathname === '/';
  const showStart = !hideStart && !landing && pathname !== '/create';
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const header = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(e) {
      if (!header.current?.contains(e.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  return (
    <header
      ref={header}
      className={styles.header}
      onKeyDown={e => {
        if (open && e.key === 'Escape') {
          e.preventDefault();
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <div className={`pa-shell ${styles.row}`}>
        <Link prefetch={false} href="/" className={styles.logo} aria-label="Poa home" onClick={() => setOpen(false)}>
          <Image src="/images/poa_logo.webp" alt="Poa" width={78} height={59} loading="eager" />
        </Link>
        <nav className={styles.desktop} aria-label="Main">
          <SiteLinks pathname={pathname} />
        </nav>
        <div className={styles.actions}>
          <AccountAction {...account} closeMenu={() => setOpen(false)} />
          {showStart && <Link prefetch={false} href="/create" className={`pa-action ${styles.start}`}>Start a group <span aria-hidden>→</span></Link>}
          <button
            ref={toggle} type="button" className={styles.toggle}
            aria-controls={id} aria-expanded={open} aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={event => {
              // WebKit leaves pointer focus outside the header, so Escape
              // would never reach its key handler after a click.
              event.currentTarget.focus({ preventScroll: true });
              setOpen(v => !v);
            }}
          >
            <svg width="29" height="24" viewBox="0 0 29 24" aria-hidden>
              <path d={open ? 'M5 3l19 18M24 3L5 21' : 'M2 7h25M2 17h25'} stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        </div>
        <nav id={id} hidden={!open} className={styles.mobile} aria-label="Main">
          <SiteLinks pathname={pathname} onClick={() => setOpen(false)} />
          {!hideStart && pathname !== '/create' && (
            <Link prefetch={false} href="/create" className={showStart ? styles.smallStart : undefined} onClick={() => setOpen(false)}>Start a group →</Link>
          )}
        </nav>
      </div>
    </header>
  );
}

function SiteLinks({ pathname, onClick }) {
  return NAV.map(({ href, label }) => (
    // The static reader has no app providers yet. Let the browser reach the
    // anchor in the exported HTML before the rest of the landing app loads.
    pathname.startsWith('/docs') && href.startsWith('/#') ? (
      <a key={href} href={href} onClick={onClick}>{label}</a>
    ) :
    <Link key={href} prefetch={false} href={href} onClick={onClick}
      aria-current={pathname === href || (href === '/docs' && pathname === '/docs/[id]') ? 'page' : undefined}>
      {label}
    </Link>
  ));
}
