import React from 'react'
import { Select } from '@chakra-ui/react'
import { joiningRule } from '@/features/deployer/utils/recommendationExplanations'
import styles from '@/features/deployer/components/role/Team.module.css'

export const membershipMethod = role => role.vouching?.enabled ? 'vouching' : role.open ? 'open' : 'governance'

export function changeMembershipMethod(role, method) {
  const enabled = method === 'vouching'
  return {
    ...role,
    open: method === 'open',
    vouching: {
      ...role.vouching,
      enabled,
      quorum: enabled ? role.vouching?.quorum || 1 : role.vouching?.quorum ?? 0,
      voucherRoleIndex: role.vouching?.voucherRoleIndex ?? 0,
    },
  }
}

export function membershipSummary(role, roles) {
  return joiningRule(role, roles)
}

export default function NativeMembershipFields({ role, roles, onChange }) {
  const update = updates => onChange({ ...role, vouching: { ...role.vouching, ...updates } })
  return (
    <div className={styles.stack}>
      <label className={styles.field}>How do new members join?
        <Select aria-label="Membership rule" value={membershipMethod(role)}
          onChange={event => onChange(changeMembershipMethod(role, event.target.value))}>
          <option value="open">Anyone can claim</option>
          <option value="vouching">Needs member vouches</option>
          <option value="governance">Granted through governance</option>
        </Select>
      </label>
      {role.vouching?.enabled && (
        <div className={styles.columns}>
          <label className={styles.field}>Required vouches
            <input type="number" min={1} max={100} inputMode="numeric"
              value={role.vouching.quorum}
              onChange={event => update({ quorum: event.target.value === '' ? '' : Math.min(100, Math.max(1, Math.trunc(Number(event.target.value)))) })}
              onBlur={() => { if (!role.vouching.quorum) update({ quorum: 1 }) }} />
          </label>
          <label className={styles.field}>Members who can vouch
            <Select value={role.vouching.voucherRoleIndex} aria-label="Members who can vouch"
              onChange={event => update({ voucherRoleIndex: Number(event.target.value) })}>
              {roles.map((candidate, index) => <option key={candidate.id || index} value={index}>{candidate.name || `Role ${index + 1}`}</option>)}
            </Select>
          </label>
        </div>
      )}
      {membershipMethod(role) === 'governance' && <p>Members vote on proposals to grant this role.</p>}
    </div>
  )
}
