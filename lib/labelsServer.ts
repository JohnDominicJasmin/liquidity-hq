// SERVER ONLY (imports supabase-admin). The label table the /api/labels route serves, with its own cache (#1263, PM: GO 2026-11-16).
//
// WHY THIS EXISTS. A request whose cache entry had expired took 2.5 to 3.1 s (measured 2026-11-16: qa 3.14 s, production 2.55 s; 0.19 s when cached): the route read English AND the locale, about
// 5,000 to 6,000 rows, in pages of 1,000, one page after another, so five or six dependent database round trips in a row. At low traffic almost every visitor paid that miss, and the label
// table is what turns the page from English into the visitor's language. Three changes, all server-side, none visible except sooner:
//   1. PARALLEL PAGES. The first page also returns the row count; the remaining pages are read together. A stable ORDER BY (the table's unique key) is added so pages cannot overlap or skip.
//   2. STALE-WHILE-REVALIDATE. An expired entry is served at once and refreshed in the background (one refresh at a time per locale), so no visitor waits for a miss after the first. A label
//      edit still shows within about one TTL: the next request after the entry expires triggers the refresh, and the request after that reads the new table.
//   3. WARM ON BOOT. instrumentation.ts calls warmLabels() once at server start, so the first visitor after a deploy or a restart finds the table already loaded.
//
// WHAT IT NEVER DOES. It never serves an EMPTY table (the caller falls open to {} only when no good table has EVER been loaded, exactly as before), and never replaces a good table with a failed
// read: a failed refresh keeps the last good table, is retried after the same 10 s backoff the route always had (#1025), and is reported through reportHealth (`labels:read`). A PARTIAL read (any
// page failing, or fewer rows than the count) counts as a failure: the old code kept whatever rows it had when a page errored and cached that for a minute.
//
// ONE STORE ON globalThis, like lib/apiCache.ts (QA, #1634): instrumentation.ts is compiled as a separate module graph from the routes, and each graph would otherwise get its own cache.
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { SUPPORTED_LOCALES, type Locale } from '@/lib/locales';
import { T } from '@/lib/tables';
import { reportHealth, healthError } from '@/lib/apiHealth';

/* A SERVER READS THE WHOLE TABLE ONCE PER TTL PER LOCALE (Supabase egress, 2026-12-17). At 60 s a running server re-read 5,000 to 10,000 rows every minute: on the DEV project that was about 2 GB a day of JSON
   (1,369 English reads, 276 Russian, 205 Chinese, 184 Korean, 154 Arabic and about 140 of each other language in 24 h) and pushed the organisation over its monthly data allowance. Screen text changes through a
   release or a migration, not by the minute, so 10 minutes is the price of cutting that reading by ten. A change still shows at once on a server that is restarted or told to flush (clearLabelsCache, below). */
export const LABELS_TTL_MS = 10 * 60_000;
const FAILURE_BACKOFF_MS = 10_000;
const PAGE_SIZE = 1000;   // PostgREST's db-max-rows on this project: a client-requested range cannot exceed it

/* EVERY 10 MINUTES ONLY WHAT CHANGED, ENGLISH ONCE (2026-12-23, #1651 egress). Measured on production for 24 h (12-22): 5,000 page requests, 703 whole-table loads (10 languages), about 4.7 million rows, about
   0.5 GB of JSON uncompressed, because every language load ALSO re-read the 4,618 English rows and every load re-read everything. The wait before a correction shows is unchanged (the TTL above). What a refresh
   reads now, per language (English is one language of its own, read once and shared by every other):
     - the FIRST read, a flush, or any failed or odd answer: the language's own rows, whole (paged, as before);
     - then a COUNT of the language's rows (no rows come back: it catches a deleted or an added row), and ONLY the rows whose updated_at is newer than the newest one already held (strictly newer: a row's time is
       set by the database when it is written; see the trigger migration 20261223a, which makes that true for every write, not only the ones that remember to set it);
     - a FULL read again once a day (LABELS_FULL_READ_MS) as the backstop for a write that landed late, and straight away when the count differs, a page of changes is full (1,000), or the answer is not shaped
       as expected.
   A failed read keeps serving the last good table, exactly as before. */
