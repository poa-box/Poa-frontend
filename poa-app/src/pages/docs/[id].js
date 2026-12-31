import { getPostData, getAllPostIds, getRelatedPosts, getPostNavigation } from '@/util/posts';
import { getDocsArticleSchema, getDocsRedirect, getDocsEntries } from '@/lib/docs.mjs';
import DocsRedirect from '@/components/marketing/docs/DocsRedirect';
import SEOHead from '@/components/common/SEOHead';

import { MarketingRoot } from '@/components/marketing/primitives';
import MarketingNav from '@/components/marketing/chrome/MarketingNav';
import MarketingFooter from '@/components/marketing/chrome/MarketingFooter';
import { DocsArticle } from '@/components/marketing/docs';

export default function DocsPost({ postData, navigationData, relatedPosts, redirect }) {
  if (redirect) return <DocsRedirect {...redirect} />;

  return (
    <>
      <SEOHead
        title={`${postData.title} | Poa docs`}
        description={postData.description}
        path={`/docs/${postData.id}`}
        ogType="article"
        markdownPath={`/docs/${postData.id}.md`}
        publishedTime={postData.date}
        modifiedTime={postData.updated}
        jsonLd={getDocsArticleSchema(postData)}
      />

      <MarketingRoot className="pa-docs">
        <a href="#docs-article-main" className="pa-skip">
          Skip to content
        </a>

        <MarketingNav />

        <main id="docs-article-main">
          <DocsArticle
            postData={postData}
            navigationData={navigationData}
            relatedPosts={relatedPosts}
          />
        </main>

        <MarketingFooter />
      </MarketingRoot>
    </>
  );
}

export async function getStaticPaths() {
  const paths = getAllPostIds({ includeRedirects: true });
  return {
    paths,
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const target = getDocsRedirect(`/docs/${params.id}/`);
  if (target) {
    const entry = getDocsEntries().find(item => target === `/docs/${item.id}/`);
    return { props: { redirect: { target, title: entry?.title || 'Poa docs' } } };
  }
  const postData = await getPostData(params.id);
  const navigationData = getPostNavigation(params.id);

  // Related posts, same category first, then fall back to others. Strips
  // any fields Next.js can't serialize and excludes the current post.
  const relatedPosts = getRelatedPosts(params.id, 3)
    .map((p) => ({
      id: p.id,
      title: p.title || p.id,
      description: p.description || null,
      category: p.category || 'Documentation',
    }));

  return {
    props: {
      postData,
      navigationData,
      relatedPosts,
    },
  };
}
