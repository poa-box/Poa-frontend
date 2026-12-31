import React from 'react';
import s from './Tools.module.css';

export default function ToolToggle({ title, heading, hint, icon: Icon, enabled, onChange }) {
  const hintId = React.useId();
  return (
    <div className={s.option}>
      <Icon aria-hidden="true" />
      <div>
        {heading ? <h2>{heading}</h2> : <strong>{title}</strong>}
        <small id={hintId}>{hint}</small>
      </div>
      <span className={s.status} aria-hidden="true">{enabled ? 'On' : 'Off'}</span>
      <input type="checkbox" checked={!!enabled} aria-label={title || heading} aria-describedby={hintId}
        onChange={event => onChange(event.target.checked)} />
    </div>
  );
}
