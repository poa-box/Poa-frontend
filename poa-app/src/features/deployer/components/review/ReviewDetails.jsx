import React from 'react';
import { TaskPermission, hasPermission } from '@/util/permissions';
import styles from './Review.module.css';

export function Lines({ rows }) {
  return <dl className={styles.lines}>
    {rows.filter(Boolean).map(([label, value], index) =>
      <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

export function Details({ title, children }) {
  return <details className={styles.details}><summary>{title}</summary>{children}</details>;
}

export const count = (n, unit) => `${n} ${unit}${Number(n) === 1 ? '' : 's'}`;
export const names = roles => roles.map(role => role.name).join(', ') || 'None';
export const roleNames = (roles, indices) => names((indices || []).map(i => roles[i]).filter(Boolean));

export function votingPower(classes, label) {
  return classes.map(row => {
    const direct = row.strategy === 'DIRECT' || Number(row.strategy) === 0;
    const weight = classes.length > 1 ? `${row.slicePct}% · ` : '';
    const rule = direct ? 'One vote per eligible member' : `Voting power follows ${label}`;
    return weight + rule + (row.quadratic ? ' (quadratic weighting)' : '');
  }).join(' / ');
}

export function voteRule(threshold, minimum) {
  return `${threshold}% support, ${Number(minimum) ? 'at least ' + count(minimum, 'voter') : 'no voter minimum'}`;
}

const taskActions = {
  CREATE: 'Create tasks', CLAIM: 'Claim tasks', REVIEW: 'Review work', ASSIGN: 'Assign work',
  SELF_REVIEW: 'Review own work', BUDGET: 'Set budgets', EDIT_META: 'Edit details', EDIT_FULL: 'Edit all task fields',
};
export function taskGrants(mask) {
  return Object.entries(taskActions).filter(([key]) => hasPermission(mask, TaskPermission[key]))
    .map(([, action]) => action).join(', ') || 'None';
}

export const permissions = {
  quickJoinRoles: 'Join directly',
  tokenMemberRoles: 'Request rewards',
  tokenApproverRoles: 'Approve reward requests',
  taskCreatorRoles: 'Create tasks',
  educationCreatorRoles: 'Create lessons',
  educationMemberRoles: 'Take lessons',
  hybridProposalCreatorRoles: 'Make proposals',
  ddVotingRoles: 'Vote in polls',
  ddCreatorRoles: 'Start polls',
};
