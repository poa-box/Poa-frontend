import React, { useRef, useState } from 'react';
import styles from '@/components/marketing/docs/Guides.module.css';

export default function GuideRail({ id, label, summary, children }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  function close() {
    if (open) {
      setOpen(false);
      if (toggle.current.offsetWidth) toggle.current.focus();
    }
  }

  return (
    <nav className={styles.rail} aria-label={label} onKeyDown={event => {
      if (event.key === 'Escape') close();
    }}>
      <button type="button" className={styles.toggle} ref={toggle} aria-expanded={open}
        aria-controls={id} onClick={() => setOpen(!open)}>
        {summary}<span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      <div id={id} className={styles.options} data-open={open}>
        {children(close)}
      </div>
    </nav>
  );
}
