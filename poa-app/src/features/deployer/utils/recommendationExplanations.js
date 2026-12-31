import { TaskPermission, hasPermission } from '@/util/permissions';

export function joiningRule(role, roles, quickJoin) {
  if (role.vouching?.enabled) {
    const { quorum, voucherRoleIndex } = role.vouching;
    const name = roles[voucherRoleIndex]?.name;
    const who = name ? `the ${name} role` : 'the selected role';
    if (!Number(quorum)) return 'Choose how many people must vouch';
    return `${quorum} ${Number(quorum) === 1 ? 'person' : 'people'} with ${who} must vouch`;
  }
  if (role.open) return quickJoin ? 'Open to anyone through Quick Join' : 'Anyone can claim this role';
  return 'Members vote to grant this role';
}

export function taskRules({ roles, permissions, taskManagerPerms }) {
  const creators = new Set(permissions.taskCreatorRoles?.map(Number));
  return [
    ['Create tasks', TaskPermission.CREATE],
    ['Review tasks', TaskPermission.REVIEW],
    ['Claim tasks', TaskPermission.CLAIM],
  ].map(([label, bit]) => {
    const names = roles.filter((_, index) => bit === TaskPermission.CREATE
      ? creators.has(index)
      : hasPermission(taskManagerPerms?.[index] || 0, bit)
    ).map(role => role.name);
    return [label, names.join(', ') || 'No organization-wide grant'];
  });
}
