/* THE WAR AND POLITICS STORIES, ONE RULE (after the batch, PM: one rule, two readers). The page's news list (components/NewsProvider.tsx geoEvents) and the
 * briefing's server read (lib/briefingServerData.ts) pick the same stories: newest first, published in the last 12 hours, a GEO_KEYWORDS match on the headline,
 * one story per first 50 characters, at most `limit`. */
import { GEO_KEYWORDS, hasAnyKeyword } from './classify.ts';

export const GEO_WINDOW_SEC = 12 * 3600;

export interface GeoPick { headline: string; source: string; tag: string; style: string; note: string; ts: number }

export function pickGeoEvents(rows: ReadonlyArray<{ headline: string; source: string; published_at: string }>, nowSec: number, limit = 8): GeoPick[] {
  const out: GeoPick[] = [];
  const seen = new Set<string>();
  for (const row of [...rows].sort((a, b) => +new Date(b.published_at) - +new Date(a.published_at))) {
    if (out.length >= limit) break;
    const ts = Math.floor(new Date(row.published_at).getTime() / 1000);
    if (!Number.isFinite(ts) || nowSec - ts > 2 * GEO_WINDOW_SEC) continue;
    const hay = row.headline.toLowerCase();
    const g = GEO_KEYWORDS.find(group => hasAnyKeyword(hay, group.kw));
    if (!g) continue;
    const key = row.headline.slice(0, 50);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ headline: row.headline, source: row.source, tag: g.tag, style: g.style, note: g.note, ts });
  }
  return out;
}