export const LABELS_FULL_READ_MS = 24 * 60 * 60_000;
/** English is shared by every language: a language's refresh reuses an English check made inside this window. */
const EN_SHARED_MS = 60_000;

interface Entry { data: Record<string, string>; expires: number }
/** One language's OWN rows (not layered over English), the newest updated_at held, the row count the server had at the last check, and when it was last read whole. */
interface Raw { rows: Map<string, string>; cursor: string | null; count: number; fullAt: number; checkedAt: number }
interface Store {
  cache: Map<Locale, Entry>; inflight: Map<Locale, Promise<Record<string, string> | null>>; lastFailure: Map<Locale, number>;
  raw?: Map<Locale, Raw>; rawInflight?: Map<Locale, Promise<Raw>>; stats?: ReadStats;
}
export interface ReadStats { fullReads: number; deltaReads: number; countChecks: number; rowsRead: number; fullFallbacks: number }
const store: Store = ((globalThis as { __lhqLabelsStore?: Store }).__lhqLabelsStore ??= { cache: new Map(), inflight: new Map(), lastFailure: new Map() });
store.raw ??= new Map(); store.rawInflight ??= new Map(); store.stats ??= { fullReads: 0, deltaReads: 0, countChecks: 0, rowsRead: 0, fullFallbacks: 0 };
const rawOf = () => store.raw as Map<Locale, Raw>;
const rawInflightOf = () => store.rawInflight as Map<Locale, Promise<Raw>>;
const statsOf = () => store.stats as ReadStats;

/** What the server has read since it started, for the egress proof and for tests. Read only. */
export function labelsReadStats(): ReadStats { return { ...statsOf() }; }

type Row = { key: string; value: string; updated_at?: string | null };

// Test seam (same idea as lib/aiEngine.ts's __resetEngineCache): lets a test stand in for the database client and clear the store. No production caller.
let adminOf: () => ReturnType<typeof getSupabaseAdmin> = getSupabaseAdmin;
export function __labelsTestSeam(admin?: () => ReturnType<typeof getSupabaseAdmin>): void {
  adminOf = admin ?? getSupabaseAdmin;
  store.cache.clear(); store.inflight.clear(); store.lastFailure.clear();
  rawOf().clear(); rawInflightOf().clear(); store.stats = { fullReads: 0, deltaReads: 0, countChecks: 0, rowsRead: 0, fullFallbacks: 0 };
}

const newest = (a: string | null, b: string | null | undefined): string | null => (b && (!a || Date.parse(b) > Date.parse(a)) ? b : a);

/** One full read of ONE language's own rows; THROWS when ANY part of it failed, so a partial table can never be returned. */
async function readLocaleWhole(locale: Locale): Promise<Raw> {
  const admin = adminOf();
  const page = (from: number) => admin.from(T.labels)
    .select('key, value, updated_at', { count: 'exact' })
    .in('locale', [locale])
    .order('locale').order('key')   // the unique key: a stable order, so parallel pages cannot overlap or skip a row
    .range(from, from + PAGE_SIZE - 1);
  const first = await page(0);
  if (first.error) { console.error('/api/labels query error:', first.error.message); throw new Error(first.error.message); }
  const rows: Row[] = [...((first.data ?? []) as Row[])];
  const total = typeof first.count === 'number' ? first.count : null;
  if (total === null) {
    // No count from the server: fall back to reading pages one after another until a short page, as the route always did.
    for (let from = PAGE_SIZE; rows.length >= from; from += PAGE_SIZE) {
      const next = await page(from);
      if (next.error) throw new Error(next.error.message);
      rows.push(...((next.data ?? []) as Row[]));
      if ((next.data?.length ?? 0) < PAGE_SIZE) break;
    }
  } else if (total > PAGE_SIZE) {
    const pages = Math.ceil(total / PAGE_SIZE);
    const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => page((i + 1) * PAGE_SIZE)));
    for (const r of rest) {
      if (r.error) throw new Error(r.error.message);
      rows.push(...((r.data ?? []) as Row[]));
    }
    if (rows.length < total) throw new Error(`short read: ${rows.length} of ${total} label rows`);
  }
  const map = new Map<string, string>();
  let cursor: string | null = null;
  for (const row of rows) { map.set(row.key, row.value); cursor = newest(cursor, row.updated_at); }
  const now = Date.now();
  statsOf().fullReads++; statsOf().rowsRead += rows.length;
  return { rows: map, cursor, count: total ?? map.size, fullAt: now, checkedAt: now };
}

