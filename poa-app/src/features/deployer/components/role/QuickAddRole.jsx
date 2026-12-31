import React, { useId, useState } from 'react'
import { PiPlus } from 'react-icons/pi'
import { roleNameError } from '@/features/deployer/validation/schemas'
import styles from '@/features/deployer/components/role/Team.module.css'

export function QuickAddRole({ roles, onAdd }) {
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const errorId = useId()
  const error = name && roleNameError(name, roles)
  function reset() {
    setAdding(false)
    setName('')
  }

  if (!adding) return (
    <button type="button" className={styles.button} onClick={() => setAdding(true)}>
      <PiPlus aria-hidden /> Add another role
    </button>
  )

  return (
    <form className={styles.card} onSubmit={event => {
      event.preventDefault()
      if (!name || error) return
      onAdd(name.trim())
      reset()
    }} onKeyDown={event => { if (event.key === 'Escape') reset() }}>
      <label className={styles.field}>New role name
        <input autoFocus required maxLength={32} value={name} onChange={event => setName(event.target.value)}
          aria-invalid={!!error} aria-describedby={error ? errorId : undefined} placeholder="Volunteer" />
      </label>
      {error && <p id={errorId} role="status" className={styles.warning}>{error}</p>}
      <div className={styles.row}>
        <button type="submit" className={styles.primary} disabled={!name || !!error}>Add role</button>
        <button type="button" className={styles.button} onClick={reset}>Cancel</button>
      </div>
    </form>
  )
}
