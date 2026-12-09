'use client';
/* The realized liquidations of ONE coin over a look-back longer than the live feed's 24 h, read from the stored table (the server collector keeps it current,
 * lib/liqCollector.ts; it is kept 7 days). Used by the Arena chart's liquidation layer on the higher timeframes (lib/liqLayers.ts). Cached per coin and look-back
 * for 5 minutes, so a timeframe switch back and forth does not re-read. It reads at most liqWindowPages(days) pages, newest first: a read that fills its last
 * page left older events out, and says so (`partial`). */
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { readStored, storedCoinNames } from '@/components/LiqFeed';
import { liqPerTokenFactor } from '@/lib/liqUnits';
import { bucketWindowRows, liqWindowPages, type LiqWindowBucket } from '@/lib/liqLayers';

interface Entry { at: number; buckets: LiqWindowBucket[]; partial: boolean }
const CACHE = new Map<string, Entry>();
const TTL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `days` above 1 reads the stored window; 1 or less returns null (the live feed already covers 24 h). Buckets are per-token, like the live feed's. */
export function useLiqWindow(coin: string, days: number): { buckets: LiqWindowBucket[] | null; partial: boolean; loading: boolean } {
  const key = `${coin}:${days}`;
  const [state, setState] = useState<{ key: string; entry: Entry | null; failed: boolean }>({ key: '', entry: null, failed: false });

  useEffect(() => {
    if (days <= 1) return;
    const hit = CACHE.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return;   // served from the cache at render
    const sb = getSupabase();
    if (!sb) { setState({ key, entry: null, failed: true }); return; }
    let cancelled = false;
    let partial = false;
    readStored(sb, Date.now() - days * DAY_MS, storedCoinNames(coin.toUpperCase()), liqWindowPages(days), () => { partial = true; })
      .then(rows => {
        if (cancelled) return;
        const perToken = rows.map(r => ({ side: r.side, usd: r.usd, ts: r.ts, price: r.price * liqPerTokenFactor(r.coin, r.source) }));
        const entry: Entry = { at: Date.now(), buckets: bucketWindowRows(perToken, coin), partial };
        CACHE.set(key, entry);
        setState({ key, entry, failed: false });
      })
      .catch(() => { if (!cancelled) setState({ key, entry: null, failed: true }); });
    return () => { cancelled = true; };
  }, [key, coin, days]);

  if (days <= 1) return { buckets: null, partial: false, loading: false };
  const cached = CACHE.get(key);
  const fresh = cached && Date.now() - cached.at < TTL_MS ? cached : null;
  const mine = state.key === key ? state : null;
  const entry = fresh ?? mine?.entry ?? null;
  return { buckets: entry?.buckets ?? null, partial: entry?.partial ?? false, loading: !fresh && !mine };
}
