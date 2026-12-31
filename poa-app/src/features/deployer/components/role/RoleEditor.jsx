import React, { useEffect, useId, useRef, useState } from 'react'
import {
  PiGearSix, PiGitBranch, PiGraduationCap, PiHandshake, PiHardHat, PiHouseLine, PiIdentificationCard,
  PiMegaphoneSimple, PiPaintBrush, PiPalette, PiPencilSimple, PiSignpost, PiTrash, PiWrench,
} from 'react-icons/pi'
import { useDeployer } from '@/features/deployer/context/DeployerContext'
import { RolePermissions } from '@/features/deployer/components/permissions/RolePermissions'
import { taskLabels } from '@/features/deployer/components/permissions/TaskManagerPermsMatrix'
import { AdditionalMembersInput } from '@/features/deployer/components/role/AdditionalMembersInput'
import NativeMembershipFields, { membershipMethod } from '@/features/deployer/components/role/NativeMembershipFields'
import { joiningRule } from '@/features/deployer/utils/recommendationExplanations'
import { memberLabel, setAdditionalMembers } from '@/features/deployer/utils/additionalMembers'
import styles from '@/features/deployer/components/role/Team.module.css'

const roleMarks = {
  Executive: PiMegaphoneSimple, Worker: PiHardHat, Steward: PiHandshake,
  Contributor: PiGitBranch, Maintainer: PiWrench, Artist: PiPaintBrush,
  Curator: PiPalette, Neighbor: PiHouseLine, Delegate: PiSignpost, Admin: PiGearSix,
}

function decisionRights(vote, create) {
  if (vote) return create ? 'Vote and create' : 'Vote only'
  return create ? 'Create only' : 'Can’t vote or create'
}

function RoleFacts({ state, index, label, members, canVouchFor }) {
  const { roles, permissions, groups, metadataAdminRoleIndex, paymaster } = state
  const role = roles[index]
  const has = key => permissions[key]?.includes(index)
  const { enabled, quorum, voucherRoleIndex } = role.vouching || {}
  const voucher = roles[voucherRoleIndex]?.name
  const joining = enabled && Number(quorum) && voucher
    ? `${quorum} ${Number(quorum) === 1 ? 'vouch' : 'vouches'} from ${voucher}`
    : joiningRule(role, roles, has('quickJoinRoles'))
  const tasks = [has('taskCreatorRoles') && 'Create', ...taskLabels(state.taskManagerPerms?.[index] || 0)]
  const requests = has('tokenMemberRoles')
  const rewards = [
    requests && `Request ${label}`,
    has('tokenApproverRoles') && (requests ? 'Approve requests' : `Approve ${label} requests`),
  ]
  const lessons = [has('educationMemberRoles') && 'Take lessons', has('educationCreatorRoles') && 'Create lessons']
  const manages = [
    metadataAdminRoleIndex === index && 'Edit profile · Rename roles and groups',
    paymaster?.enabled && paymaster.operatorRoleIndex === index && 'Manage fee sponsorship',
  ].filter(Boolean)
  const memberships = (groups || []).filter(group => group.memberRoleIndices?.some(i => Number(i) === index))
  const rows = [
    ['At launch', members.join(', ') || 'No one assigned'],
    ['Joining', joining],
    ['Proposals', decisionRights(role.canVote, has('hybridProposalCreatorRoles'))],
    ['Polls', decisionRights(has('ddVotingRoles'), has('ddCreatorRoles'))],
    ['Tasks', tasks.filter(Boolean).join(' · ') || 'None'],
    ['Rewards', rewards.filter(Boolean).join(' · ') || 'None'],
    ['Learning', lessons.filter(Boolean).join(' · ') || 'None'],
    ['Vouch for', canVouchFor.map(other => other.name).join(', ')],
    ['Groups', memberships.map(group => group.name).join(', ')],
    ['Manage', manages.join(' · ')],
    ['Image', role.image],
  ]
  return (
    <dl className={styles.facts}>
      {rows.map(([title, value]) => value && (
        <React.Fragment key={title}>
          <dt>{title}</dt><dd>{value}</dd>
        </React.Fragment>
      ))}
    </dl>
  )
}

