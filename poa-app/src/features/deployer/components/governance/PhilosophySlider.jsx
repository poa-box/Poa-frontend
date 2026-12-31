import React from 'react';
import { PiHandHeart, PiUsersThree } from 'react-icons/pi';
import { DEFAULT_TOKEN_LABEL } from '@/util/tokenLabel';
import s from '@/features/deployer/steps/DecisionSettings.module.css';

export function getZone(value) {
  return value <= 30 ? 'contribution' : value >= 71 ? 'equal' : 'balanced';
}

export function getZoneInfo(value) {
  return {
    contribution: { label: 'Contribution', color: 'blue', implication: 'Balances carry more weight.' },
    equal: { label: 'Equal voice', color: 'green', implication: 'Membership carries more weight.' },
    balanced: { label: 'Balanced', color: 'blue', implication: 'Both membership and balances count.' },
  }[getZone(value)];
}

export function PhilosophySlider({ value, onChange, sliderRef, isDisabled = false, tokenLabel = DEFAULT_TOKEN_LABEL }) {
  return (
    <>
      <div className={s.split}>
        <div>
          <strong><PiUsersThree aria-hidden />{value}%</strong>
          <b>Equal voice</b>
          <p>{value === 100 ? 'Every eligible voter has the same say.'
            : value ? 'Shared equally by everyone who votes.' : 'Membership alone gives no weight.'}</p>
        </div>
        <div>
          <strong><PiHandHeart aria-hidden />{100 - value}%</strong>
          <b>Contribution</b>
          <p>{value === 100 ? `${tokenLabel} don’t affect the result.`
            : `Based on earned ${tokenLabel} held just before voting opens.`}</p>
        </div>
      </div>
      <div className={s.track} style={{ '--equal': value + '%' }}>
        {!isDisabled && <input ref={sliderRef} className={s.mix} type="range" min="0" max="100"
          value={value} aria-label="Equal voice weight"
          aria-valuetext={`${value}% equal voice, ${100 - value}% contribution`}
          onChange={event => onChange(Number(event.target.value))} />}
      </div>
    </>
  );
}

export default PhilosophySlider;
