// SERVER ONLY. How old the scheduled jobs' newest data is, for /api/health (owner item #120).
//
// The jobs are run by an outside scheduler. When it stopped, the site kept answering and nobody knew for a week, so the age of what
// the jobs write is reported. AGES ONLY, in whole seconds. A read that fails, or finds no row, is UNKNOWN (null), never 0.

import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { HEARTBEAT_JOBS } from './scheduledJobs.ts';

export type DataAges = { news_s: number | null; econ_s: number | null; market_s: number | null };

/** One set of reads per minute, whoever calls: /api/health is public. */
const CACHE_MS = 60_000;
const READ_TIMEOUT_MS = 3000;

type Stamps = { news: number | null; econ: number | null; market: number | null };

let cached: { at: number; stamps: Stamps } | null = null;
let reading: Promise<Stamps> | null = null;

/** api_health sources that /api/health reports ages for. ONE place: the job watch (readJobStamps) reads the same rows, so the two never disagree about what "the age of news" is. */
const SRC = { news: 'news:store', alarm: 'usage-alarm', alert: 'alert:pass', signals: 'signals-track' } as const;

/** The newest timestamp in `column`, or null. `ath` is left out of the market table: page requests write that row, so it stays new
 *  when the scheduled job is dead. `failed` tells a read that FAILED (timeout, error) from a table with no row (at null, failed false): /api/health shows both as unknown, the job watch must not.
 *  `found` says a row came back at all: a job that ran and never succeeded has a row with no `last_ok_at` (found, at null), a job that never ran has none (not found). */
async function newestRead(table: string, column: 'created_at' | 'updated_at' | 'last_ok_at', skipKey?: string, onlySource?: string): Promise<{ at: number | null; failed: boolean; found: boolean }> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => { timer = setTimeout(() => { ac.abort(); resolve(null); }, READ_TIMEOUT_MS); });
  try {
    let query = getSupabaseAdmin().from(table).select(column);
    if (skipKey) query = query.neq('key', skipKey);
    if (onlySource) query = query.eq('source', onlySource);
    const result = await Promise.race([query.order(column, { ascending: false }).limit(1).retry(false).abortSignal(ac.signal), timedOut]);
    if (!result || result.error) return { at: null, failed: true, found: false };
    const row = (result.data as Record<string, unknown>[] | null)?.[0];
    const at = Date.parse(String(row?.[column] ?? ''));
    return { at: Number.isFinite(at) ? at : null, failed: false, found: row !== undefined };
  } catch {
    return { at: null, failed: true, found: false };
  } finally {
    clearTimeout(timer);
  }
}
async function newest(table: string, column: 'created_at' | 'updated_at' | 'last_ok_at', skipKey?: string, onlySource?: string): Promise<number | null> {
  return (await newestRead(table, column, skipKey, onlySource)).at;
}

async function readStamps(): Promise<Stamps> {
  /* THE NEWS AGE IS THE LAST SUCCESSFUL RUN, NOT THE NEWEST INSERT (hunt H1). The ingest skips stories it already holds, so a quiet stretch with nothing new made a live job read as dead. `news:store` is written by every
     run that reached the table; until it has a row (or if its read fails) the old reading, the newest stored story, stands in. */
  const [news, econ, market] = await Promise.all([
    Promise.all([newest(T.api_health, 'last_ok_at', undefined, SRC.news), newest(T.news, 'created_at')]).then(([ranAt, storedAt]) => ranAt ?? storedAt),
    newest(T.econ_snapshot, 'updated_at'),
    newest(T.market_snapshot, 'updated_at', 'ath'),
  ]);
  return { news, econ, market };
}

export async function dataAges(now: number = Date.now()): Promise<DataAges> {
  let stamps = cached && now - cached.at < CACHE_MS ? cached.stamps : null;
  if (!stamps) {
    reading ??= readStamps()
      .then((s) => { cached = { at: Date.now(), stamps: s }; return s; })
      .finally(() => { reading = null; });
    stamps = await reading;
  }
  /* Ages are worked out per request from the stored times, so a cached read still counts up. */
  const age = (at: number | null): number | null => (at === null ? null : Math.max(0, Math.round((Date.now() - at) / 1000)));
  return { news_s: age(stamps.news), econ_s: age(stamps.econ), market_s: age(stamps.market) };
}

/** Seconds since the daily usage alarm last ran and READ its numbers (api_health source 'usage-alarm', last_ok_at), or null when it never has or the read failed. A separate read so data_age's other three
 *  figures keep their shape. Cached for a minute like the rest. */
