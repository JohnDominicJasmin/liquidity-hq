import type { Metadata } from 'next';
import SeoExplainer from '@/components/SeoExplainer';
import { faqJsonLd } from '@/lib/seoExplainers';

export const metadata: Metadata = {
  title: 'Economic Calendar for Crypto Traders',
  description:
    'The macro releases that move crypto - CPI, FOMC, jobs and rate decisions - with release times, previous figures and what is scheduled next.',
  /* #1740: a SELF-REFERENCING canonical. Deliberately not set on the root layout, where it would be
     INHERITED by every page that does not define its own - so each of those would declare itself to
     be `/`, which is worse than having no canonical at all. One per page, or none. */
  alternates: { canonical: '/econ-calendar' },
};

/* A SERVER-RENDERED EXPLAINER AND FAQPage DATA UNDER THE PAGE (SEO strategic item 1, PM 2026-11-20): the layout is a server component, so the text is in the HTML a crawler reads; the page itself is unchanged. */
export default function EconCalendarLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* The page's own content is drawn after the scripts run (the data arrives, or the calculator mounts), and it used to push the explainer below it off the screen
          (QA #115, #1185: CLS 0.59 on /calc, 0.55 on /econ-calendar on a phone). The page area is held at one screen high, so the explainer starts below the first screen and
          nothing visible moves when the content arrives. */}
      <div style={{ minHeight: '100svh' }}>{children}</div>
      <SeoExplainer topic="econ" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd('econ') }} />
    </>
  );
}
