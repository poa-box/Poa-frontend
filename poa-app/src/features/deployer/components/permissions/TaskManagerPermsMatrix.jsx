import React from 'react'
import { Checkbox } from '@chakra-ui/react'
import { useDeployer } from '@/features/deployer/context/DeployerContext'
import { TaskPermission, hasPermission } from '@/util/permissions'
import styles from '@/features/deployer/components/role/Team.module.css'

const tasks = [
  [TaskPermission.CREATE, 'Create tasks'],
  [TaskPermission.CLAIM, 'Claim or apply for tasks', 'Claim or apply'],
  [TaskPermission.REVIEW, 'Review submitted work', 'Review'],
  [TaskPermission.ASSIGN, 'Assign tasks and approve applications'],
  [TaskPermission.SELF_REVIEW, 'Approve their own work'],
  [TaskPermission.BUDGET, 'Set project reward limits and budgets'],
  [TaskPermission.EDIT_META, 'Edit task titles and details'],
  [TaskPermission.EDIT_FULL, 'Edit all task details and rewards'],
]

export function taskLabels(mask) {
  return tasks.filter(([bit]) => bit !== TaskPermission.CREATE && hasPermission(mask, bit)
    && !(bit === TaskPermission.EDIT_META && hasPermission(mask, TaskPermission.EDIT_FULL)))
    .map(([, label, short]) => short || label)
}

export function changeTaskMask(mask, bit, checked) {
  // CREATE is projected separately from taskCreatorRoles by coreDeployment.
  let next = checked ? mask | bit : mask & ~bit
  if (checked && bit === TaskPermission.EDIT_FULL) next |= TaskPermission.EDIT_META
  if (!checked && bit === TaskPermission.EDIT_META) next &= ~TaskPermission.EDIT_FULL
  return next & ~TaskPermission.CREATE & 0xff
}

export function TaskManagerPermsMatrix({ roleIndex }) {
  const { state, actions } = useDeployer()
  return (
    <div className={styles.columns}>
      {tasks.map(([bit, label]) => (
        <div key={bit}>
          {state.roles.map((role, index) => {
            if (roleIndex != null && index !== roleIndex) return null
            const mask = state.taskManagerPerms?.[index] || 0
            const create = bit === TaskPermission.CREATE
            const included = bit === TaskPermission.EDIT_META && hasPermission(mask, TaskPermission.EDIT_FULL)
            return (
              <Checkbox key={role.id || index} minH="44px" colorScheme="blackAlpha"
                isChecked={create ? state.permissions.taskCreatorRoles.includes(index) : included || hasPermission(mask, bit)}
                isDisabled={create || included}
                onChange={event => actions.setTaskManagerPerm(index, changeTaskMask(mask, bit, event.target.checked))}>
                {roleIndex == null && `${role.name} · `}{label}{create && ' (set above)'}
              </Checkbox>
            )
          })}
        </div>
      ))}
    </div>
  )
}

export default TaskManagerPermsMatrix
