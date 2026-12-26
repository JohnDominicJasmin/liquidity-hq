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
import { T } from './tables.ts';
import { selectAllRows } from './selectAllRows.ts';
import { HL_INFO_URL, parseHlAssetCtxs } from './hyperliquid.ts';
import { parseHlPositions, type HlPos } from './hlLevels.ts';

/* TWENTY-TWO MINUTES BETWEEN SWEEPS (PM 2026-12-24, the outgoing-traffic budget): a sweep of 3,000 accounts sends about 0.62 MB, so the month stays near 0.73 GB sent (1,167 sweeps) where fifteen minutes would send 1.0 GB at the same account count. The oldest data a visitor can meet is the 12.5-minute sweep + 22 + the up to 5 minutes until the next check = 39.5 minutes, under the route's 45. */
const REFRESH_MS = 22 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const CENSUS_MS = 30 * 60 * 1000;
const PER_SECOND = 4;
/* WHEN THE VENUE LIMITS US THE SWEEP STOPS (review of the batch, PM 2026-12-25): twenty requests in a row without one good answer (counted by whole batches of four: a 429, any other status, a timeout) end the sweep at once, the last good snapshot stays, and nothing starts again for fifteen minutes. Without it a limited venue got the whole 3,000 requests at 4 a second, ending under half, and the next one a few minutes later. The age of the last good sweep keeps growing meanwhile, so it stays visible. */
const STOP_AFTER_FAILS = 20;
const HOLD_MS = 15 * 60 * 1000;
/* WITH NO SNAPSHOT AT ALL THE WAIT STARTS SHORT (PM 2026-12-25): a blip right after a deploy must not leave the bands empty for a quarter of an hour. With a snapshot the wait is the full 15 minutes; without one it is 2, then 5, then 15 minutes, and a good sweep resets the steps. */
const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];
const OTHER_ENV_ACCOUNTS = 20;
/* H1: THE SWEEP'S OWN CAP, the richest tracked accounts by balance. The census table is read to the end in pages (one database answer stops at 1,000 rows; production tracks about 3,000), then cut here. */
const SWEEP_MAX_ACCOUNTS = 3000;

interface Snapshot { at: number; marks: Map<string, number>; positions: HlPos[]; accounts: number }

let snap: Snapshot | null = null;
let running = false;
let lastTry = 0;
let holdUntil = 0;
let missesWithoutSnap = 0;
/* Row 205: how the last sweep ended, so the market ingest job can report it (a sweep that keeps missing used to say nothing until the layer aged out). */
let lastRun: { at: number; reached: number; tracked: number; stopped: boolean } | null = null;

function holdAfterMiss(): void {
  let wait = HOLD_MS;
  if (!snap) { wait = EMPTY_HOLDS_MS[Math.min(missesWithoutSnap, EMPTY_HOLDS_MS.length - 1)]; missesWithoutSnap += 1; }
  holdUntil = Date.now() + wait;
}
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
  const { data, error } = await selectAllRows('hl-sweep:census', 'address', () => getSupabaseAdmin().from(T.hl_census).select('address, balance_usd'));
  if (error) throw new Error(error.message);
  let list = [...(data ?? [])].sort((a, b) => (Number(b.balance_usd) || 0) - (Number(a.balance_usd) || 0)).slice(0, SWEEP_MAX_ACCOUNTS).map(r => r.address as string);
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
    let failsInARow = 0;
    for (let i = 0; i < list.length; i += PER_SECOND) {
      const started = Date.now();
      const okBefore = ok;
      const batch = list.slice(i, i + PER_SECOND);
      await Promise.all(batch.map(async addr => {
        try { positions.push(...parseHlPositions(await post(agent, { type: 'clearinghouseState', user: addr }))); ok += 1; } catch { /* skipped, not empty */ }
      }));
      /* a batch with no good answer adds its size to the run of misses; any good answer ends the run */
      failsInARow = ok === okBefore ? failsInARow + batch.length : 0;
      if (failsInARow >= STOP_AFTER_FAILS) { lastRun = { at: Date.now(), reached: ok, tracked: list.length, stopped: true }; holdAfterMiss(); return; }
      const wait = 1000 - (Date.now() - started);
      if (wait > 0) await new Promise(r => setTimeout(r, wait));
    }
    /* A sweep that reached fewer than half of the tracked accounts (the venue's limit was hit, or it was down) is NOT shown as current: the bands would draw a fraction of the money as if it were all of it. The last good sweep stays until it is too old (app/api/hl-levels/route.ts). */
    /* UNDER HALF IS A MISS AND WAITS LIKE ONE: without the hold the next tick started all ~3,000 requests again at once against a venue that had just refused most of them. */
    lastRun = { at: Date.now(), reached: ok, tracked: list.length, stopped: false };
    if (ok >= Math.ceil(list.length / 2)) { snap = { at: Date.now(), marks, positions, accounts: ok }; missesWithoutSnap = 0; } else holdAfterMiss();
  } finally {
    agent.destroy();
  }
}

/** Row 205: the last good sweep (its time and how many accounts it reached) and how the last sweep ended, for the ingest job's health line. Reads only. */
export function hlSweepStatus(): { lastGoodAt: number | null; goodAccounts: number | null; lastRun: { at: number; reached: number; tracked: number; stopped: boolean } | null; running: boolean } {
  return { lastGoodAt: snap?.at ?? null, goodAccounts: snap?.accounts ?? null, lastRun, running };
}

/** The latest snapshot (or null while the first sweep runs), starting a sweep when it is old and none is running. */
export function hlSnapshot(): Snapshot | null {
  if (!running && Date.now() >= holdUntil && Date.now() - lastTry > RETRY_MS && (!snap || Date.now() - snap.at > REFRESH_MS)) {
    running = true;
    lastTry = Date.now();
    sweep().catch(() => { holdAfterMiss(); /* the next try waits */ }).finally(() => { running = false; });
  }
  return snap;
}
