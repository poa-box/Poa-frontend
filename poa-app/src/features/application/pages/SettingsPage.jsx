import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { FiArrowUpRight, FiEdit3, FiDroplet, FiAward, FiMail } from 'react-icons/fi';
import AccountLoadingState from '@/components/common/AccountLoadingState';
import CommunityLoadingState from '@/components/shared/CommunityLoadingState';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import { useAuth } from '@/context/authState';
import { usePOContext } from '@/context/POContext';
import { useIsOrgAdmin } from '@/hooks/useIsOrgAdmin';
import { useOrgName } from '@/hooks/useOrgName';
import { orgUrl } from '@/util/orgUrl';
import OrgMetadataEditor from '@/components/settings/OrgMetadataEditor';
import EmailAllowlistEditor from '@/components/settings/EmailAllowlistEditor';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import styles from '@/components/settings/Settings.module.css';

const SECTIONS = [
  { key: 'profile', label: 'Profile', Icon: FiEdit3 },
  { key: 'appearance', label: 'Appearance', Icon: FiDroplet },
  { key: 'rewards', label: 'Work & rewards', Icon: FiAward },
  { key: 'invitations', label: 'Email invitations', Icon: FiMail },
];

function OrganizationSettings({ org, name }) {
  const router = useRouter();
  const sections = SECTIONS.filter(item => item.key !== 'invitations' || org.zkEmailInvitesEnabled);
  const active = sections.find(item => item.key === router.query.section)?.key || 'profile';
  const invitations = active === 'invitations';
  // Opening the list starts the invitation reads. Keep it mounted afterwards
  // so switching settings does not lose the administrator's working list.
  const [openedInvitations, setOpenedInvitations] = useState(false);
  useEffect(() => {
    if (invitations) setOpenedInvitations(true);
  }, [invitations]);

  return (
    <>
      <header className={styles.header}>
        <h1>Organization settings</h1>
        <a href={orgUrl(name)} target="_blank" rel="noopener noreferrer">
          View public page <FiArrowUpRight aria-hidden />
        </a>
      </header>
      <nav aria-label="Organization settings" className={styles.sections}>
        {sections.map(({ key, label, Icon }) => {
          const query = { ...router.query, section: key };
          if (key === 'profile') delete query.section;
          return (
            <Link key={key} href={{ pathname: router.pathname, query }} shallow scroll={false}
              aria-current={key === active ? 'page' : undefined}>
              <Icon aria-hidden />{label}
            </Link>
          );
        })}
      </nav>
      <div hidden={invitations}>
        <OrgMetadataEditor
          section={active}
          orgId={org.orgId}
          orgChainId={org.orgChainId}
          currentName={name}
          currentDescription={org.poDescription}
          currentLinks={org.poLinks}
          currentLogoHash={org.logoUrl}
          currentBackgroundColor={org.backgroundColor}
          currentHideTreasury={org.hideTreasury}
          currentUseTokenSymbol={org.useTokenSymbol}
          currentTokenSymbol={org.participationTokenSymbol}
          currentTaskPayoutHoursOnly={org.taskPayoutHoursOnly}
          currentTaskPayoutHourlyRate={org.taskPayoutHourlyRate}
        />
      </div>
      {org.zkEmailInvitesEnabled && (invitations || openedInvitations) && (
        <div hidden={!invitations}>
          <EmailAllowlistEditor orgId={org.orgId} orgChainId={org.orgChainId} currentName={name} />
        </div>
      )}
    </>
  );
}

export default function SettingsPage() {
  const name = useOrgName();
  const { isAuthenticated, accountAddress, isAuthHydrated } = useAuth();
  const org = usePOContext();
  const { isAdmin, loading: adminLoading, error: adminError } = useIsOrgAdmin(org.orgId, accountAddress);
  const orgGate = useOrgGate();
  if (orgGate) return orgGate;

  const loading = org.poContextLoading || adminLoading || isAuthHydrated === false;
  const failed = org.error || adminError;
  return (
    <>
      <Navbar />
      <main className={`poa-commons ${styles.page}`}>
        {loading ? (
          <div className={styles.loading}>
            {isAuthHydrated === false ? <AccountLoadingState /> : <CommunityLoadingState label="Loading your settings…" />}
          </div>
        ) : failed || !isAuthenticated || !isAdmin ? (
          <section className={styles.notice} role={failed ? 'alert' : 'status'}>
            <h1>{failed ? 'Settings unavailable' : isAuthenticated ? 'Admin access required' : 'Sign in to view settings'}</h1>
            <p>{failed ? 'We couldn’t load your organization settings. Refresh the page to try again.'
              : isAuthenticated ? 'Ask an organization admin to update these settings.'
                : 'Only organization admins can update these settings.'}</p>
            <Link href={orgUrl(name, isAuthenticated ? 'dashboard' : 'join')}>
              {isAuthenticated ? 'Back to dashboard' : 'Join or sign in'}
            </Link>
          </section>
        ) : (
          <OrganizationSettings key={`${org.orgId}:${org.orgChainId}:${accountAddress}`} name={name} org={org} />
        )}
      </main>
    </>
  );
}
