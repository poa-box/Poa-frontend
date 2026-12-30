import React from 'react';
import styles from '@/components/shared/PageRecovery.module.css';

// Use document links so recovery still works if the app router failed to load.
/* eslint-disable @next/next/no-html-link-for-pages */
export default function PageRecovery({ statusCode }) {
  const missing = statusCode === 404;
  return (
    <main className={styles.page}>
      <h1>{missing ? 'Page not found' : 'We couldn’t load this page'}</h1>
      <p>
        {statusCode ? `Error ${statusCode}. ` : null}
        {missing ? 'Check the address or browse organizations.' : 'If this keeps happening, come back later.'}
      </p>
      <nav aria-label="Page recovery">
        {missing ? (
          <a href="/explore/">Browse organizations</a>
        ) : (
          // An empty relative URL keeps the current path and query, even without JavaScript.
          <a href="">Try again</a>
        )}
        <a href="/">Poa home</a>
        <a href="/docs/">Docs</a>
      </nav>
    </main>
  );
}
