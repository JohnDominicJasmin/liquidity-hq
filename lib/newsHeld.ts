// SERVER ONLY. The identities of the stories the news table already holds, for the ingest job (app/api/news/ingest/route.ts) to recognise a story it has.
//
// WHAT THIS REPLACES (#1651, egress, 2026-12-23). Every minute the ingest read `headline, link` of EVERY stored story of the last 6 hours (about 100 rows, 22 KB of text, 26 KB as JSON; measured 1,430 such reads in
// 24 h on production). The stories change by a handful an hour, so now the server keeps the identities in memory between runs and each run asks only for the rows CREATED since the newest one it holds (a 2-minute
// overlap, because a row's created_at is the time its writing transaction began). A WHOLE read (the old one, paged) is made at the first run of a process, every 6 hours (the age window of the table), and straight
// after any read that failed or came back odd. A failed read answers null, exactly as before: the caller then stores nothing that run.
//
// WHAT IT DOES NOT SEE: a row DELETED since the last whole read still counts as held until the next one (at most 6 hours). That is the safe side (a story is not stored twice), and nothing deletes a story but the
// prune, which only removes stories the ingest would refuse as too old anyway.
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { identitiesOf } from '@/lib/newsDedup';
import { T } from '@/lib/tables';

type Sb = ReturnType<typeof getSupabaseAdmin>;
export const HELD_FULL_EVERY_MS = 6 * 3600_000;
const OVERLAP_MS = 120_000;
const HELD_PAGE = 1000;
const HELD_MAX_PAGES = 10;

interface Held { ids: Set<string>; cursorMs: number; fullAt: number }
const store: { held: Held | null } = ((globalThis as { __lhqNewsHeld?: { held: Held | null } }).__lhqNewsHeld ??= { held: null });

export interface HeldStats { whole: number; delta: number; rows: number }
const stats: HeldStats = ((globalThis as { __lhqNewsHeldStats?: HeldStats }).__lhqNewsHeldStats ??= { whole: 0, delta: 0, rows: 0 });
export function newsHeldStats(): HeldStats { return { ...stats }; }
export function __resetNewsHeld(): void { store.held = null; stats.whole = 0; stats.delta = 0; stats.rows = 0; }

type Row = { headline: string | null; link: string | null; created_at?: string | null };
const addRows = (ids: Set<string>, rows: Row[]): number => {
  let cursor = 0;
  for (const r of rows) {
    for (const id of identitiesOf(r.headline ?? '', r.link)) ids.add(id);
    const at = r.created_at ? Date.parse(r.created_at) : NaN;
    if (Number.isFinite(at) && at > cursor) cursor = at;
  }
  return cursor;
};

/** THE ROWS ALREADY HELD, ALL OF THEM OR NONE (hunt N1). A plain read is cut off at 1000 rows by the database, and its error used to be ignored, so a failed or partial read meant "nothing held" and a story already stored
 *  under its other identity went in a second time. This pages through the window and answers null when ANY page failed or the window is implausibly large. */
async function readWhole(sb: Sb, fromIso: string): Promise<{ ids: Set<string>; cursorMs: number } | null> {
  const ids = new Set<string>();
  let cursorMs = 0;
  for (let page = 0; page < HELD_MAX_PAGES; page++) {
    const { data, error } = await sb
      .from(T.news)
      .select('headline, link, created_at')
      .gte('published_at', fromIso)
      .order('published_at', { ascending: false })
      .order('dedup_key')
      .range(page * HELD_PAGE, page * HELD_PAGE + HELD_PAGE - 1);
    if (error) return null;
    const rows = (data ?? []) as Row[];
    cursorMs = Math.max(cursorMs, addRows(ids, rows));
    stats.rows += rows.length;
    if (rows.length < HELD_PAGE) return { ids, cursorMs: cursorMs || Date.parse(fromIso) };
  }
  return null;
}

/** The rows created since the cursor (with the overlap), or null when the answer is not usable as a delta (an error, an odd shape, a full page). */
async function readNewer(sb: Sb, sinceMs: number): Promise<Row[] | null> {
  const { data, error } = await sb
    .from(T.news)
    .select('headline, link, created_at')
    .gte('created_at', new Date(sinceMs).toISOString())
    .order('created_at')
    .range(0, HELD_PAGE - 1);
  stats.delta++;
  if (error || !Array.isArray(data) || data.length >= HELD_PAGE) return null;
  stats.rows += data.length;
  return data as Row[];
}

/** The identities held in the window, or null when they could not be read (the caller stores nothing this run). */
export async function heldIdentities(sb: Sb, fromIso: string, nowMs: number = Date.now()): Promise<Set<string> | null> {
  const held = store.held;
  if (held && nowMs - held.fullAt < HELD_FULL_EVERY_MS) {
    const rows = await readNewer(sb, held.cursorMs - OVERLAP_MS);
    if (rows) {
      const cursor = addRows(held.ids, rows);
      if (cursor > held.cursorMs) held.cursorMs = cursor;
      return held.ids;
    }
    store.held = null;   // failed or odd: the next read is a whole one
  }
  stats.whole++;
  const whole = await readWhole(sb, fromIso);
  if (!whole) return null;
  store.held = { ids: whole.ids, cursorMs: whole.cursorMs, fullAt: nowMs };
  return whole.ids;
}

/** Stories this process has just stored: known at once, without waiting for the next run's read. */
export function rememberStored(rows: Array<{ headline: string; link?: string | null }>): void {
  const held = store.held;
  if (!held) return;
  for (const r of rows) for (const id of identitiesOf(r.headline, r.link)) held.ids.add(id);
}
