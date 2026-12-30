import React from 'react';
import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import OrgLogo from '@/components/common/OrgLogo';
import { profileMemberSince } from '@/lib/profile/hub';
import { orgUrl } from '@/util/orgUrl';
import { formatTokenAmount } from '@/util/formatToken';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import styles from '@/features/application/pages/Account.module.css';

export default function AccountMembership({ membership }) {
  const { name, metadata } = membership.organization;
  const joined = profileMemberSince(membership.firstSeenAt);
  const balance = membership.participationTokenBalance;
  return (
    <li className={styles.membership}>
      <div className={styles.orgHeading}>
        <Link className={styles.orgName} href={orgUrl(name)}>
          <OrgLogo name={name} logoUrl={metadata?.logo} className={styles.orgLogo} />
          <span>{name}</span>
        </Link>
        <Link href={orgUrl(name, 'profile')} className={styles.link} aria-label={`Profile Hub for ${name}`}>
          Profile Hub <FiArrowRight aria-hidden />
        </Link>
      </div>
      {metadata?.description && <p className={styles.description}>{metadata.description}</p>}
      <dl className={styles.orgFacts}>
        <div><dt>Balance</dt><dd>{balance == null ? '—' : formatTokenAmount(balance)} {membership.tokenLabel || DEFAULT_TOKEN_LABEL}</dd></div>
        <div><dt>Tasks completed</dt><dd>{membership.totalTasksCompleted ?? '—'}</dd></div>
        <div><dt>Votes cast</dt><dd>{membership.totalVotes ?? '—'}</dd></div>
        <div><dt>Joined</dt><dd>{joined || '—'}</dd></div>
      </dl>
      {membership.membershipStatus && <p className={styles.membershipStatus}>Membership · {membership.membershipStatus}</p>}
    </li>
  );
}