/** The rows newer than the held ones, plus the server's row count. Returns null when the answer is not usable as a delta (an error, an odd shape, a full page of changes, a count that disagrees): the caller then reads the language whole. */
async function readLocaleDelta(locale: Locale, held: Raw): Promise<Raw | null> {
  const since = held.cursor;
  if (!since) return null;                                         // nothing to be newer than: read whole
  const admin = adminOf();
  const counted = await admin.from(T.labels).select('key', { count: 'exact', head: true }).eq('locale', locale);
  statsOf().countChecks++;
  if (counted.error || typeof counted.count !== 'number') return null;
  const changed = await admin.from(T.labels)
    .select('key, value, updated_at')
    .eq('locale', locale).gt('updated_at', since)
    .order('updated_at').order('key')
    .range(0, PAGE_SIZE - 1);
  statsOf().deltaReads++;
  if (changed.error || !Array.isArray(changed.data)) return null;
  const rows = changed.data as Row[];
  if (rows.length >= PAGE_SIZE) return null;                        // a page of changes is full: more may be waiting, read whole
  const next = new Map(held.rows);
  let cursor: string | null = since;
  for (const row of rows) {
    if (typeof row?.key !== 'string' || typeof row?.value !== 'string') return null;   // an odd row: do not trust the answer
    next.set(row.key, row.value); cursor = newest(cursor, row.updated_at);
  }
  statsOf().rowsRead += rows.length;
  if (next.size !== counted.count) return null;                     // a deleted or an extra row somewhere: only a whole read settles it
  return { rows: next, cursor, count: counted.count, fullAt: held.fullAt, checkedAt: Date.now() };
}

/** One language's own rows, brought up to date: whole when there is nothing held, when the day is up, or when a delta was not usable; otherwise only the changes. Concurrent callers share one read. */
function ensureRaw(locale: Locale): Promise<Raw> {
  const running = rawInflightOf().get(locale);
  if (running) return running;
  const held = rawOf().get(locale);
  if (held && Date.now() - held.checkedAt < (locale === 'en' ? EN_SHARED_MS : 0)) return Promise.resolve(held);   // English was just checked for another language
  const p = (async () => {
    let next: Raw | null = null;
    if (held && Date.now() - held.fullAt < LABELS_FULL_READ_MS) {
      try { next = await readLocaleDelta(locale, held); } catch { next = null; }
      if (!next) statsOf().fullFallbacks++;
    }
    if (!next) next = await readLocaleWhole(locale);               // THROWS on failure: the held table (if any) stays as it is
    rawOf().set(locale, next);
    return next;
  })().finally(() => { rawInflightOf().delete(locale); });
  rawInflightOf().set(locale, p);
  return p;
}

