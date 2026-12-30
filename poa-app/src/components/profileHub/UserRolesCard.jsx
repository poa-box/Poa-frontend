import React, { useId, useState } from 'react';
import Link from 'next/link';
import { FiArrowRight, FiChevronDown, FiShield, FiUsers } from 'react-icons/fi';
import { normalizeHatId, getPermissionBadges } from '@/utils/profileUtils';
import { orgUrl } from '@/util/orgUrl';
import styles from '@/components/profileHub/Participation.module.css';

const VISIBLE_ROLES = 4;

function Role({ role }) {
  const permissions = getPermissionBadges(role.permissions);
  const approves = role.permissions?.some(permission => permission.allowed && permission.permissionRole === 'Approver');
  return (
    <li className={styles.role}>
      <span className={approves ? styles.approver : styles.member} aria-hidden>
        {approves ? <FiShield /> : <FiUsers />}
      </span>
      <div>
        <strong>{role.name || 'Unnamed role'}</strong>
        {permissions.length > 0 && <p>{permissions.map(badge => badge.label).join(' · ')}</p>}
      </div>
    </li>
  );
}

export function UserRolesCard({ userHatIds = [], roles = [], userDAO }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const held = new Set(userHatIds.map(normalizeHatId));
  const userRoles = roles.filter(role => held.has(normalizeHatId(role.hatId)));
  const remaining = userRoles.length - VISIBLE_ROLES;

  return (
    <section aria-label="Your roles">
      <div className={styles.heading}>
        <h2>Your roles</h2>
        <Link href={orgUrl(userDAO, 'team')} className={styles.link}>
          {userRoles.length ? 'View team & roles' : 'Explore roles'} <FiArrowRight aria-hidden />
        </Link>
      </div>
      {userRoles.length ? (
        <ul id={listId} className={styles.roles}>
          {(expanded ? userRoles : userRoles.slice(0, VISIBLE_ROLES)).map(role => (
            <Role key={role.hatId || role.id} role={role} />
          ))}
        </ul>
      ) : <p className={styles.empty}>You haven’t joined a role yet.</p>}
      {remaining > 0 && (
        <button type="button" className={styles.link} aria-controls={listId} aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show fewer roles' : `Show ${remaining} more ${remaining === 1 ? 'role' : 'roles'}`}
          <FiChevronDown aria-hidden />
        </button>
      )}
    </section>
  );
}

export default UserRolesCard;
