/* Server only. Keeps the latest positions of the tracked Hyperliquid accounts in memory and refreshes them in the background.
 *
 * WHO IS TRACKED. The census table (lhq_hl_census), rebuilt once a day by /api/hl-census: the largest accounts on the venue's leaderboard
 * with vaults taken out. Production sweeps all of them; every other service sweeps 20, because dev, qa and staging share one outbound address and
 * the venue's limit is per address (1,200 weight a minute; one account is weight 2).
 *
 * WARM WITHOUT A VISITOR (2026-12-24). On production the market ingest job (app/api/market/ingest, every five minutes) also asks for the snapshot, so a sweep starts when the data is twenty-two minutes old whether or not anybody is on the site; before, the first visitor after a quiet stretch met "not available" for the 12.5 minutes a sweep takes (the levels route refuses data older than 40 minutes).
 * HOW IT REFRESHES. The first request after the data is older than twenty-two minutes starts a sweep and is answered with what there is (nothing yet,
 * or the last sweep). A sweep asks four accounts a second, about 40% of the limit while it runs; 3,000 accounts take about 12.5 minutes, so with a refresh every 22 minutes it is running about a third of the time, and a request that arrives while one runs starts nothing (the `running` guard). Nobody is waiting
 * on it, and a failed account is skipped, never counted as empty. */
import 'server-only';
import https from 'node:https';
import { getSupabaseAdmin } from './supabase-admin.ts';
import { reportHealth, healthError } from './apiHealth.ts';
import { T } from './tables.ts';
import { HL_INFO_URL, parseHlAssetCtxs } from './hyperliquid.ts';
import { parseHlPositions, type HlPos } from './hlLevels.ts';

/* TWENTY-TWO MINUTES BETWEEN SWEEPS (PM 2026-12-24, the outgoing-traffic budget): a sweep of 3,000 accounts sends about 0.62 MB, so the month stays near 0.73 GB sent (1,167 sweeps) where fifteen minutes would send 1.0 GB at the same account count. The oldest data a visitor can meet is the 12.5-minute sweep + 22 + the up to 5 minutes until the next check = 39.5 minutes, under the route's 45. */
const REFRESH_MS = 22 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const CENSUS_MS = 30 * 60 * 1000;
const PER_SECOND = 4;
const OTHER_ENV_ACCOUNTS = 20;

interface Snapshot { at: number; marks: Map<string, number>; positions: HlPos[]; accounts: number }

/* THE LAST GOOD SWEEP SURVIVES A RESTART (PM 2026-12-24): after a good sweep the snapshot is also written to its own table (lhq_hl_snapshot, key `positions`: service role only, row security on, no policy, no grant for anon or authenticated), and a fresh server reads it ONCE at its first need, so a deploy or restart no longer leaves the layer empty for the 12.5 minutes of the first sweep.
 *  - PRODUCTION ONLY, both ways: dev, qa and staging never write to or read from this row.
 *  - Only what the bands need: coin, side, size in whole USD, liquidation price to seven significant digits, and the marks; no account address is stored. One snapshot is about 0.22 MB (about 8,600 positions as arrays; 0.59 MB as objects).
 *  - THE STORED TIME IS THE SWEEP'S (`at`, in the payload), never the time of the write or of the loading: a restored snapshot is as old as its sweep, and the levels route refuses it past its own limit. It is also refused here past RESTORE_MAX_MS or from the future.
 *  - A sweep that reached fewer than half of the accounts is never a snapshot, so it is never stored. A failed or slow write or read changes nothing for the visitor or the sweep. */
const STORE_KEY = 'positions';
/* The same limit as the levels route (STALE_MS in app/api/hl-levels/route.ts): older than this is not shown, so it is not worth loading. */
const RESTORE_MAX_MS = 45 * 60 * 1000;
const RESTORE_TIMEOUT_MS = 5000;
const persists = (): boolean => process.env.NEXT_PUBLIC_APP_ENV === 'prod';
/* The heartbeat is production's alone: dev, qa and staging sweep 20 accounts on a visitor's request, which must never move the line the health endpoint and the freshness watch read. */
const heartbeats = persists;

