import React from 'react';
import styles from '@/components/marketing/docs/Guides.module.css';

export default function DocsHero({ total, query, setQuery, input }) {
  const label = total === 1 ? "Search 1 guide" : `Search all ${total} guides`;
  return (
    <header id="docs-hero" className={styles.header}>
      <h1 id="docs-hero-heading">Poa field guide</h1>
      <div role="search" className={styles.search}>
        <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="10" cy="10" r="7" /><path d="M15 15L22 22" />
        </svg>
        <input ref={input} type="search" aria-label={label} placeholder={label}
          value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape') setQuery(''); }} />
        {query && <button type="button" aria-label="Clear search" onClick={() => {
          setQuery('');
          input.current.focus();
        }}>×</button>}
      </div>
    </header>
  );
}
