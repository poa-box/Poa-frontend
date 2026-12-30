import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import { useClipboard } from '@chakra-ui/react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  FiUsers, FiAward, FiActivity, FiCheckCircle, FiArrowRight, FiArrowUpRight,
  FiChevronDown, FiCopy, FiCheck, FiBookOpen,
} from 'react-icons/fi';
import Navbar from '@/templateComponents/studentOrgDAO/NavBar';
import OrgLogo from '@/components/common/OrgLogo';
import UserIdentity from '@/components/common/UserIdentity';
import { useIdentities } from '@/context/IdentityContext';
import DashboardTasks from '@/components/dashboard/DashboardTasks';
import { OrgStructureCard } from '@/components/dashboard/OrgStructureCard';
import PostDeployLoadingScreen from '@/components/shared/PostDeployLoadingScreen';
import CommunityLoadingState from '@/components/shared/CommunityLoadingState';
import { useOrgGate } from '@/components/shared/OrgDeadEnd';
import OngoingPolls from '@/components/userPage/OngoingPolls';
import HowWeDecide from '@/components/voting/HowWeDecide';
import { usePOContext } from '@/context/POContext';
import { useProjectContext } from '@/context/ProjectContext';
import { useVotingContext } from '@/context/VotingContext';
import { useAuthoritySubjects } from '@/hooks/accessV2';
import { useOrgName } from '@/hooks/useOrgName';
import { useShareLink } from '@/hooks/useShareLink';
import { moduleRewardLabel, moduleResourceHref } from '@/lib/tasks/educationForm';
import { bannerStyle } from '@/util/colorContrast';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/components/dashboard/Dashboard.module.css';

const RolesGroupsPanel = dynamic(() => import('@/components/accessV2/RolesGroupsPanel'), {
  loading: ({ error, retry }) => error
    ? <button type="button" className={styles.action} onClick={retry}>Try loading roles again</button>
    : <p role="status">Loading roles…</p>,
});

function OrganizationSummary({ name, org, tokenLabel, totals, leaderboard }) {
  const { poDescription, logoUrl, poLinks, poMembers, ptTokenBalance } = org;
  const description = /^(No description provided|Organization description loading)/.test(poDescription) ? null : poDescription;
  const stats = [
    [FiUsers, poMembers, 'Members'],
    [FiAward, ptTokenBalance, `Total ${tokenLabel}`],
    [FiActivity, totals?.active, 'Active tasks'],
    [FiCheckCircle, totals?.completed, 'Completed', ' tasks'],
  ];
  return (
    <header className={styles.banner}>
      <div className={styles.identity} data-tour="org-info">
        <OrgLogo name={name} logoUrl={logoUrl} className={styles.logo} />
        <div>
          <h1><Link href={orgUrl(name)}>{name}</Link></h1>
          {description && <p>{description}</p>}
          <div className={styles.links}>
            <Link href={orgUrl(name)}>About this organization <FiArrowRight aria-hidden /></Link>
            {poLinks?.map((link, i) => (
              /^https?:\/\//i.test(link.url) && (
                <a key={i} href={link.url} target="_blank" rel="noopener noreferrer">
                  {link.name || link.url} <FiArrowUpRight aria-hidden />
                </a>
              )
            ))}
          </div>
        </div>
      </div>
      <Link className={styles.stats} data-tour="org-stats" href={leaderboard}>
        {stats.map(([Icon, number, label, tail]) => (
          <span key={label}>
            <strong><Icon aria-hidden />{number ?? '—'}</strong>
            <span>{label}{tail && <span className={styles.labelTail}>{tail}</span>}</span>
          </span>
        ))}
      </Link>
    </header>
  );
}

function LearningPreview({ name, org, tokenLabel }) {
  const { educationModules: modules, educationModulesRead: read } = org;
  return (
    <section className={styles.learning}>
      <div className={styles.heading}>
        <h2>Learn &amp; Earn</h2>
        <Link className={styles.action} href={orgUrl(name, 'learn')}>All modules <FiArrowRight aria-hidden /></Link>
      </div>
      {read?.error && (
        <p role="alert" className={styles.note}>
          Learning modules could not finish loading.{' '}
          <button className={styles.action} type="button" onClick={read.refetch}>Try again</button>
        </p>
      )}
      {modules?.length ? modules.slice(0, 3).map((lesson, index) => {
        const reward = moduleRewardLabel(lesson);
        return (
          <Link key={lesson.id} className={styles.lesson} href={orgUrl(name, 'learn', { module: lesson.id })}>
            {index === 0
              ? <span className={styles.mascot} aria-hidden />
              : <FiBookOpen aria-hidden />}
            <span>
              <strong>{lesson.isIndexing ? 'Coming soon' : lesson.name}</strong>
              {!lesson.isIndexing && (
                <small>{moduleResourceHref(lesson.link) ? 'Read and pass the quiz' : 'Pass the quiz'}</small>
              )}
            </span>
            <span className={styles.amount}>{reward === '—' ? reward : `+${reward} ${tokenLabel}`}</span>
            <FiArrowRight aria-hidden />
          </Link>
        );
      }) : (
        <p className={styles.note} role="status">
          {read?.loading ? 'Loading learning modules…' : read?.complete ? 'No modules available yet' : 'Learning modules are unavailable'}
        </p>
      )}
    </section>
  );
}

