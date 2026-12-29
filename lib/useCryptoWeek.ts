'use client';
/* The crypto newsrooms' stories of the last 7 days (/api/news/crypto-week, one shared server cache), for the AI read's "about this coin" headlines only
 * (row 242). Read on mount and every 5 minutes while the tab is visible; a failed read keeps the last list. `ts` is in seconds, as the news feed's. */
import { useEffect, useState } from 'react';

export type CryptoWeekItem = { headline: string; source: string; ts: number };

export function useCryptoWeek(): CryptoWeekItem[] {
  const [items, setItems] = useState<CryptoWeekItem[]>([]);
  useEffect(() => {
    let live = true;
    const read = async () => {
      try {
        const r = await fetch('/api/news/crypto-week', { signal: AbortSignal.timeout(10_000) });
        if (!r.ok) return;
        const j = await r.json() as { rows?: Array<{ headline?: unknown; source?: unknown; published_at?: unknown }> };
        if (!live || !Array.isArray(j.rows)) return;
        setItems(j.rows.flatMap(x => {
          const t = typeof x.published_at === 'string' ? Date.parse(x.published_at) : NaN;
          return typeof x.headline === 'string' && Number.isFinite(t) ? [{ headline: x.headline, source: typeof x.source === 'string' ? x.source : '', ts: Math.floor(t / 1000) }] : [];
        }));
      } catch { /* the last list stays */ }
    };
    void read();
    const id = setInterval(() => { if (!document.hidden) void read(); }, 5 * 60_000);
    return () => { live = false; clearInterval(id); };
  }, []);
  return items;
}
