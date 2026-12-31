import React, { useState } from 'react';
import { useDeployer, VOTING_STRATEGY } from '@/features/deployer/context/DeployerContext';
import { votingClassSchema } from '@/features/deployer/validation/schemas';
import { resolveTokenLabel } from '@/util/tokenLabel';
import { isEqual } from './votingWeights';
import s from '@/features/deployer/steps/DecisionSettings.module.css';

export function VotingClassForm({ votingClass, onSave, onCancel, isNew, otherClassesTotal = 0, bounds }) {
  const { state } = useDeployer();
  const [draft, setDraft] = useState(votingClass);
  const [min, max] = bounds || [1, 100 - otherClassesTotal];
  const tokenLabel = resolveTokenLabel({ useTokenSymbol: state.organization.useTokenSymbol, symbol: state.organization.tokenSymbol });
  const change = patch => setDraft(prev => ({ ...prev, ...patch }));
  const valid = votingClassSchema.safeParse(draft).success && draft.slicePct >= min && draft.slicePct <= max;
  return (
    <form className={s.stack} onSubmit={e => { e.preventDefault(); if (valid) onSave(draft); }}>
      <p>Applies to all proposal voters.</p>
      <label className={s.field}>
        <span>Count by</span>
        <select className={s.control} value={draft.strategy} onChange={e => {
          const strategy = Number(e.target.value);
          change({ strategy, ...(strategy === VOTING_STRATEGY.DIRECT ? { quadratic: false, minBalance: 0 } : {}) });
        }}>
          <option value={VOTING_STRATEGY.DIRECT}>Equal voice</option>
          <option value={VOTING_STRATEGY.ERC20_BAL}>Contribution ({tokenLabel})</option>
        </select>
      </label>
      <label className={s.field}>
        <span>Weight (%)</span>
        <input className={s.control} type="number" disabled={min === max} min={min} max={max}
          value={draft.slicePct} onChange={e => change({ slicePct: e.target.value === '' ? '' : Number(e.target.value) })} />
      </label>
      <p>{min === max ? 'This weight is fixed.' : `Choose ${min}–${max}%. Other unlocked weights adjust to total 100%.`}</p>
      {!isEqual(draft) && <>
        <label className={s.field}>
          <span>Minimum balance ({tokenLabel})</span>
          <input className={s.control} inputMode="decimal" value={draft.minBalance}
            onChange={e => change({ minBalance: e.target.value })} />
        </label>
        <p>At zero, any positive balance counts.</p>
        <label className={s.check}>
          <input type="checkbox" checked={draft.quadratic} onChange={e => change({ quadratic: e.target.checked })} />
          Use square roots (quadratic voting)
        </label>
        <p>Square roots soften the influence of large balances. With 100 {tokenLabel} you have {draft.quadratic ? 'twice' : 'four times'} the weight of someone with 25 {tokenLabel}.</p>
      </>}
      {!valid && <p className={s.warning} role="alert">Check the whole percentage and enter a nonnegative balance with up to 18 decimal places.</p>}
      <div className={s.row}>
        <button className={s.button} type="button" onClick={onCancel}>Cancel</button>
        <button className={`${s.button} ${s.primary}`} type="submit" disabled={!valid}>{isNew ? 'Add class' : 'Save changes'}</button>
      </div>
    </form>
  );
}

export default VotingClassForm;
