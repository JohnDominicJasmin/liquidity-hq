import type { Metadata } from 'next';
import SeoExplainer from '@/components/SeoExplainer';
import { faqJsonLd } from '@/lib/seoExplainers';

export const metadata: Metadata = {
  title: 'Crypto Correlation: Which Coins Move Together',
  description:
    'Pick a coin and see which coins have moved with it over 24 hours, 7 days or 30 days, the most and least alike, and every pair of the major coins at once.',
  /* #1740: a SELF-REFERENCING canonical. Deliberately not set on the root layout, where it would be
     INHERITED by every page that does not define its own - so each of those would declare itself to
     be `/`, which is worse than having no canonical at all. One per page, or none. */
  alternates: { canonical: '/correlation' },
};

/* A SERVER-RENDERED EXPLAINER AND FAQPage DATA UNDER THE PAGE (search, PM 2026-12-10): the layout is a server component, so the text is in the HTML a crawler reads; the page itself is unchanged. */
export default function CorrelationLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <SeoExplainer topic="correlation" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: faqJsonLd('correlation') }} />
    </>
  );
}
