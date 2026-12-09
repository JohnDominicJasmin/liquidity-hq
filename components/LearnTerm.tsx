'use client';
import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { LEARN_CSS } from '@/components/LearnContent';
import { GLOSSARY, CATEGORY_TOOL } from '@/lib/glossary';
import { CATEGORY_LABEL_KEYS, ENTRY_LABEL_KEYS } from '@/lib/glossaryLabels';
import { TERM_APP_LINKS } from '@/lib/glossaryApps';
import { useLabels } from '@/lib/labels';

/* One glossary term on its own page (/learn/<term>), in the /learn page's own styles: the same wrapper, heading, definition text, pills and sign-up line. A client component still renders on
   the server with the English defaults, so the definition is in the HTML a crawler reads; a visitor's language swaps the words after load, as on /learn. */
export default function LearnTerm({ slug }: { slug: string }) {
  const { t } = useLabels();
  const { user } = useAuth();
  const cat = GLOSSARY.find(c => c.entries.some(e => e.slug === slug));
  const entry = cat?.entries.find(e => e.slug === slug);
  if (!cat || !entry) return null;
  const words = ENTRY_LABEL_KEYS[slug];
  const term = words ? t(words.term) : entry.term;
  const definition = words ? t(words.definition) : entry.definition;
  const catLabel = CATEGORY_LABEL_KEYS[cat.key] ? t(CATEGORY_LABEL_KEYS[cat.key]) : cat.label;
  const apps = TERM_APP_LINKS[slug] ?? (CATEGORY_TOOL[cat.key] ? [CATEGORY_TOOL[cat.key]] : []);
  const related = cat.entries.filter(e => e.slug !== slug);
  return (
    <div className="gl-wrap">
      <style>{LEARN_CSS}</style>
      <p className="gl-tool" style={{ marginTop: 0 }}>
        <Link href="/learn">{t('NAV_GLOSSARY')}</Link>
      </p>
      <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', margin: '14px 0 0' }}>{term}</h1>
      <p className="gl-sub">{catLabel}</p>
      <p style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.6, maxWidth: 680, margin: '18px 0 0' }}>{definition}</p>
      {apps.length > 0 && (
        <p className="gl-tool" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {apps.map(a => (
            <Link key={a.path} href={a.path}>{t('LEARN_CONTENT_CATEGORY_TOOL_LINK', { tool: t(a.labelKey) })}</Link>
          ))}
        </p>
      )}
      {related.length > 0 && (
        <nav className="gl-jump" aria-label={catLabel} style={{ marginTop: 22 }}>
          {related.map(e => {
            const k = ENTRY_LABEL_KEYS[e.slug];
            return <Link key={e.slug} href={`/learn/${e.slug}`}>{k ? t(k.term) : e.term}</Link>;
          })}
        </nav>
      )}
      {!user && (
        <div className="gl-cta">
          <span>{t('LEARN_CONTENT_CTA_HEADING')}</span>
          <Link href="/login?signup=1">{t('LEARN_CONTENT_CTA_BUTTON')}</Link>
        </div>
      )}
    </div>
  );
}
