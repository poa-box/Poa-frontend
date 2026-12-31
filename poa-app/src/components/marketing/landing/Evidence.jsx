import React, { useId, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import styles from './Evidence.module.css';

export default function Evidence({ label, title, shot, href, linkLabel, children }) {
  const id = useId();
  const dialog = useRef(null);
  const [loaded, setLoaded] = useState(false);

  function open(event) {
    // Give the native dialog a return target even on pointer clicks in Safari.
    event.currentTarget.focus({ preventScroll: true });
    setLoaded(true);
    dialog.current.showModal();
    dialog.current.scrollTop = 0;
  }

  return (
    <>
      <button type="button" className={`pa-text-link ${styles.link}`} onClick={open} aria-haspopup="dialog">
        {label} <span aria-hidden>{shot ? '→' : '+'}</span>
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby={id}
        onClick={e => { if (e.target === e.currentTarget) dialog.current.close(); }}
      >
        <div className={styles.inside}>
          <button type="button" className={styles.close} aria-label="Close" onClick={() => dialog.current.close()}>×</button>
          <h2 id={id}>{title}</h2>
          {typeof children === 'string' ? <p>{children}</p> : children}
          {shot && (
            <figure>
              {loaded && <Image src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} />}
              <figcaption>From the archive · {shot.caption}</figcaption>
            </figure>
          )}
          {href && <Link prefetch={false} href={href} className="pa-text-link" onClick={() => dialog.current.close()}>{linkLabel} →</Link>}
        </div>
      </dialog>
    </>
  );
}