function Contributors({ entries, href, tokenLabel }) {
  const visible = entries?.slice(0, 5) || [];
  const identities = useIdentities(visible.map(entry => entry.address));
  return (
    <section className={styles.contributors}>
      <div className={styles.heading}>
        <h2>Top contributors</h2>
        <Link href={href} className={styles.action}>Leaderboard <FiArrowRight aria-hidden /></Link>
      </div>
      {visible.length ? (
        <ol>
          {visible.map((entry, i) => (
            <li key={entry.id || entry.address}>
              <Link href={href} className={styles.contributor}>
                <span className={styles.rank}>{i + 1}</span>
                <UserIdentity address={entry.address} batchIdentity={identities.get(entry.address?.toLowerCase())}
                  usernameHint={entry.name} avatarCidHint={entry.avatarCid} showName={false} link={false} size="sm" />
                <strong>{entry.name}</strong>
                <span className={styles.amount}>{entry.token} {tokenLabel}</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : <p className={styles.note}>No leaderboard data available</p>}
    </section>
  );
}

function Membership({ name, org }) {
  const authority = useAuthoritySubjects();
  const invite = useShareLink('/join/', { org: name }, org);
  const { hasCopied, onCopy } = useClipboard(invite);
  // A closed panel has no readers until first use. Keep its local state if
  // the member collapses it while working on a vouch.
  const [expanded, setExpanded] = useState(null);
  const roles = authority.enabled ? authority.roles || [] : [];
  const vouchCount = roles.filter(role => role.vouchConfig?.enabled).length;
  return (
    <section className={styles.membership}>
      <OrgStructureCard
        roles={roles.map(role => ({ id: role.subjectId, name: role.name }))}
        userDAO={name}
        loading={authority.loading}
        complete={authority.enabled && authority.complete}
      />
      <div className={styles.controls}>
        {vouchCount > 0 && (
          <button type="button" className={styles.action} aria-expanded={!!expanded} aria-controls="dashboard-vouching" onClick={() => setExpanded(!expanded)}>
            Member vouching ({vouchCount}) <FiChevronDown aria-hidden />
          </button>
        )}
        <button type="button" className={styles.action} disabled={!invite} onClick={onCopy} aria-live="polite">
          {hasCopied ? <>Copied! <FiCheck aria-hidden /></> : <>Copy invite link <FiCopy aria-hidden /></>}
        </button>
      </div>
      {vouchCount > 0 && (
        <div id="dashboard-vouching" hidden={!expanded} className={styles.vouching}>
          {expanded !== null && <RolesGroupsPanel />}
        </div>
      )}
    </section>
  );
}

export default function DashboardPage() {
  const { ongoingPolls, loading, error } = useVotingContext();
  const org = usePOContext();
  const { tokenLabel = DEFAULT_TOKEN_LABEL } = org;
  const projects = useProjectContext();
  const router = useRouter();
  const name = useOrgName();
  const gate = useOrgGate();
  const leaderboard = orgUrl(name, 'leaderboard');

  if (gate) return gate;
  return (
    <>
      <Navbar />
      {org.poContextLoading ? (
        router.query.newOrg === 'true' ? <PostDeployLoadingScreen orgName={name} /> : (
          <div className={styles.loading}><CommunityLoadingState label="Loading your community…" /></div>
        )
      ) : (
        <main className={`poa-commons ${styles.dashboard}`} style={bannerStyle(org.backgroundColor)}>
          <OrganizationSummary name={name} org={org} tokenLabel={tokenLabel} totals={projects.taskTotals} leaderboard={leaderboard} />
          <div className={styles.sheet}>
            <div className={styles.content}>
              <div className={styles.column}>
                <DashboardTasks userDAO={name} tokenLabel={tokenLabel} projects={projects} />
                {org.educationHubEnabled && <LearningPreview name={name} org={org} tokenLabel={tokenLabel} />}
                <Membership key={name} name={name} org={org} />
              </div>
              <div className={styles.column}>
                <Contributors entries={org.leaderboardDisplayData} href={leaderboard} tokenLabel={tokenLabel} />
                <section className={styles.voting}>
                  <HowWeDecide />
                  <OngoingPolls OngoingPolls={ongoingPolls} loading={loading} error={error} />
                </section>
              </div>
            </div>
          </div>
        </main>
      )}
    </>
  );
}
