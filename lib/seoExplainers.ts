import type { LabelKey } from '@/lib/labelKeys';
import DEFAULT_EN_LABELS from '@/lib/labelDefaults.en.json';
import { EXPLAINERS, type ExplainerTopic } from './seoTopics.ts';

/* A SERVER-RENDERED EXPLAINER AND ITS FAQ (SEO strategic item 1, PM 2026-11-20). The block is plain text through labels with English defaults, so the server HTML a crawler reads carries the English copy and a visitor in another language gets the translated rows once they exist. The FAQPage JSON-LD is built here from the SAME English defaults, so the structured data and the visible text cannot disagree. Facts only about what the page shows; no claim of accuracy. */
export { EXPLAINERS, type ExplainerTopic };

const en = DEFAULT_EN_LABELS as Record<string, string>;

/** FAQPage structured data for a topic, from the English defaults. `<` is escaped so the string is safe inside a script tag. */
export function faqJsonLd(topic: ExplainerTopic): string {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: EXPLAINERS[topic].faq.map(({ q, a }) => ({
      '@type': 'Question', name: en[q],
      acceptedAnswer: { '@type': 'Answer', text: en[a] },
    })),
  };
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
