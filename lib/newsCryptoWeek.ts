// SERVER ONLY. The crypto newsrooms' stories of the last 7 days, for the AI read's "about this coin" headlines (row 242, PM 2026-12-28). One cached
// answer for every browser and every coin (lib/coinNews.ts picks a coin's own in the page), headline, source and time only, a few hundred rows at most.
//
// THE STORE KEEPS CRYPTO STORIES 7 DAYS AND THE REST 12 HOURS (app/api/news/ingest). Nothing a customer sees reads this: the News page, the ticker,
// the dashboard and the Briefing read the 6-hour list (lib/newsRecent.ts), so week-old stories never reach them.
//
// IF THE DATABASE CANNOT BE READ, the last good list is served up to 30 minutes old and says so (`stale: true`), then nothing (the route answers 502),
// the same rule as the 6-hour list.
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

export const CRYPTO_WEEK_DAYS = 7;
export const CRYPTO_WEEK_LIMIT = 600;
export const CRYPTO_WEEK_TTL_MS = 5 * 60_000;
export const CRYPTO_WEEK_STALE_MAX_MS = 30 * 60_000;

export interface CryptoWeekRow { headline: string; source: string; published_at: string }
export interface CryptoWeek { rows: CryptoWeekRow[]; readAt: number; stale: boolean }

interface Store { cache: { rows: CryptoWeekRow[]; readAt: number; expires: number } | null; inflight: Promise<CryptoWeek> | null; reads: number }
const store: Store = ((globalThis as { __lhqCryptoWeek?: Store }).__lhqCryptoWeek ??= { cache: null, inflight: null, reads: 0 });

type Admin = ReturnType<typeof getSupabaseAdmin>;
let adminOf: () => Admin = getSupabaseAdmin;
/** Test seam: stands in for the database client and clears the store. No production caller. */
export function __cryptoWeekTestSeam(admin?: () => Admin): void { adminOf = admin ?? getSupabaseAdmin; store.cache = null; store.inflight = null; store.reads = 0; }
export function cryptoWeekReads(): number { return store.reads; }

async function readList(): Promise<CryptoWeekRow[]> {
  const cutoff = new Date(Date.now() - CRYPTO_WEEK_DAYS * 86_400_000).toISOString();
  const { data, error } = await adminOf().from(T.news).select('headline, source, published_at')
    .eq('cat', 'crypto').gte('published_at', cutoff).order('published_at', { ascending: false }).limit(CRYPTO_WEEK_LIMIT);
  if (error || !Array.isArray(data)) throw new Error(error?.message ?? 'no rows');
  return data as unknown as CryptoWeekRow[];
}

/** The list, fresh when it can be. THROWS only when the database failed and there is no good list younger than 30 minutes. */
export function getCryptoWeek(): Promise<CryptoWeek> {
  const now = Date.now();
  const c = store.cache;
  if (c && c.expires > now) return Promise.resolve({ rows: c.rows, readAt: c.readAt, stale: false });
  if (store.inflight) return store.inflight;
  const p = (async (): Promise<CryptoWeek> => {
    try {
      store.reads++;
      const rows = await readList();
      const at = Date.now();
      store.cache = { rows, readAt: at, expires: at + CRYPTO_WEEK_TTL_MS };
      return { rows, readAt: at, stale: false };
    } catch (e) {
      const last = store.cache;
      if (last && Date.now() - last.readAt <= CRYPTO_WEEK_STALE_MAX_MS) return { rows: last.rows, readAt: last.readAt, stale: true };
      throw e;
    }
  })().finally(() => { store.inflight = null; });
  store.inflight = p;
  return p;
}
