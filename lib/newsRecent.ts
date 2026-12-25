// SERVER ONLY. The recent news list the ticker and the Arena read, from one cached answer of ours instead of one direct database read per browser (#1651, egress, 2026-12-23).
//
// BEFORE. Every browser tab read the last 6 hours of stories (up to 150 rows, 8 columns) straight from the database on load, on every Realtime (re)connect and every 5 minutes while visible: 564 such reads in 24 h on
// production, about 50 KB each. NOW one read of ours serves them all. It keeps the answer for up to 5 minutes (the browsers' own re-read period) and the ingest job, in the same server, ADDS each story it stores to that held list at once (pushRecentNews), or drops the list when it
// cannot (invalidateRecentNews), so a reader that asks after a story was stored always gets it: a new story appears as fast as it did, and a held list needs no database read to stay current. The browser still gets each NEW story pushed over Realtime, as before; this list is only the catch-up.
//
// IF THE DATABASE CANNOT BE READ, the last good list is served up to 30 minutes old and says so (`stale: true`, and its `readAt`), then nothing (502): an old list must show its age, a stale one must never pass as fresh.
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { MAX_AGE_SEC } from '@/lib/newsTs';
import { T } from '@/lib/tables';

export const RECENT_NEWS_LIMIT = 150;
export const RECENT_NEWS_TTL_MS = 5 * 60_000;
export const RECENT_NEWS_STALE_MAX_MS = 30 * 60_000;
export const RECENT_NEWS_COLUMNS = 'dedup_key, headline, source, published_at, severity, cat, link, image';

export interface RecentNewsRow { dedup_key: string; headline: string; source: string; published_at: string; severity: string | null; cat: string; link: string | null; image: string | null }
export interface RecentNews { rows: RecentNewsRow[]; readAt: number; stale: boolean }

interface Store { cache: { rows: RecentNewsRow[]; readAt: number; expires: number } | null; inflight: Promise<RecentNews> | null; version: number; reads: number }
const store: Store = ((globalThis as { __lhqRecentNews?: Store }).__lhqRecentNews ??= { cache: null, inflight: null, version: 0, reads: 0 });

type Admin = ReturnType<typeof getSupabaseAdmin>;
let adminOf: () => Admin = getSupabaseAdmin;
/** Test seam: stands in for the database client and clears the store. No production caller. */
export function __recentNewsTestSeam(admin?: () => Admin): void { adminOf = admin ?? getSupabaseAdmin; store.cache = null; store.inflight = null; store.version = 0; store.reads = 0; }
export function recentNewsReads(): number { return store.reads; }

/** The ingest job stored these stories (all their columns): they join the held list at once, newest first, within the same 6-hour window and 150-row limit, so the list stays current without a database read. Returns false when there was no fresh list to add to
 *  (the caller then drops the held one). A read already in flight is not held as fresh, because it may predate these rows. */
export function pushRecentNews(added: RecentNewsRow[], nowMs: number = Date.now()): boolean {
  store.version++;
  const c = store.cache;
  if (!c || c.expires <= nowMs) { invalidateRecentNews(); return false; }
  const byKey = new Map<string, RecentNewsRow>();
  for (const r of [...added, ...c.rows]) if (!byKey.has(r.dedup_key)) byKey.set(r.dedup_key, r);
  const cutoff = nowMs - MAX_AGE_SEC * 1000;
  c.rows = [...byKey.values()]
    .filter(r => Date.parse(r.published_at) >= cutoff)
    .sort((a, b) => Date.parse(b.published_at) - Date.parse(a.published_at))
    .slice(0, RECENT_NEWS_LIMIT);
  return true;
}

/** The ingest job stored a new story and could not add it to the held list: the held list is out of date from this moment. The rows stay as the "last good list" for a failed read, but are no longer served as fresh. */
export function invalidateRecentNews(): void {
  store.version++;
  if (store.cache) store.cache.expires = 0;
}

async function readList(): Promise<RecentNewsRow[]> {
  const cutoff = new Date(Date.now() - MAX_AGE_SEC * 1000).toISOString();
  const { data, error } = await adminOf().from(T.news).select(RECENT_NEWS_COLUMNS).gte('published_at', cutoff).order('published_at', { ascending: false }).limit(RECENT_NEWS_LIMIT);
  if (error || !Array.isArray(data)) throw new Error(error?.message ?? 'no rows');
  return data as unknown as RecentNewsRow[];
}

/** The list, fresh when it can be. THROWS only when the database failed and there is no good list younger than 30 minutes. */
export function getRecentNews(): Promise<RecentNews> {
  const now = Date.now();
  const c = store.cache;
  if (c && c.expires > now) return Promise.resolve({ rows: c.rows, readAt: c.readAt, stale: false });
  if (store.inflight) return store.inflight;
  const version = store.version;
  const p = (async (): Promise<RecentNews> => {
    try {
      store.reads++;
      const rows = await readList();
      const at = Date.now();
      // A story stored while this read was in flight may not be in it: keep the rows for this caller, but do not hold them as fresh.
      store.cache = { rows, readAt: at, expires: store.version === version ? at + RECENT_NEWS_TTL_MS : 0 };
      return { rows, readAt: at, stale: false };
    } catch (e) {
      const last = store.cache;
      if (last && Date.now() - last.readAt <= RECENT_NEWS_STALE_MAX_MS) return { rows: last.rows, readAt: last.readAt, stale: true };
      throw e;
    }
  })().finally(() => { store.inflight = null; });
  store.inflight = p;
  return p;
}
