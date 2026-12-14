import type { Metadata } from 'next';
import LearnContent from '@/components/LearnContent';
import StructuredData from '@/components/StructuredData';
import { glossaryGraph, breadcrumbGraph } from '@/lib/structuredData';
import { OG_IMAGES } from '@/lib/seo';

export const metadata: Metadata = {
  /* The root template appends ' - LiquidityHQ', so this renders as 59 characters. The old title rendered as 79 and was
     cut off in search results. Keep this part at 45 or fewer. */
  title: 'Crypto Trading Glossary - RSI, Funding & More',
  description: 'Plain-English definitions for the momentum, order-flow, sentiment, and risk-management terms crypto traders use every day - RSI, funding rate, open interest, CVD, liquidation, squeeze score, and more.',
  /* #1740: a SELF-REFERENCING canonical. Deliberately not set on the root layout, where it would be
     INHERITED by every page that does not define its own - so each of those would declare itself to
     be `/`, which is worse than having no canonical at all. One per page, or none. */
  alternates: { canonical: '/learn' },
  openGraph: {
    title: 'Crypto Trading Glossary - LiquidityHQ',
    description: 'Plain-English definitions for the terms crypto traders use every day.',
    /* #1740 item 3: a local openGraph object REPLACES the root layout's, it does not merge with it - so defining title and
       description here silently dropped the root's `images`, and this page has had no share picture since it shipped. The constant
       keeps the three definitions from drifting; the url has already been wrong once (#1633). */
    images: OG_IMAGES,
  },
};

/* The glossary's structured data lives here, not in a layout: a layout would also wrap every /learn/<term> page, which carries its own term and breadcrumb. */
export default function LearnPage() {
  return (
    <>
      <StructuredData graph={glossaryGraph()} />
      <StructuredData graph={breadcrumbGraph('Crypto Trading Glossary', '/learn')} />
      <LearnContent />
    </>
  );
}