let alarmCached: { at: number; stamp: number | null } | null = null;
/* ONE READ IN FLIGHT: /api/health is public, so concurrent requests at the moment the cache expires share one query (same single-flight as dataAges). */
let alarmReading: Promise<number | null> | null = null;
export async function usageAlarmAge(now: number = Date.now()): Promise<number | null> {
  let stamp: number | null;
  if (alarmCached && now - alarmCached.at < CACHE_MS) {
    stamp = alarmCached.stamp;
  } else {
    alarmReading ??= newest(T.api_health, 'last_ok_at', undefined, SRC.alarm)
      .then((s) => { alarmCached = { at: Date.now(), stamp: s }; return s; })
      .finally(() => { alarmReading = null; });
    stamp = await alarmReading;
  }
  return stamp === null ? null : Math.max(0, Math.round((Date.now() - stamp) / 1000));
}

/** Seconds since the alert scanner (api_health source 'alert:pass') and the signal tracker (source 'signals-track') LAST RAN, or null for one that has no row or could not be read. THE HEARTBEAT, NOT THE NEWEST FIRE OR SIGNAL: a quiet market writes no fire or signal for hours
 *  (measured on prod 12-07 to 12-19: signals up to 28 hours apart, 49 gaps over an hour; fires up to 54 minutes apart), so those would raise an alarm on a healthy job. Both jobs write their health row on every run (at most every 30 s), ok or not, and `updated_at` moves
 *  with it. Added after 2026-11-30, when the scheduler stopped both for six days and nothing said so (#1651). A separate read, cached for a minute, one in flight. */
export type ScanAges = { alert_s: number | null; signals_s: number | null };
let scanCached: { at: number; stamps: { alert: number | null; signals: number | null } } | null = null;
let scanReading: Promise<{ alert: number | null; signals: number | null }> | null = null;
export async function scanAges(now: number = Date.now()): Promise<ScanAges> {
  let stamps = scanCached && now - scanCached.at < CACHE_MS ? scanCached.stamps : null;
  if (!stamps) {
    scanReading ??= Promise.all([newest(T.api_health, 'updated_at', undefined, SRC.alert), newest(T.api_health, 'updated_at', undefined, SRC.signals)])
      .then(([alert, signals]) => { const s = { alert, signals }; scanCached = { at: Date.now(), stamps: s }; return s; })
      .finally(() => { scanReading = null; });
    stamps = await scanReading;
  }
  const age = (at: number | null): number | null => (at === null ? null : Math.max(0, Math.round((Date.now() - at) / 1000)));
  return { alert_s: age(stamps.alert), signals_s: age(stamps.signals) };
}

/** Is every path that WARNS us working? `true` when the mail sender and the daily usage check have not failed twice in a row, `false` when either has, `null` when it could not be read (never "fine"). Reads
 *  two api_health rows (sources 'brevo:smtp' and 'usage-alarm'); a source with no row has no evidence against it. A yes or no and nothing else: /api/health is public, so which one failed, and how, is on the admin page.
 *  Added after 2026-12-23, when the sender had answered 401 since 2026-09-15 and every mail alert was lost (the warning included). One read a minute, one in flight. */
