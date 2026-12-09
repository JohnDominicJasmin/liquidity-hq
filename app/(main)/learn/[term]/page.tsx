import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LearnTerm from '@/components/LearnTerm';
import StructuredData from '@/components/StructuredData';
import { GLOSSARY_FLAT } from '@/lib/glossary';
import { glossaryTermGraph, glossaryTermBreadcrumbGraph } from '@/lib/structuredData';
import { termPageDescription, termPageTitle } from '@/lib/termSeo';
import { OG_IMAGES } from '@/lib/seo';

/* One page per glossary term (#1185 SEO backlog): its own address, title, description and canonical, so a search for "what is funding rate" can land on the term rather than on the whole glossary.
   Only the terms the glossary shows get a page (`GLOSSARY_FLAT`, which follows the performance-stats flag); any other address is a 404. */
export const dynamicParams = false;

type Params = { term: string };

export function generateStaticParams(): Params[] {
  return GLOSSARY_FLAT.map((e) => ({ term: e.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { term } = await params;
  const entry = GLOSSARY_FLAT.find((e) => e.slug === term);
  if (!entry) return {};
  const title = termPageTitle(entry.term);
  const description = termPageDescription(entry.definition);
  return {
    title,
    description,
    /* SELF-REFERENCING, like every other public page (#1740): one canonical per page, never inherited. */
    alternates: { canonical: `/learn/${entry.slug}` },
    /* A local openGraph object REPLACES the root's, so the share image is named here again (lib/seo.ts). */
    openGraph: { title, description, images: OG_IMAGES },
  };
}

export default async function LearnTermPage({ params }: { params: Promise<Params> }) {
  const { term } = await params;
  const entry = GLOSSARY_FLAT.find((e) => e.slug === term);
  const graph = entry ? glossaryTermGraph(entry.slug) : null;
  if (!entry || !graph) notFound();
  return (
    <>
      <StructuredData graph={graph} />
      <StructuredData graph={glossaryTermBreadcrumbGraph(entry.term, entry.slug)} />
      <LearnTerm slug={entry.slug} />
    </>
  );
}