export function RoleEditor({ index, founding, nameError, accountAddress, label, advanced, expanded, onEdit, onMembership, onRemove }) {
  const { state, actions } = useDeployer()
  const { roles, permissions } = state
  const role = roles[index]
  const name = role.name?.trim() || `Role ${index + 1}`
  const Mark = name === 'Member' && state.ui.selectedTemplate === 'student-org'
    ? PiGraduationCap : Object.hasOwn(roleMarks, name) ? roleMarks[name] : PiIdentificationCard
  const [confirm, setConfirm] = useState(false)
  const id = useId()
  const card = useRef(null)
  const trigger = useRef(null)
  const nameInput = useRef(null)
  useEffect(() => {
    // Switching away from a taller editor above can move this role offscreen.
    if (expanded) card.current?.scrollIntoView?.({ block: 'start', behavior: 'instant' })
  }, [expanded])
  const update = fields => actions.updateRole(index, fields)
  const { mintToDeployer, additionalMembers } = founding.distribution
  const founder = accountAddress?.toLowerCase()
  const assigned = new Map()
  if (mintToDeployer) assigned.set(founder || 'founder', 'You')
  for (const member of additionalMembers) {
    assigned.set(member.address || member.username.toLowerCase(),
      member.address && member.address === founder ? 'You' : memberLabel(member))
  }
  const quick = permissions.quickJoinRoles?.includes(index)
  const open = membershipMethod(role) === 'open'
  const canVouchFor = roles.filter(other => other.vouching?.enabled && other.vouching.voucherRoleIndex === index)
  const referenced = canVouchFor.filter(other => other !== role)
  const soleGroups = (state.groups || []).filter(group =>
    group.memberRoleIndices?.length === 1 && Number(group.memberRoleIndices[0]) === index)
  function close() {
    if (nameError) {
      nameInput.current?.focus()
      return
    }
    setConfirm(false)
    onEdit()
    trigger.current?.focus()
  }

  return (
    <article className={styles.card} ref={card} aria-labelledby={id}>
      <div className={styles.spread}>
        <Mark className={styles.mark} aria-hidden />
        <div>
          <h2 id={id}>{name}</h2>
          <p className={styles.capacity}>{role.maxMembers > 0
            ? `Up to ${Number(role.maxMembers).toLocaleString('en-US')} ${Number(role.maxMembers) === 1 ? 'member' : 'members'}`
            : 'No member limit'}</p>
        </div>
        <button type="button" ref={trigger} className={styles.button} aria-expanded={expanded}
          aria-label={`${expanded ? 'Done editing' : 'Edit'} ${name}`} onClick={expanded ? close : () => { setConfirm(false); onEdit() }}>
          {!expanded && <PiPencilSimple aria-hidden />}{expanded ? 'Done' : 'Edit'}
        </button>
      </div>
      {!expanded && <>
        {role.description && <p>{role.description}</p>}
        <RoleFacts state={state} index={index} label={label} members={Array.from(assigned.values())} canVouchFor={canVouchFor} />
      </>}
      {nameError && <p id={id + '-name-error'} role="status" className={styles.warning}>{nameError}</p>}
      {role.maxMembers > 0 && assigned.size > role.maxMembers && <p className={styles.warning}>Increase the member limit or assign fewer people.</p>}
      {!open && quick && <p className={styles.warning}>Turn off Quick Join or open this role to everyone.</p>}
      {expanded && (
        <div className={styles.editor}>
          <div className={styles.columns}>
            <label className={styles.field}>Role name
              <input ref={nameInput} required value={role.name || ''} maxLength={32}
                aria-invalid={!!nameError} aria-describedby={nameError ? id + '-name-error' : undefined}
                onChange={event => update({ name: event.target.value })}
                onBlur={event => {
                  const trimmed = event.target.value.trim()
                  if (trimmed !== role.name) update({ name: trimmed })
                }} />
            </label>
            <label className={styles.field}>Maximum members (0 means unlimited)
              <input type="number" min={0} max={4294967295} inputMode="numeric" value={role.maxMembers ?? 0}
                onChange={event => update({ maxMembers: event.target.value === '' ? '' : Math.min(4294967295, Math.max(0, Math.trunc(Number(event.target.value)))) })}
                onBlur={() => { if (role.maxMembers === '') update({ maxMembers: 0 }) }} />
            </label>
          </div>
          <details className={styles.section}>
            <summary>Description and image</summary>
            <div className={styles.stack}>
              <label className={styles.field}>Role description
                <textarea rows={2} value={role.description || ''} onChange={event => update({ description: event.target.value })} />
              </label>
              <label className={styles.field}>Role image link
                <input type="url" placeholder="https://" value={role.image || ''} onChange={event => update({ image: event.target.value })} />
              </label>
            </div>
          </details>
          <h3>Who starts with this role?</h3>
          <label className={styles.check}>
            <input type="checkbox" checked={!!mintToDeployer}
              onChange={event => update({ distribution: { ...role.distribution, mintToDeployer: event.target.checked } })} />
            Assign to me
          </label>
          <AdditionalMembersInput role={founding} onChange={members => update(setAdditionalMembers(founding, members))} />
          <NativeMembershipFields role={role} roles={roles} onChange={onMembership} />
          {(open || quick) && (
            <label className={styles.check}>
              <input type="checkbox" checked={!!quick} onChange={() => actions.togglePermission('quickJoinRoles', index)} />
              Assign automatically with Quick Join
            </label>
          )}
          <RolePermissions index={index} label={label} advanced={advanced} />
          <div className={styles.row}>
            <button type="button" className={styles.primary} onClick={close}>Done editing</button>
            {roles.length > 1 && !confirm && (
              <button type="button" className={styles.button} onClick={() => setConfirm(true)}><PiTrash aria-hidden /> Remove role</button>
            )}
          </div>
          {confirm && roles.length > 1 && (
            <div className={styles.stack}>
              <p>Remove {name} and its assignments?</p>
              {referenced.length > 0 && <p className={styles.warning}>Choose another role to vouch for {referenced.map(r => r.name).join(', ')} before removing this one.</p>}
              {soleGroups.length > 0 && <p className={styles.warning}>Keep this role to avoid leaving {soleGroups.map(group => group.name).join(', ')} without any roles.</p>}
              <div className={styles.row}>
                {!referenced.length && !soleGroups.length && <button type="button" className={styles.primary} onClick={onRemove}>Yes, remove role</button>}
                <button type="button" className={styles.button} onClick={() => setConfirm(false)}>Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  )
}
