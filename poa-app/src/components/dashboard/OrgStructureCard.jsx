import React from 'react';
import Link from 'next/link';
import { FiArrowRight } from 'react-icons/fi';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/components/dashboard/Dashboard.module.css';

export function OrgStructureCard({ roles, userDAO, loading, complete }) {
  const remaining = roles.length - 4;
  return (
    <Link className={styles.team} href={orgUrl(userDAO, 'team')}>
      <div className={styles.heading}>
        <h2>Roles &amp; membership</h2>
        <span className={styles.action}>
          {complete && roles.length ? `All ${roles.length} ${roles.length === 1 ? 'role' : 'roles'}` : 'Team'}
          <FiArrowRight aria-hidden />
        </span>
      </div>
      {roles.length ? (
        <ul className={styles.roles}>
          {roles.slice(0, 4).map(role => <li key={role.id}>{role.name || 'Role'}</li>)}
          {remaining > 0 && <li>+{remaining} more</li>}
        </ul>
      ) : (
        <p className={styles.note}>
          {loading ? 'Loading roles…' : complete ? 'No roles yet.' : 'Roles are unavailable right now.'}
        </p>
      )}
    </Link>
  );
}
