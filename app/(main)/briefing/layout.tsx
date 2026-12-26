import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { NOINDEX_APP_PAGE } from '@/lib/seo';
import LabelsSeed from '@/components/LabelsSeed';
import { resolveOfferedLocale } from '@/lib/locales';
import { getLabels } from '@/lib/labelsServer';
import DEFAULT_EN_LABELS from '@/lib/labelDefaults.en.json';
import ServerHolidays from '@/components/ServerHolidays';
import { getActiveHolidays } from '@/lib/session';

export const metadata: Metadata = { title: 'Morning Briefing', robots: NOINDEX_APP_PAGE };

/* How long the first byte may wait for the label table (the table is normally held in memory, lib/labelsServer); past it the page is drawn in English and the client swaps the language in, as before. */
const SEED_WAIT_MS = 600;

/* /BRIEFING IS SERVER-RENDERED IN THE VISITOR'S LANGUAGE, the way /arena is (app/(main)/arena/layout.tsx, #1263 "d2"; live-site audit #1185: in Russian the page drew in English and re-wrapped when the words arrived, 0.2 at 390 px).
   The `lhq_lang` cookie (lib/labels.ts saveLocaleCookie) names the language; a non-English visitor's first paint uses that table. Reading the cookie makes THIS ROUTE ONLY dynamic: it is a signed-in app page with no
   indexable text (NOINDEX), so it gives up no shared edge cache. English visitors (no cookie) get the page exactly as before. */
export default async function BriefingLayout({ children }: { children: React.ReactNode }) {
  const locale = resolveOfferedLocale((await cookies()).get('lhq_lang')?.value);
  /* Row 188: today's market holidays at the request, so the session card draws its first frame (holiday row included) from the server's clock (components/ServerHolidays.tsx). */
  const now = Date.now();
  const holidays = getActiveHolidays(new Date(now));
  if (locale === 'en') return <ServerHolidays now={now} holidays={holidays}>{children}</ServerHolidays>;
  const table = await Promise.race([
    getLabels(locale).then(r => (r.state === 'failed' ? null : r.data)).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), SEED_WAIT_MS)),
  ]);
  if (!table) return <ServerHolidays now={now} holidays={holidays}>{children}</ServerHolidays>;
  // Only the keys that differ from the English defaults travel in the page (LabelsSeed layers them over those defaults).
  const en = DEFAULT_EN_LABELS as Record<string, string>;
  const diff = Object.fromEntries(Object.entries(table).filter(([k, v]) => en[k] !== v));
  return <ServerHolidays now={now} holidays={holidays}><LabelsSeed locale={locale} labels={diff}>{children}</LabelsSeed></ServerHolidays>;
}
