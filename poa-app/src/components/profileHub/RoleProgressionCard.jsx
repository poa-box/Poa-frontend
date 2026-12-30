import React from 'react';
import Link from 'next/link';
import { FiArrowRight, FiCheck, FiChevronRight } from 'react-icons/fi';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/components/profileHub/Activity.module.css';

// Claims come from the member’s current eligibility. A role being open or
// reaching an endorsement threshold alone does not establish access.
export function RoleProgressionCard({ progressionItems = [], claimableRoleItems = [], userDAO }) {
  if (!progressionItems.length && !claimableRoleItems.length) return null;
  const team = orgUrl(userDAO, 'team');
  return (
    <section aria-label="Role opportunities">
      <header className={styles.heading}>
        <h2>Role opportunities</h2>
        <Link href={team} className={styles.link}>Explore roles <FiArrowRight aria-hidden /></Link>
      </header>
      {progressionItems.slice(0, 3).map(({ role, current, quorum, isComplete }) => (
        <div className={styles.progress} key={role.hatId}>
          <strong>{role.name || 'Unnamed role'}</strong>
          {isComplete ? (
            <span className={styles.done}><FiCheck aria-hidden /> Ready to join</span>
          ) : (
            <span>{current} of {quorum} endorsements</span>
          )}
          <progress aria-hidden value={current} max={quorum} />
        </div>
      ))}
      {claimableRoleItems.slice(0, 2).map(role => (
        <Link key={role.hatId} href={team} className={styles.row}>
          <span className={styles.name}>
            <strong>{role.name || 'Unnamed role'}</strong>
            <span className={styles.subtitle}>{role.claimLabel || 'Available to join'}</span>
          </span>
          <span className={styles.link}>View</span>
          <FiChevronRight aria-hidden />
        </Link>
      ))}
    </section>
  );
}

export default RoleProgressionCard;