function pack(s: Snapshot): unknown {
  return { v: 1, accounts: s.accounts, marks: Object.fromEntries(s.marks), pos: s.positions.map(p => [p.coin, p.side === 'long' ? 1 : 0, Math.round(p.usd), Number(p.liq.toPrecision(7))]) };
}

/** One upsert of the last good sweep: the payload and the SWEEP's own time in its own column (`swept_at`); `updated_at` is only when the row was written. Throws on a database error (the caller swallows it). */
async function writeStored(s: Snapshot): Promise<void> {
  const { error } = await getSupabaseAdmin({ deadline: true }).from(T.hl_snapshot).upsert({ key: STORE_KEY, payload: pack(s), swept_at: new Date(s.at).toISOString(), updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
}

/** The stored row as `{ payload, sweptAt }`, null when there is none, 'error' when the read failed. */
async function readStored(): Promise<{ payload: unknown; sweptAt: number } | null | 'error'> {
  try {
    const { data, error } = await getSupabaseAdmin({ deadline: true }).from(T.hl_snapshot).select('payload, swept_at').eq('key', STORE_KEY).maybeSingle();
    if (error) return 'error';
    if (!data) return null;
    const at = Date.parse(String((data as { swept_at?: unknown }).swept_at ?? ''));
    return Number.isFinite(at) ? { payload: (data as { payload: unknown }).payload, sweptAt: at } : 'error';
  } catch {
    return 'error';
  }
}

/** A stored snapshot back into memory, or null when it is not a snapshot this code wrote, is from the future, or is older than RESTORE_MAX_MS. `at` is the row's `swept_at` (the sweep's time), never the time of the load. Rows that do not parse are dropped one by one. */
export function unpackHlSnapshot(x: unknown, at: number, now: number): Snapshot | null {
  const o = x as { v?: unknown; accounts?: unknown; marks?: unknown; pos?: unknown } | null;
  if (!o || typeof o !== 'object' || o.v !== 1) return null;
  const accounts = o.accounts;
  if (!Number.isFinite(at) || at > now + 60_000 || now - at > RESTORE_MAX_MS) return null;
  if (typeof accounts !== 'number' || !Number.isFinite(accounts) || accounts < 1) return null;
  if (!o.marks || typeof o.marks !== 'object' || !Array.isArray(o.pos)) return null;
  const marks = new Map<string, number>();
  for (const [k, v] of Object.entries(o.marks as Record<string, unknown>)) if (typeof v === 'number' && Number.isFinite(v) && v > 0) marks.set(k, v);
  if (marks.size === 0) return null;
  const positions: HlPos[] = [];
  for (const r of o.pos as unknown[]) {
    if (!Array.isArray(r) || typeof r[0] !== 'string' || (r[1] !== 0 && r[1] !== 1)) continue;
    const usd = r[2], liq = r[3];
    if (typeof usd !== 'number' || typeof liq !== 'number' || !(usd > 0) || !(liq > 0) || !Number.isFinite(usd) || !Number.isFinite(liq)) continue;
    positions.push({ coin: r[0], side: r[1] === 1 ? 'long' : 'short', usd, liq });
  }
  return { at, marks, positions, accounts };
}

let snap: Snapshot | null = null;
let running = false;
let lastTry = 0;
let census: { at: number; list: string[] } | null = null;

/* THE SWEEP'S REQUESTS ARE SENT LEAN (PM 2026-12-24): through node:https on one keep-alive agent with only the headers the venue needs (host and connection are the agent's own; content-type and content-length are ours). fetch added accept, accept-language, sec-fetch-mode, user-agent and accept-encoding by itself: 322 bytes went out per account, now 207 (measured on the wire, TLS bytes, 80 accounts). No accept-encoding: the venue answers uncompressed whatever is asked, so asking only costs bytes. Outgoing traffic is billed; incoming is not. */
function post(agent: https.Agent, body: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = https.request(HL_INFO_URL, { method: 'POST', agent, headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }, signal: AbortSignal.timeout(8000) }, res => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) { reject(new Error(`Hyperliquid ${res.statusCode}`)); return; }
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.end(data);
  });
}

