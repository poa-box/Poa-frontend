import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Image from 'next/image';
import { DOCS_SECTIONS } from '@/components/marketing/docsCopy';
import DocsHero from '@/components/marketing/docs/DocsHero';
import GuideRail from '@/components/marketing/docs/GuideRail';
import styles from '@/components/marketing/docs/Guides.module.css';

export function filterGuides(groups, query, topic) {
  const term = query.trim().toLowerCase();
  return groups.filter(group => !topic || group.no === topic).map(group => ({
    ...group,
    entries: group.entries.filter(entry =>
      [entry.title, entry.blurb, entry.id, entry.articleTitle, group.heading].join(' ').toLowerCase().includes(term)),
  })).filter(group => group.entries.length);
}

export default function DocsIndex({ allPostsData = [] }) {
  const input = useRef(null);
  const router = useRouter();
  const [search, setSearch] = useState(null);
  const saved = typeof router.query.q === 'string' ? router.query.q : '';
  const query = search ?? saved;
  const topic = DOCS_SECTIONS.find(group => group.no === router.query.topic)?.no || '';

  // Back from a guide should return to the same results. Keep typing local
  // and update the current history entry only after a pause.
  const setFilters = useCallback((q, section) => {
    const next = { ...router.query };
    if (q) next.q = q;
    else delete next.q;
    if (section) next.topic = section;
    else delete next.topic;
    router.replace({ pathname: '/docs', query: next }, undefined, { shallow: true, scroll: false });
  }, [router]);

  useEffect(() => {
    if (search == null || !router.isReady) return;
    if (search === saved) { setSearch(null); return; }
    const timeout = setTimeout(() => setFilters(search, topic), 180);
    return () => clearTimeout(timeout);
  }, [search, saved, topic, router.isReady, setFilters]);
  const published = new Map(allPostsData.map(post => [post.id, post.title]));
  const groups = DOCS_SECTIONS.map(group => ({
    ...group,
    heading: group.topic,
    entries: group.entries.filter(entry => published.has(entry.id))
      .map(entry => ({ ...entry, articleTitle: published.get(entry.id) })),
  })).filter(group => group.entries.length);
  const results = filterGuides(groups, query, topic);
  const count = results.reduce((sum, group) => sum + group.entries.length, 0);

  return (
    <div className={`pa-shell ${styles.directory}`}>
      <DocsHero input={input} total={published.size} query={query} setQuery={setSearch} />
      <div className={styles.body}>
        <GuideRail id="topics" label="Guide topics" summary={groups.find(group => group.no === topic)?.heading || 'All topics'}>
          {close => [{ no: '', heading: 'All guides' }, ...groups].map(group => (
            <button key={group.no} type="button" aria-pressed={topic === group.no}
              onClick={() => { setFilters(query, group.no); close(); }}>
              {group.heading}{topic === group.no && <span aria-hidden="true">→</span>}
            </button>
          ))}
        </GuideRail>
        <div>
          {!topic && !query && published.has('what-is-poa') && (
            <Link prefetch={false} className={styles.intro} href="/docs/what-is-poa/">
              <span><strong>New to Poa?</strong>Start with a short introduction →</span>
              <Image src="/images/poa-graduate.webp" alt="" width={240} height={240} priority />
            </Link>
          )}
          <p className={styles.count} role="status">{count} {count === 1 ? 'guide' : 'guides'}</p>
          {results.map(group => (
            <section key={group.no}>
              <h2 id={`docs-sec-${group.no}`}>{group.heading}</h2>
              {group.entries.map(entry => (
                <Link prefetch={false} className={styles.row} href={`/docs/${entry.id}/`} key={entry.id}>
                  <span><strong>{entry.title}</strong>{entry.blurb}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              ))}
            </section>
          ))}
          {!count && <div>
            <h2>No matches</h2>
            <p>Try a shorter search or include all topics.</p>
            <button className="pa-text-link" type="button" onClick={() => {
              setSearch('');
              setFilters('', '');
              input.current.focus();
            }}>Show all guides</button>
          </div>}
        </div>
      </div>
    </div>
  );
}
