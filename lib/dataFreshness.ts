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

/** The newest timestamp in `column`, or null. `ath` is left out of the market table: page requests write that row, so it stays new
 *  when the scheduled job is dead. */
async function newest(table: string, column: 'created_at' | 'updated_at' | 'last_ok_at', skipKey?: string, onlySource?: string): Promise<number | null> {
  const ac = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timedOut = new Promise<null>((resolve) => { timer = setTimeout(() => { ac.abort(); resolve(null); }, READ_TIMEOUT_MS); });
  try {
    let query = getSupabaseAdmin().from(table).select(column);
    if (skipKey) query = query.neq('key', skipKey);
    if (onlySource) query = query.eq('source', onlySource);
    const result = await Promise.race([query.order(column, { ascending: false }).limit(1).retry(false).abortSignal(ac.signal), timedOut]);
    if (!result || result.error) return null;
    const row = (result.data as Record<string, unknown>[] | null)?.[0];
    const at = Date.parse(String(row?.[column] ?? ''));
    return Number.isFinite(at) ? at : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function readStamps(): Promise<Stamps> {
  /* THE NEWS AGE IS THE LAST SUCCESSFUL RUN, NOT THE NEWEST INSERT (hunt H1). The ingest skips stories it already holds, so a quiet stretch with nothing new made a live job read as dead. `news:store` is written by every
     run that reached the table; until it has a row (or if its read fails) the old reading, the newest stored story, stands in. */
  const [news, econ, market] = await Promise.all([
    Promise.all([newest(T.api_health, 'last_ok_at', undefined, 'news:store'), newest(T.news, 'created_at')]).then(([ranAt, storedAt]) => ranAt ?? storedAt),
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
    alarmReading ??= newest(T.api_health, 'last_ok_at', undefined, 'usage-alarm')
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
    scanReading ??= Promise.all([newest(T.api_health, 'updated_at', undefined, 'alert:pass'), newest(T.api_health, 'updated_at', undefined, 'signals-track')])
      .then(([alert, signals]) => { const s = { alert, signals }; scanCached = { at: Date.now(), stamps: s }; return s; })
      .finally(() => { scanReading = null; });
    stamps = await scanReading;
  }
  const age = (at: number | null): number | null => (at === null ? null : Math.max(0, Math.round((Date.now() - at) / 1000)));
  return { alert_s: age(stamps.alert), signals_s: age(stamps.signals) };
}

/** The age, in seconds, of the last run of every job that writes a heartbeat row at each run (lib/scheduledJobs.json: the strategy fire log, the outcome resolver, the AI refund retry, the trial reminder), keyed by the job's `ageKey`.
 *  AGES ONLY: no counts, no job detail. null = no row yet or the read failed (unknown, never 0). THE HEARTBEAT, NOT THE LAST WORK DONE: a quiet hour writes nothing, a job that ran writes its row. Cached for a minute, one read in flight, like the rest;
 *  /api/health is public. Added after the 2026-11-30 outage, when the scheduler switched jobs off and nothing said so. */
let jobsCached: { at: number; stamps: Record<string, number | null> } | null = null;
let jobsReading: Promise<Record<string, number | null>> | null = null;
export async function jobAges(now: number = Date.now()): Promise<Record<string, number | null>> {
  let stamps = jobsCached && now - jobsCached.at < CACHE_MS ? jobsCached.stamps : null;
  if (!stamps) {
    jobsReading ??= Promise.all(HEARTBEAT_JOBS.map(async j => [j.ageKey as string, await newest(T.api_health, 'updated_at', undefined, j.heartbeat)] as const))
      .then(rows => { const s = Object.fromEntries(rows); jobsCached = { at: Date.now(), stamps: s }; return s; })
      .finally(() => { jobsReading = null; });
    stamps = await jobsReading;
  }
  return Object.fromEntries(Object.entries(stamps).map(([k, at]) => [k, at === null ? null : Math.max(0, Math.round((Date.now() - at) / 1000))]));
}