/** The language's table: English layered under it per key, so a key not yet translated still resolves to English. THROWS when nothing usable came back. */
async function readTable(locale: Locale): Promise<Record<string, string>> {
  const [en, own] = await Promise.all([ensureRaw('en'), locale === 'en' ? ensureRaw('en') : ensureRaw(locale)]);
  const merged = new Map<string, string>(en.rows);
  if (locale !== 'en') for (const [k, v] of own.rows) merged.set(k, v);
  /* #1632 item 15: the admin console's copy (`OPS_*`) is not UI copy for this public, unauthenticated route: serving it published the model name, the margin formula and the existence of a daily spend
     cap. It is dropped HERE, before anything is cached, so no cache (this one or the edge's) can ever hold the unfiltered table. /ops takes its copy from lib/labelDefaults.ops.en.json instead. */
  const data = Object.fromEntries([...merged].filter(([key]) => !key.startsWith('OPS_')));
  // An empty table is never a real answer (every locale has thousands of rows): a failure, not a result.
  if (Object.keys(data).length === 0) throw new Error('empty label table');
  return data;
}

/** Refresh one locale, one at a time (concurrent callers share the same read). Resolves to the new table, or null when the read failed (the cache is left exactly as it was). */
function refresh(locale: Locale): Promise<Record<string, string> | null> {
  const running = store.inflight.get(locale);
  if (running) return running;
  const p = readTable(locale).then(
    (data) => {
      store.cache.set(locale, { data, expires: Date.now() + LABELS_TTL_MS });
      store.lastFailure.delete(locale);
      reportHealth('labels:read', 'other', true, 'ok');
      return data;
    },
    (e: unknown) => {
      store.lastFailure.set(locale, Date.now());
      // After a failed or odd answer the next read of this language (and of English) is a whole one.
      rawOf().delete(locale); if (locale !== 'en') rawOf().delete('en');
      reportHealth('labels:read', 'other', false, healthError(e));
      return null;
    },
  ).finally(() => { store.inflight.delete(locale); });
  store.inflight.set(locale, p);
  return p;
}

/** Forget every cached table, so the next request reads the database again, WHOLE. For the admin "refresh screen text" action only; never called on a public path. */
export function clearLabelsCache(): void {
  store.cache.clear(); store.lastFailure.clear(); rawOf().clear();
}

export type LabelsState = 'fresh' | 'stale' | 'miss' | 'failed';

/** The label table for a locale and how it was obtained. `failed` carries {} and means NO good table has ever been loaded for it. */
export async function getLabels(locale: Locale): Promise<{ data: Record<string, string>; state: LabelsState }> {
  const now = Date.now();
  const entry = store.cache.get(locale);
  const failedAt = store.lastFailure.get(locale);
  const backingOff = failedAt != null && now - failedAt < FAILURE_BACKOFF_MS;
  if (entry && entry.expires > now) return { data: entry.data, state: 'fresh' };
  if (entry) {
    // Expired, but a good table is held: serve it now and refresh behind the response (never wait, never serve nothing).
    if (!backingOff) void refresh(locale);
    return { data: entry.data, state: 'stale' };
  }
  if (backingOff) return { data: {}, state: 'failed' };   // inside the backoff after a failed first read: do not hammer a service known to be down
  const data = await refresh(locale);
  return data ? { data, state: 'miss' } : { data: {}, state: 'failed' };
}

/** Load the languages once, at server start (instrumentation.ts), one after another. Production loads all of them; every other site (dev, qa, staging, a test server) loads English only and reads the others when
 *  someone asks (a start used to read ten tables of about 0.5 to 1.1 MB each, and test servers start many times a day). Never throws: a failed warm leaves the cache cold and the first request pays the read as before. */
export function warmLabels(): void {
  const all = process.env.NEXT_PUBLIC_APP_ENV !== 'dev';
  void (async () => {
    for (const locale of (all ? ['en', ...SUPPORTED_LOCALES] : ['en']) as Locale[]) {
      try { await refresh(locale); } catch { /* refresh never rejects; belt and braces */ }
    }
  })();
}
