import React from 'react'
import { useDeployer } from '@/features/deployer/context/DeployerContext'
import { POWER_BUNDLE_LIST, toggleBundleForRole } from '@/features/deployer/utils/powerBundles'
import { TaskManagerPermsMatrix } from '@/features/deployer/components/permissions/TaskManagerPermsMatrix'
import styles from '@/features/deployer/components/role/Team.module.css'

const names = { member: 'Participation', admin: 'Coordination' }

export function permissionLabels(label) {
  return {
    tokenMemberRoles: `Request ${label}`,
    tokenApproverRoles: `Approve ${label} requests`,
    taskCreatorRoles: 'Create tasks',
    educationCreatorRoles: 'Create lessons',
    educationMemberRoles: 'Take lessons',
    hybridProposalCreatorRoles: 'Create proposals',
    ddVotingRoles: 'Vote in polls',
    ddCreatorRoles: 'Create polls',
  }
}

export function togglePermissionGroup(permissions, index, bundle, actions) {
  const next = toggleBundleForRole(permissions, index, bundle.id)
  for (const key of bundle.permissions) {
    if (permissions[key]?.includes(index) !== next[key].includes(index)) actions.setPermissionRoles(key, next[key])
  }
}

export function RolePermissions({ index, label, advanced }) {
  const { state, actions } = useDeployer()
  const { permissions } = state
  const labels = permissionLabels(label)
  const has = key => permissions[key]?.includes(index)
  const permission = key => (
    <label className={styles.check} key={key}>
      <input type="checkbox" checked={!!has(key)} onChange={() => actions.togglePermission(key, index)} />
      {labels[key]}
    </label>
  )
  return (
    <>
      <h3>What can they do?</h3>
      <div className={styles.columns}>
        <label className={styles.check}>
          <input type="checkbox" checked={!!state.roles[index].canVote}
            onChange={event => actions.updateRole(index, { canVote: event.target.checked })} />
          Vote on proposals
        </label>
        {permission('hybridProposalCreatorRoles')}
      </div>
      {POWER_BUNDLE_LIST.filter(bundle => bundle.id !== 'creator').map(bundle => {
        const count = bundle.permissions.filter(has).length
        const all = count === bundle.permissions.length
        return (
          <div className={styles.section} key={bundle.id}>
            <div className={styles.bundle}>
              <strong>{names[bundle.id]} · {count} of {bundle.permissions.length}</strong>
              <button type="button" className={styles.button} onClick={() => togglePermissionGroup(permissions, index, bundle, actions)}
                aria-label={`${all ? 'Clear all' : 'Allow all'} ${names[bundle.id]} permissions`}>
                {all ? 'Clear all' : 'Allow all'}
              </button>
            </div>
            <div className={styles.columns}>{bundle.permissions.map(permission)}</div>
          </div>
        )
      })}
      <details className={styles.section} open={advanced || undefined}>
        <summary>Task permissions across all projects</summary>
        <TaskManagerPermsMatrix roleIndex={index} />
      </details>
      <p>Choose profile editors and fee managers in Tools.</p>
    </>
  )
}
