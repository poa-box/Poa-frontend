import GuideRail from '@/components/marketing/docs/GuideRail';
import styles from '@/components/marketing/docs/Guides.module.css';
import article from '@/components/marketing/docs/Article.module.css';
import React from 'react';
import NextLink from 'next/link';
import 'katex/dist/katex.min.css';
import { DOCS_ARTICLE } from '@/components/marketing/docsCopy';

// A quiet reader shell: authored dates, working section anchors, and a
// reading path shared with the docs index.

const C = DOCS_ARTICLE;

export default function DocsArticle({ postData, navigationData, relatedPosts }) {
  const { prev, next } = navigationData || { prev: null, next: null };
  const updated = postData.updated || postData.date;
  const isoDate = updated || null;
  const humanDate = updated
    ? new Date(updated).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : null;
  const sections = (postData.headings || []).filter(heading => heading.level === 2);
  const title = postData.title || postData.id;

  const markdown = <a className="pa-text-link" href={`/docs/${postData.id}.md`}>Read Markdown ↗</a>;

  return (
    <article className={`pa-shell ${styles.reading}`}>
      <header>
        <div className={styles.crumb}>
          <NextLink href={C.backHref} className="pa-text-link">← All guides</NextLink>
          <span>{postData.category || 'Docs'}
            {humanDate && <> · <time dateTime={isoDate}>{C.updatedPrefix} {humanDate}</time></>}
          </span>
        </div>
        <h1>{title}</h1>
      </header>
      <div className={styles.prose}>
        {sections.length ? (
          <GuideRail id="contents" label="On this page" summary="On this page">
            {close => <>
              <strong>On this page</strong>
              {sections.map(section => (
                <a key={section.slug} href={`#${section.slug}`} onClick={close}>{section.plainText}</a>
              ))}
              {markdown}
            </>}
          </GuideRail>
        ) : <aside>{markdown}</aside>}
        <div className={styles.column}>
          <div className={`${article.copy} pa-article article-content`}
            dangerouslySetInnerHTML={{ __html: postData.contentHtml }} />

          {relatedPosts?.length > 0 && (
            <section className={styles.related} aria-labelledby="pa-related-heading">
              <h2 id="pa-related-heading">{C.relatedHeading}</h2>
              {relatedPosts.map(post => (
                <NextLink key={post.id} href={`/docs/${post.id}/`}>{post.title} →</NextLink>
              ))}
            </section>
          )}
          <nav className={styles.siblings} aria-label="Previous and next">
            {prev && <NextLink href={`/docs/${prev.id}/`} rel="prev">
              <small>← {C.prevLabel}</small>{prev.title || prev.id}
            </NextLink>}
            {next && <NextLink href={`/docs/${next.id}/`} rel="next">
              <small>{C.nextLabel} →</small>{next.title || next.id}
            </NextLink>}
          </nav>
        </div>
      </div>
    </article>
  );
}
