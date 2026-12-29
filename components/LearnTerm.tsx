'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signInWallHref } from '@/lib/signInWall';
import { useAuth } from '@/components/AuthProvider';
import { LEARN_CSS } from '@/components/LearnContent';
import { GLOSSARY, CATEGORY_TOOL } from '@/lib/glossary';
import { CATEGORY_LABEL_KEYS, ENTRY_LABEL_KEYS } from '@/lib/glossaryLabels';
import { TERM_APP_LINKS } from '@/lib/glossaryApps';
import { useLabels } from '@/lib/labels';

/* One glossary term on its own page (/learn/<term>), in the /learn page's own styles: the same wrapper, heading, definition text, pills and sign-up line. A client component still renders on
   the server with the English defaults, so the definition is in the HTML a crawler reads; a visitor's language swaps the words after load, as on /learn. */
/* Plain text and links in the body font: a short line each for where the term is seen and for related terms, no buttons or pills. */
const LINE = { fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.7, maxWidth: 680, margin: '16px 0 0' } as const;
const LINK = { color: 'var(--accent)', textDecoration: 'underline' } as const;

export default function LearnTerm({ slug }: { slug: string }) {
  const pathname = usePathname();   // sign-up comes back to the page being read (PM, item M)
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
      <p style={{ margin: 0, fontSize: 'var(--fs-body)' }}>
        <Link href="/learn" style={LINK}>{t('NAV_GLOSSARY')}</Link>
      </p>
      <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, color: 'var(--txt)', margin: '14px 0 0' }}>{term}</h1>
      <p className="gl-sub">{catLabel}</p>
      <p style={{ fontSize: 'var(--fs-body)', color: 'var(--txt2)', lineHeight: 1.6, maxWidth: 680, margin: '18px 0 0' }}>{definition}</p>
      {apps.length > 0 && (
        <p style={LINE}>
          {t('LEARN_TERM_WHERE')}{' '}
          {apps.map((a, i) => (
            <span key={a.path}>{i > 0 ? ', ' : ''}<Link href={a.path} style={LINK}>{t(a.labelKey)}</Link></span>
          ))}
        </p>
      )}
      {related.length > 0 && (
        <p style={LINE}>
          {t('LEARN_TERM_RELATED')}{' '}
          {related.map((e, i) => {
            const k = ENTRY_LABEL_KEYS[e.slug];
            return <span key={e.slug}>{i > 0 ? ', ' : ''}<Link href={`/learn/${e.slug}`} style={LINK}>{k ? t(k.term) : e.term}</Link></span>;
          })}
        </p>
      )}
      {!user && (
        <div className="gl-cta">
          <span>{t('LEARN_CONTENT_CTA_HEADING')}</span>
          <Link href={signInWallHref(pathname, '/learn')}>{t('LEARN_CONTENT_CTA_BUTTON')}</Link>
        </div>
      )}
    </div>
  );
}
