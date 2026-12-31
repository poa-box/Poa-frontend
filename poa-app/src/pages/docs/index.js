import { getSortedPostsData } from '@/util/posts';
import { getDocsCollectionSchema } from '@/lib/docs.mjs';
import SEOHead from '@/components/common/SEOHead';

import { MarketingRoot } from '@/components/marketing/primitives';
import MarketingNav from '@/components/marketing/chrome/MarketingNav';
import MarketingFooter from '@/components/marketing/chrome/MarketingFooter';
import { DocsIndex } from '@/components/marketing/docs';

export default function DocsHub({ allPostsData }) {
  return (
    <>
      <SEOHead
        title="Poa docs | Shared ownership, voting, and revenue"
        description="Learn how Poa connects contribution with ownership, voting, and revenue sharing. Create your organization, choose its rules, and explore features and examples."
        path="/docs"
        jsonLd={getDocsCollectionSchema(allPostsData)}
      />

      <MarketingRoot className="pa-docs">
        <a href="#docs-main" className="pa-skip">
          Skip to content
        </a>

        <MarketingNav />

        <main id="docs-main">
          <DocsIndex allPostsData={allPostsData} />
        </main>

        <MarketingFooter />
      </MarketingRoot>
    </>
  );
}

export async function getStaticProps() {
  const allPostsData = getSortedPostsData();
  return {
    props: {
      allPostsData,
    },
  };
}
