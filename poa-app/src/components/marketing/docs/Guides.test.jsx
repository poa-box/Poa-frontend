import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import DocsIndex, { filterGuides } from '@/components/marketing/docs/DocsIndex';
import DocsArticle from '@/components/marketing/docs/DocsArticle';
import { getSortedPostsData, getPostData, getPostNavigation, getRelatedPosts } from '@/util/posts';

const router = vi.hoisted(() => ({ query: {} }));
vi.mock('next/router', () => ({ useRouter: () => router }));

describe('Poa field guide', () => {
  it('restores a search and topic when returning from a guide', () => {
    router.query = { q: 'vote', topic: '04' };
    try {
      const html = renderToStaticMarkup(<DocsIndex allPostsData={getSortedPostsData()} />);
      expect(html).toContain('value="vote"');
      expect(html).toContain('href="/docs/hybridVoting"');
      expect(html).not.toContain('id="docs-sec-01"');
    } finally { router.query = {}; }
  });
  it('links published articles and retains section anchors', () => {
    const posts = getSortedPostsData();
    const html = renderToStaticMarkup(<DocsIndex allPostsData={posts} />);
    expect(html).toContain(`Search all ${posts.length} guides`);
    expect(html).toContain('id="docs-sec-01"');
    expect(html).toContain('aria-controls="topics"');
    for (const post of posts) expect(html).toContain(`href="/docs/${post.id}"`);
    const partial = renderToStaticMarkup(<DocsIndex allPostsData={[{ id: 'join' }]} />);
    expect(partial).not.toContain('/docs/what-is-poa');
  });

  it('combines topic and trimmed search across article and listing fields', () => {
    const groups = [
      { no: '01', heading: 'The basics', entries: [{ id: 'join', title: 'Join us', articleTitle: 'Become a member', blurb: 'Find a group' }] },
      { no: '02', heading: 'Examples', entries: [{ id: 'create', title: 'Create a group' }] },
    ];
    for (const term of [' BASICs ', 'join', 'member', 'group']) {
      expect(filterGuides(groups, term, '01')).toEqual([groups[0]]);
    }
    expect(filterGuides(groups, 'join', '02')).toEqual([]);
    expect(filterGuides(groups, 'unknown', '')).toEqual([]);
    expect(filterGuides(groups, '', '')).toEqual(groups);
  });

  it('renders the authored article, anchors, date and navigation', async () => {
    const id = 'contribution-and-ownership';
    const post = await getPostData(id);
    const nav = getPostNavigation(id);
    const related = getRelatedPosts(id, 3);
    const html = renderToStaticMarkup(<DocsArticle postData={post} navigationData={nav} relatedPosts={related} />);
    expect(html).toContain(post.contentHtml);
    expect(html).toContain(`dateTime="${post.updated}"`);
    expect(html).toContain(`href="/docs/${id}.md"`);
    for (const heading of post.headings.filter(h => h.level === 2)) {
      expect(html).toContain(`href="#${heading.slug}"`);
      expect(html).toContain(`id="${heading.slug}"`);
    }
    for (const link of [nav.prev, nav.next, ...related]) expect(html).toContain(`href="/docs/${link.id}"`);
  });
});
