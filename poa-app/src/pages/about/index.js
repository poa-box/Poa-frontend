import React from "react";
import SEOHead from "@/components/common/SEOHead";
import { getPoaAboutSchema, POA_ABOUT_DESCRIPTION } from "@/lib/seo.mjs";

import { MarketingRoot } from "@/components/marketing/primitives";
import MarketingNav from "@/components/marketing/chrome/MarketingNav";
import MarketingFooter from "@/components/marketing/chrome/MarketingFooter";
import About from "@/components/marketing/about";

export default function AboutPage() {
  return (
    <>
      <SEOHead
        title="About Poa: built by the people who own it"
        description={POA_ABOUT_DESCRIPTION}
        path="/about"
        keywords={[
          "about poa",
          "worker owned organization",
          "community ownership",
          "cooperative software",
          "revenue sharing",
          "group governance",
          "poa.box",
        ]}
        jsonLd={getPoaAboutSchema()}
      />

      <MarketingRoot className="pa-about">
        <a href="#about-main" className="pa-skip">
          Skip to content
        </a>

        <MarketingNav />

        <main id="about-main">
          <About />
        </main>

        <MarketingFooter />
      </MarketingRoot>
    </>
  );
}
