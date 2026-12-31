import React, { useState } from 'react'
import { PiUsersThree } from 'react-icons/pi'
import { useAuth } from '@/context/authState'
import { nativeMembershipWarnings } from '@/lib/deployment/nativeDraft'
import { resolveTokenLabel } from '@/util/tokenLabel'
import { useDeployer } from '@/features/deployer/context/DeployerContext'
import { NavigationButtons } from '@/features/deployer/components/common'
import { QuickAddRole } from '@/features/deployer/components/role/QuickAddRole'
import { RoleEditor } from '@/features/deployer/components/role/RoleEditor'
import { roleNameError } from '@/features/deployer/validation/schemas'
import { getAdditionalMembers, setAdditionalMembers } from '@/features/deployer/utils/additionalMembers'
import styles from '@/features/deployer/components/role/Team.module.css'

// Mirror usernameResolver's precedence and include address-only saved drafts.
// Keep the two representations separate when editing to avoid stale assignments.
export function foundingRole(role) {
  const members = getAdditionalMembers(role)
  const distribution = role.distribution || {}
  const additionalMembers = members.length ? members : getAdditionalMembers({
    distribution: { additionalMembers: distribution.additionalWearers },
  })
  return setAdditionalMembers({ ...role, distribution: { ...distribution, additionalWearers: [] } }, additionalMembers)
}

export function TeamStep() {
  const { state, actions, selectors } = useDeployer()
  const { accountAddress } = useAuth()
  const [editing, setEditing] = useState(null)
  const { roles, organization, permissions, features } = state
  const label = resolveTokenLabel({ useTokenSymbol: organization.useTokenSymbol, symbol: organization.tokenSymbol })
  const founding = roles.map(foundingRole)
  const nameErrors = roles.map((role, index) => roleNameError(role.name, roles, index))
  const warnings = nativeMembershipWarnings(founding, accountAddress)
  const learningOff = !features.educationHubEnabled &&
    (permissions.educationMemberRoles?.length || permissions.educationCreatorRoles?.length)
  const people = new Set()
  for (const { distribution } of founding) {
    if (distribution.mintToDeployer) people.add(accountAddress?.toLowerCase() || 'founder')
    for (const member of distribution.additionalMembers) {
      people.add(member.address || member.username.toLowerCase())
    }
  }

  function updateMembership(index, role) {
    actions.updateRole(index, role)
    // Only a change of admission rule should set the Quick Join default.
    // Editing the name, members or permissions must preserve an explicit opt-out.
    const quick = permissions.quickJoinRoles || []
    if (role.open && !roles[index].open && !quick.includes(index)) {
      actions.setPermissionRoles('quickJoinRoles', [...quick, index])
    } else if (!role.open && quick.includes(index)) {
      actions.setPermissionRoles('quickJoinRoles', quick.filter(i => i !== index))
    }
  }

  return (
    <>
      <div className={styles.team}>
        <header>
          <h1>Who’s on your team?</h1>
          <div className={styles.tally} aria-live="polite">
            <PiUsersThree size={22} aria-hidden />
            <strong>{people.size} founding {people.size === 1 ? 'member' : 'members'} · {roles.length} {roles.length === 1 ? 'role' : 'roles'}</strong>
            <span>One person can hold several roles.</span>
          </div>
        </header>
        <div aria-live="polite">
          {warnings.map((message, index) => <p className={styles.warning} key={index}>{message}</p>)}
          {!roles.some(role => role.canVote) && <p className={styles.warning}>Give at least one role a vote on proposals.</p>}
        </div>
        <div className={editing == null ? styles.cards : styles.stack}>
          {roles.map((role, index) => (
            <RoleEditor key={role.id || index} index={index} founding={founding[index]}
              nameError={nameErrors[editing] && editing !== index ? '' : nameErrors[index]}
              accountAddress={accountAddress} label={label} advanced={selectors.isAdvancedMode()}
              expanded={editing === index} onEdit={() => setEditing(editing === index ? null : index)}
              onMembership={updated => updateMembership(index, updated)}
              onRemove={() => { setEditing(null); actions.removeRole(index) }} />
          ))}
        </div>
        <div className={styles.extras}>
          {roles.length < 16 ? (
            <QuickAddRole roles={roles} onAdd={name => { actions.addRole(name); setEditing(roles.length) }} />
          ) : <p>You’ve reached the limit of 16 roles.</p>}
          {(!features.rewardLimits || !!learningOff) && <p>
            {!features.rewardLimits && `To award ${label}, set reward limits in Tools. `}
            {!!learningOff && 'Turn on learning in Tools for lesson permissions to apply.'}
          </p>}
        </div>
      </div>
      <NavigationButtons onNext={() => actions.nextStep()} nextDisabled={nameErrors.some(Boolean)} nextLabel="Continue to voting" />
    </>
  )
}

export default TeamStep
