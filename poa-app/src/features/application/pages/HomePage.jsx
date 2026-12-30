import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  FiUsers, FiActivity, FiCheckCircle, FiCheckSquare, FiBarChart2,
  FiBookOpen, FiArrowRight, FiArrowUpRight, FiUser,
} from 'react-icons/fi';
import { usePOContext } from '@/context/POContext';
import { useAuth } from '@/context/authState';
import { useOrgName } from '@/hooks/useOrgName';
import { bannerStyle } from '@/util/colorContrast';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import OrgLogo from '@/components/common/OrgLogo';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/features/application/pages/OrgEntry.module.css';

function Activity({ org }) {
  const { poMembers, activeTaskAmount, completedTaskAmount, taskCountsRead, poContextLoading } = usePOContext();
  const missing = activeTaskAmount == null || completedTaskAmount == null;
  const loading = taskCountsRead?.loading || (poContextLoading && !taskCountsRead?.error);
  const stats = [
    { Icon: FiUsers, value: poMembers, label: 'Members', color: '#c6afff' },
    { Icon: FiActivity, value: activeTaskAmount, label: 'Active tasks', color: '#83cbff' },
    { Icon: FiCheckCircle, value: completedTaskAmount, label: 'Completed', color: '#7ae8b4' },
  ];
  return (
    <div className={styles.activity}>
      <dl className={styles.stats}>
        {stats.map(({ Icon, value, label, color }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><Icon color={color} aria-hidden />{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
      {missing && (
        <div role="status" className={styles.notice}>
          {loading ? 'Task totals are loading.' : 'Task totals are unavailable.'}
          {taskCountsRead?.error && taskCountsRead?.canRetry && (
            <button type="button" onClick={() => taskCountsRead.refetch()}>Try again</button>
          )}
          <Link href={orgUrl(org, 'tasks')}>Open tasks</Link>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  const { logoUrl, poDescription, poLinks, educationHubEnabled, backgroundColor } = usePOContext();
  const org = useOrgName();
  const orgGate = useOrgGate();
  const { isPasskeyUser, isAuthenticated, isAuthHydrated } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  const identityReady = mounted && isAuthHydrated;
  const signedIn = identityReady && (isPasskeyUser || isAuthenticated);
  if (orgGate) return orgGate;

  const banner = bannerStyle(backgroundColor);
  const links = (poLinks || []).filter(link => link.name && /^https?:\/\//i.test(link.url));
  const description = poDescription?.trim();
  const hasDescription = description && !/^(No description provided|Organization description loading)/.test(description);
  const explore = [
    { page: 'team', Icon: FiUsers, label: 'Meet the team', detail: 'See who’s involved and what each role means.' },
    { page: 'tasks', Icon: FiCheckSquare, label: 'Find a task', detail: 'See what’s in progress and where you could help.' },
    { page: 'voting', Icon: FiBarChart2, label: 'See how we decide', detail: 'Read proposals, voting rules and past decisions.' },
    ...(educationHubEnabled ? [{ page: 'learn', Icon: FiBookOpen, label: 'Learn & Earn', detail: 'Browse lessons and see what you can earn.' }] : []),
  ];

  return (
    <>
      <Navbar />
      <main className={`poa-commons ${styles.home}`}>
        <header className={styles.hero} data-light={banner.color === '#000'} style={banner}>
          <div className={styles.identity}>
            <OrgLogo name={org} logoUrl={logoUrl} className={styles.logo} />
            <h1>{org}</h1>
            <p>{hasDescription ? description : 'Get to know our members, see what we’re working on and find a way to take part.'}</p>
            {links.length > 0 && (
              <div id="links" className={styles.links}>
                {links.map(({ name, url }, index) => (
                  <a key={index} href={url} target="_blank" rel="noopener noreferrer">
                    {name} <FiArrowUpRight aria-hidden />
                  </a>
                ))}
              </div>
            )}
            <Activity org={org} />
            <div id="join" className={styles.actions}>
              {identityReady && !signedIn && (
                <Link href={orgUrl(org, 'join')} className={styles.primary}>Join or sign in <FiArrowRight aria-hidden /></Link>
              )}
              <Link href={orgUrl(org, 'dashboard')} className={signedIn ? styles.primary : undefined}>
                Open dashboard <FiArrowRight aria-hidden />
              </Link>
              {signedIn && (
                <>
                  <Link href={orgUrl(org, 'join', { view: 'roles' })}>Membership <FiArrowRight aria-hidden /></Link>
                  <Link href={orgUrl(org, 'profile')}><FiUser aria-hidden /> Profile Hub</Link>
                </>
              )}
            </div>
          </div>
        </header>
        <section className={styles.explore} aria-label="Explore this organization">
          {explore.map(({ page, Icon, label, detail }) => (
            <Link key={page} href={orgUrl(org, page)}>
              <Icon aria-hidden />
              <h2>{label} <FiArrowRight aria-hidden /></h2>
              <p>{detail}</p>
            </Link>
          ))}
        </section>
        <footer className={styles.footer}>
          <Link href={orgUrl(org, 'powered-by-poa')}>Powered by Poa <FiArrowRight aria-hidden /></Link>
          {!links.length && (
            <>
              <a href="https://poa.box/" target="_blank" rel="noopener noreferrer">Poa website <FiArrowUpRight aria-hidden /></a>
              <Link href="/docs/">Poa docs</Link>
            </>
          )}
        </footer>
      </main>
    </>
  );
}