async function loadCensus(): Promise<string[]> {
  if (census && Date.now() - census.at < CENSUS_MS) return census.list;
  const { data, error } = await getSupabaseAdmin().from(T.hl_census).select('address').order('balance_usd', { ascending: false }).limit(3000);
  if (error) throw new Error(error.message);
  let list = (data ?? []).map(r => r.address as string);
  if (process.env.NEXT_PUBLIC_APP_ENV !== 'prod') list = list.slice(0, OTHER_ENV_ACCOUNTS);
  census = { at: Date.now(), list };
  return list;
}

async function sweep(): Promise<void> {
  const list = await loadCensus();
  if (list.length === 0) return;
  /* ONE KEEP-ALIVE AGENT FOR THE WHOLE SWEEP, DESTROYED WHEN IT ENDS (its sockets do not outlive the sweep, whatever happens). */
  const agent = new https.Agent({ keepAlive: true, maxSockets: PER_SECOND });
  try {
    const ctx = parseHlAssetCtxs(await post(agent, { type: 'metaAndAssetCtxs' }));
    const marks = new Map(ctx.prices.map(p => [p.name, p.price]));
    const positions: HlPos[] = [];
    let ok = 0;
    for (let i = 0; i < list.length; i += PER_SECOND) {
      const started = Date.now();
      await Promise.all(list.slice(i, i + PER_SECOND).map(async addr => {
        try { positions.push(...parseHlPositions(await post(agent, { type: 'clearinghouseState', user: addr }))); ok += 1; } catch { /* skipped, not empty */ }
      }));
      const wait = 1000 - (Date.now() - started);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
    }
    /* A sweep that reached fewer than half of the tracked accounts (the venue's limit was hit, or it was down) is NOT shown as current: the bands would draw a fraction of the money as if it were all of it. The last good sweep stays until it is too old (app/api/hl-levels/route.ts). */
    /* THE SWEEP'S OWN HEARTBEAT (api_health source 'hl-sweep', read by /api/health as data_age.hl_sweep_s): an ok row for a good sweep, a not-ok row for one that reached fewer than half of the accounts, so a sweep that keeps failing is seen as an age that grows past its limit. */
    if (heartbeats()) reportHealth('hl-sweep', 'market', ok >= Math.ceil(list.length / 2), `${ok} of ${list.length} accounts`, ok);
    if (ok >= Math.ceil(list.length / 2)) {
      snap = { at: Date.now(), marks, positions, accounts: ok };
      /* Stored for the next start (production only); never awaited, never able to fail the sweep. */
      if (persists()) { try { void writeStored(snap).catch(() => { /* a failed write (or a table that is not there yet) changes nothing */ }); } catch { /* neither does a synchronous one */ } }
    }
  } finally {
    agent.destroy();
  }
}

let restoreStarted = false;
let restoring = false;

/** Reads the stored snapshot once, at the first need. Never throws, never waits longer than RESTORE_TIMEOUT_MS, never replaces a snapshot a sweep has made meanwhile. */
async function restore(): Promise<void> {
  try {
    const read = await Promise.race([readStored(), new Promise<'error'>(r => setTimeout(() => r('error'), RESTORE_TIMEOUT_MS))]);
    if (read === 'error' || read === null) return;
    const restored = unpackHlSnapshot(read.payload, read.sweptAt, Date.now());
    if (restored && !snap) snap = restored;
  } catch { /* an unreadable store is the same as none */ }
}

function maybeSweep(): void {
  if (!running && Date.now() - lastTry > RETRY_MS && (!snap || Date.now() - snap.at > REFRESH_MS)) {
    running = true;
    lastTry = Date.now();
    sweep().catch((e) => { if (heartbeats()) reportHealth('hl-sweep', 'market', false, healthError(e)); /* the next request tries again */ }).finally(() => { running = false; });
  }
}

/** The latest snapshot (or null while the first sweep runs), starting a sweep when it is old and none is running. On production a fresh server first looks for the stored snapshot (once) and only then decides whether a sweep is due. */
export function hlSnapshot(): Snapshot | null {
  if (!restoreStarted) {
    restoreStarted = true;
    if (persists()) { restoring = true; void restore().finally(() => { restoring = false; maybeSweep(); }); return snap; }
  }
  if (!restoring) maybeSweep();
  return snap;
}