let watchCached: { at: number; ok: boolean | null } | null = null;
let watchReading: Promise<boolean | null> | null = null;
async function readAlerting(): Promise<boolean | null> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => { timer = setTimeout(() => { ac.abort(); resolve(null); }, READ_TIMEOUT_MS); });
  try {
    const q = getSupabaseAdmin().from(T.api_health).select('source, ok, consecutive_failures').in('source', ['brevo:smtp', 'usage-alarm']).retry(false).abortSignal(ac.signal);
    const result = await Promise.race([q, timedOut]);
    if (!result || result.error) return null;
    const rows = (result.data ?? []) as { source: string; ok: boolean; consecutive_failures: number | null }[];
    return !rows.some((r) => r.ok === false && (r.consecutive_failures ?? 0) >= 2);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
export async function alertingOk(now: number = Date.now()): Promise<boolean | null> {
  if (watchCached && now - watchCached.at < CACHE_MS) return watchCached.ok;
  watchReading ??= readAlerting()
    .then((ok) => { watchCached = { at: Date.now(), ok }; return ok; })
    .finally(() => { watchReading = null; });
  return watchReading;
}

/** The age, in seconds, of the last OK run of every job that writes a heartbeat row at each run (lib/scheduledJobs.json), keyed by the job's `ageKey`. `last_ok_at`, not `updated_at`: a job that runs and fails every time must not look fresh.
 *  ok means "the run did its work" (a quiet run with nothing to do is ok), so a job that only fails goes stale. AGES ONLY: no counts, no job detail. null = no row yet or the read failed (unknown, never 0). Cached for a minute, one read in flight, like the rest;
 *  /api/health is public. Added so that a job that stops is seen although the site is healthy. */
type JobStamp = { at: number | null; notSeen: boolean };
let jobsCached: { at: number; stamps: Record<string, JobStamp> } | null = null;
let jobsReading: Promise<Record<string, JobStamp>> | null = null;
async function jobStamps(now: number): Promise<Record<string, JobStamp>> {
  if (jobsCached && now - jobsCached.at < CACHE_MS) return jobsCached.stamps;
  jobsReading ??= Promise.all(HEARTBEAT_JOBS.map(async j => {
    const r = await newestRead(T.api_health, 'last_ok_at', undefined, j.heartbeat);
    return [j.ageKey as string, { at: r.at, notSeen: !r.failed && !r.found }] as const;
  }))
    .then(rows => { const s = Object.fromEntries(rows); jobsCached = { at: Date.now(), stamps: s }; return s; })
    .finally(() => { jobsReading = null; });
  return jobsReading;
}
export async function jobAges(now: number = Date.now()): Promise<Record<string, number | null>> {
  const stamps = await jobStamps(now);
  return Object.fromEntries(Object.entries(stamps).map(([k, s]) => [k, s.at === null ? null : Math.max(0, Math.round((Date.now() - s.at) / 1000))]));
}

/** NOT SEEN YET: the `ageKey`s of heartbeat jobs whose read SUCCEEDED and found no row at all, so the job has never run on this database (right after a release a new job is empty until its first run:
 *  the trial reminder until 01:00 UTC, the job watch until its outside job exists). Their age is null in data_age like an unreadable one; this list is what tells the two apart, so the freshness
 *  workflow can show them without raising its issue. A job that ran and only failed has a row and is NOT listed (its null stays unknown); a failed read is NOT listed. Same read as jobAges (one a minute). */
/* P0 (PM 2026-12-25) and QA's rule (heartbeatNeverRan): "not seen yet" lasts while the server has been up for less than THAT JOB's own limit, and never past 48 hours. After that the job is no longer listed,
 * so its null counts as unknown and the freshness workflow raises its issue once (it comments again only when the state changes). The same uptime rule as the job watch (lib/scheduledJobs.ts classifyJobs). */
export const NOT_SEEN_GRACE_MS = 48 * 60 * 60_000;
export async function jobsNotSeen(now: number = Date.now(), uptimeMs: number = process.uptime() * 1000): Promise<string[]> {
  const limitMs = new Map(HEARTBEAT_JOBS.map(j => [j.ageKey as string, Math.min(NOT_SEEN_GRACE_MS, (j.staleAfterS ?? Infinity) * 1000)]));
  if (![...limitMs.values()].some(ms => uptimeMs < ms)) return [];
  const stamps = await jobStamps(now);
  return Object.entries(stamps).filter(([k, s]) => s.notSeen && uptimeMs < (limitMs.get(k) ?? NOT_SEEN_GRACE_MS)).map(([k]) => k).sort();
}

/** THE JOB WATCH'S READ: the time of the newest sign of life of EVERY job that has a limit in lib/scheduledJobs.json, keyed by the job's `ageKey`, with the SAME definitions /api/health reports (news: last OK `news:store` run, else the newest stored story; calendar: its snapshot;
 *  usage alarm: last OK run; alert scan: last run; every heartbeat job: last OK run). null = a read FAILED, so the job watch answers 503 instead of calling every job fine or stopped; a key with no row maps to null at. Not cached: it runs every five minutes, behind the cron secret. */
export async function readJobStamps(): Promise<Record<string, number | null> | null> {
  const heart = HEARTBEAT_JOBS.filter(j => j.staleAfterS != null && j.id !== 'jobs-watch');
  const [newsRan, newsStored, econ, alarm, alert, hearts] = await Promise.all([
    newestRead(T.api_health, 'last_ok_at', undefined, SRC.news),
    newestRead(T.news, 'created_at'),
    newestRead(T.econ_snapshot, 'updated_at'),
    newestRead(T.api_health, 'last_ok_at', undefined, SRC.alarm),
    newestRead(T.api_health, 'updated_at', undefined, SRC.alert),
    readHeartbeatRows(heart.map(j => j.heartbeat as string)),
  ]);
  if (newsRan.failed || (newsRan.at === null && newsStored.failed) || econ.failed || alarm.failed || alert.failed || !hearts) return null;
  const out: Record<string, number | null> = { news_s: newsRan.at ?? newsStored.at, econ_s: econ.at, alarm_s: alarm.at, alert_s: alert.at };
  for (const j of heart) out[j.ageKey as string] = hearts[j.heartbeat as string] ?? null;
  return out;
}

/** The last OK run per heartbeat source, in one read: null when the read FAILED, a source with no row maps to null. */
async function readHeartbeatRows(sources: string[]): Promise<Record<string, number | null> | null> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => { timer = setTimeout(() => { ac.abort(); resolve(null); }, READ_TIMEOUT_MS); });
  try {
    const result = await Promise.race([getSupabaseAdmin().from(T.api_health).select('source,last_ok_at').in('source', sources).retry(false).abortSignal(ac.signal), timedOut]);
    if (!result || result.error) return null;
    const out: Record<string, number | null> = Object.fromEntries(sources.map(s => [s, null]));
    for (const row of (result.data as Array<{ source: string; last_ok_at: string | null }> | null) ?? []) { const at = Date.parse(String(row.last_ok_at ?? '')); out[row.source] = Number.isFinite(at) ? at : null; }
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
