'use client';
/* The realized liquidations of ONE coin over a look-back longer than the live feed's 24 h, read from the stored table (the server collector keeps it current,
 * lib/liqCollector.ts; it is kept 7 days). The database sums them into price buckets (the lhq_liq_buckets function), so the read is small whatever the volume: BTC holds
 * over 12,000 rows in 7 days. Until that function is applied the older paged read below is the fallback, and says when it stopped short. Used by the Arena chart's liquidation layer on the higher timeframes (lib/liqLayers.ts). Cached per coin and look-back
 * for 5 minutes, so a timeframe switch back and forth does not re-read. The fallback reads at most liqWindowPages(days) pages, newest first: a read that fills its
 * last page left older events out, and says so (`partial`). The bucketed read is complete, so it never does. */
import { useEffect, useState } from 'react';
import { getSupabase } from '@/lib/supabase';
import { T } from '@/lib/tables';
import { readStored, storedCoinNames } from '@/components/LiqFeed';
import { storedPerToken } from '@/lib/liqUnits';
import { bucketWindowRows, liqWindowPages, type LiqWindowBucket } from '@/lib/liqLayers';

interface Entry { at: number; buckets: LiqWindowBucket[]; partial: boolean }
const CACHE = new Map<string, Entry>();
const TTL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** `days` above 1 reads the stored window; 1 or less returns null (the live feed already covers 24 h). Buckets are per-token, like the live feed's. */
export function useLiqWindow(coin: string, days: number): { buckets: LiqWindowBucket[] | null; partial: boolean; loading: boolean; failed: boolean; at: number | null } {
  const key = `${coin}:${days}`;
  const [state, setState] = useState<{ key: string; entry: Entry | null; failed: boolean }>({ key: '', entry: null, failed: false });
  /* Bumped when the held read reaches its 5 minutes, which runs the effect again and reads anew. */
  const [expired, setExpired] = useState(0);

  useEffect(() => {
    if (days <= 1) return;
    /* A CACHE HIT IS HELD IN STATE TOO, and a timer re-reads when it is 5 minutes old. Before, a hit returned without either: once the
       cached read aged out the hook had no entry of its own, said "loading" for good and never read again. While the new read runs the
       held levels stay on screen (state keeps them for this key); the new answer replaces them. */
    const expireAt = (at: number) => setTimeout(() => setExpired(n => n + 1), Math.max(0, at + TTL_MS - Date.now()) + 50);
    const hit = CACHE.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) {
      setState({ key, entry: hit, failed: false });
      const t = expireAt(hit.at);
      return () => clearTimeout(t);
    }
    const sb = getSupabase();
    if (!sb) { setState({ key, entry: null, failed: true }); return; }
    let cancelled = false;
    let expiry: ReturnType<typeof setTimeout> | null = null;
    const since = Date.now() - days * DAY_MS;
    const names = storedCoinNames(coin.toUpperCase());
    const done = (rows: Array<{ side: string; usd: number; ts: number; price: number }>, partial: boolean) => {
      if (cancelled) return;
      const entry: Entry = { at: Date.now(), buckets: bucketWindowRows(rows, coin), partial };
      CACHE.set(key, entry);
      setState({ key, entry, failed: false });
      expiry = expireAt(entry.at);
    };
    const fail = () => { if (!cancelled) setState({ key, entry: null, failed: true }); };
    /* The paged read of the stored rows: what ran before the function existed, and still answers if it is missing. */
    const paged = () => {
      let partial = false;
      readStored(sb, since, names, liqWindowPages(days), () => { partial = true; })
        /* nothing read and partial: the first page failed (readStored answers it with no rows, never a throw), a failed read, not an empty window */
        .then(rows => (rows.length === 0 && partial ? fail() : done(rows.map(r => ({ side: r.side, usd: r.usd, ts: r.ts, price: storedPerToken(r) })), partial)))
        .catch(fail);
    };
    /* One row per coin, venue and price bucket, each already summed by side (the weighted price comes back per bucket, and a bucket never mixes the marked and the unmarked rows: it carries `per_token`, and an unmarked one is converted by its venue's factor; the page folds the buckets into its own price tiers). Each bucket becomes a long row and a short row at that price. */
    Promise.resolve(sb.rpc(T.liq_buckets, { p_coins: names, p_since: since }))
      .then(({ data, error }: { data: unknown; error: unknown }) => {
        if (cancelled) return;
        if (error || !Array.isArray(data)) { paged(); return; }
        const rows: Array<{ side: string; usd: number; ts: number; price: number }> = [];
        for (const r of data as Array<{ coin: string; source: string; price: number | string; long_usd: number | string; short_usd: number | string; per_token?: boolean | null }>) {
          const price = storedPerToken({ coin: r.coin, source: r.source, price: Number(r.price), per_token: r.per_token });
          const long = Number(r.long_usd), short = Number(r.short_usd);
          if (long > 0) rows.push({ side: 'LONG', usd: long, ts: since, price });
          if (short > 0) rows.push({ side: 'SHORT', usd: short, ts: since, price });
        }
        done(rows, false);
      })
      .catch(() => { if (!cancelled) paged(); });
    return () => { cancelled = true; if (expiry) clearTimeout(expiry); };
  }, [key, coin, days, expired]);

  if (days <= 1) return { buckets: null, partial: false, loading: false, failed: false, at: null };
  const cached = CACHE.get(key);
  const fresh = cached && Date.now() - cached.at < TTL_MS ? cached : null;
  const mine = state.key === key ? state : null;
  const entry = fresh ?? mine?.entry ?? cached ?? null;   // P4: an older cached answer keeps the levels on screen (back from another chart) until the re-read lands
  return { buckets: entry?.buckets ?? null, partial: entry?.partial ?? false, loading: !entry && !mine, failed: !entry && mine?.failed === true, at: entry?.at ?? null };
}
