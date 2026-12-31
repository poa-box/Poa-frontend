import React, { useState } from 'react';
import { Modal, ModalOverlay, ModalContent, ModalBody, ModalCloseButton, ModalHeader } from '@chakra-ui/react';
import { PiLock, PiLockOpen, PiPlus } from 'react-icons/pi';
import { createDefaultVotingClass } from '@/features/deployer/context/deployerReducer';
import { isEqual, redistribute, weightBounds } from './votingWeights';
import VotingClassForm from './VotingClassForm';
import s from '@/features/deployer/steps/DecisionSettings.module.css';

function ClassSummary({ row, index, tokenLabel }) {
  return <>
    <div className={s.row}>
      <strong>{index + 1}. {isEqual(row) ? 'Equal voice' : `Contribution · ${tokenLabel}`}</strong>
      <strong>{row.slicePct}%{row.locked && ' · Locked'}</strong>
    </div>
    {!isEqual(row) && <p>
      {row.quadratic ? 'Square root of balance' : 'Full balance'}
      {' · '}{Number(row.minBalance) ? `Minimum ${row.minBalance} ${tokenLabel}` : 'Any positive balance counts'}
    </p>}
  </>;
}

export function CustomRules({ classes, tokenLabel }) {
  return (
    <div className={s.line}>
      <h3><strong>Your custom rules</strong></h3>
      <p>All rules apply to the same voters. Edit them in Advanced.</p>
      {classes.map((row, index) => (
        <div className={s.line} key={row.id}>
          <ClassSummary row={row} index={index} tokenLabel={tokenLabel} />
        </div>
      ))}
    </div>
  );
}

export function ClassEditor({ classes, commit, tokenLabel }) {
  const [edit, setEdit] = useState(null);
  const [remove, setRemove] = useState(null);
  const close = () => { setEdit(null); setRemove(null); };
  const count = classes.length;
  const [min, max] = weightBounds(classes, count);
  const add = () => setEdit({
    index: count,
    row: createDefaultVotingClass(Math.max(min, Math.min(max, Math.round(100 / (count + 1))))),
  });
  const save = (index, row) => {
    const next = [...classes];
    next[index] = row;
    commit(redistribute(next, index));
    close();
  };
  const preset = first => {
    const rest = 100 - first;
    const n = count - (first ? 1 : 0);
    commit(classes.map((row, i) => ({
      ...row, locked: false,
      slicePct: first && !i ? first : Math.floor(rest / n) + Number((first ? i - 1 : i) < rest % n),
    })));
  };

  return (
    <>
      <p>Each class counts the same ballots. Unlocked weights adjust to total 100%.</p>
      {classes.map((row, index) => {
        const [low, high] = weightBounds(classes, index);
        const canDelete = !row.locked && classes.some((other, i) => i !== index && !other.locked);
        return (
          <div className={s.line} key={row.id}>
            <ClassSummary row={row} index={index} tokenLabel={tokenLabel} />
            <input type="range" className={s.range} aria-label={`Class ${index + 1} weight`}
              min={low === high ? 0 : low} max={high} disabled={low === high} value={row.slicePct}
              onChange={e => save(index, { ...row, slicePct: Number(e.target.value) })} />
            <div className={s.actions}>
              <button type="button" className={s.button} aria-label={`Edit class ${index + 1}`} onClick={() => setEdit({ row, index })}>Edit</button>
              <button type="button" className={s.button} aria-label={`${row.locked ? 'Unlock' : 'Lock'} class ${index + 1} weight`} onClick={() => commit(classes.map((item, i) =>
                i === index ? { ...item, locked: !item.locked } : item))}>
                {row.locked ? <><PiLock /> Unlock</> : <><PiLockOpen /> Lock</>}
              </button>
              {count > 1 && <button type="button" className={s.button} aria-label={`Remove class ${index + 1}`} disabled={!canDelete} onClick={() => setRemove(index)}>Remove</button>}
            </div>
          </div>
        );
      })}
      <div className={`${s.actions} ${s.line}`}>
        <button type="button" className={`${s.button} ${s.primary}`} onClick={add} disabled={count >= 8 || max < 1}>
          <PiPlus /> Add class
        </button>
        {count > 1 && <>
          <button type="button" className={s.button} onClick={() => preset(0)}>Split evenly</button>
          <button type="button" className={s.button} onClick={() => preset(60)}>First class gets 60%</button>
        </>}
      </div>
      {classes.some(row => row.locked) && <p>Unlock a weight to redistribute it. Presets reset all locks.</p>}
      <Modal isOpen={!!edit || remove !== null} onClose={close}>
        <ModalOverlay />
        <ModalContent className={s.dialog} bg="white" color="#171721" maxW="min(460px, 94vw)" border="1.5px solid #171721" borderRadius="16px">
          <ModalHeader>{edit ? edit.index === count ? 'Add class' : 'Edit class' : 'Remove class?'}</ModalHeader>
          <ModalCloseButton />
          <ModalBody pb={6}>
            {edit && <VotingClassForm votingClass={edit.row} isNew={edit.index === count}
              bounds={weightBounds(classes, edit.index)} onCancel={close} onSave={row => save(edit.index, row)} />}
            {remove !== null && <div className={s.stack}>
              <p>The other unlocked classes will share this weight.</p>
              <div className={s.row}>
                <button type="button" className={s.button} onClick={close}>Cancel</button>
                <button type="button" className={`${s.button} ${s.primary}`} onClick={() => {
                  commit(redistribute(classes.filter((_, i) => i !== remove)));
                  close();
                }}>Remove class</button>
              </div>
            </div>}
          </ModalBody>
        </ModalContent>
      </Modal>
    </>
  );
}
