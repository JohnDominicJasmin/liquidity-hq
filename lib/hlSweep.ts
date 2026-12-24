/* Server only. Keeps the latest positions of the tracked Hyperliquid accounts in memory and refreshes them in the background.
 *
 * WHO IS TRACKED. The census table (lhq_hl_census), rebuilt once a day by /api/hl-census: the largest accounts on the venue's leaderboard
 * with vaults taken out. Production sweeps all of them; every other service sweeps 20, because dev, qa and staging share one outbound address and
 * the venue's limit is per address (1,200 weight a minute; one account is weight 2).
 *
 * WARM WITHOUT A VISITOR (2026-12-24). On production the market ingest job (app/api/market/ingest, every five minutes) also asks for the snapshot, so a sweep starts when the data is fifteen minutes old whether or not anybody is on the site; before, the first visitor after a quiet stretch met "not available" for the 12.5 minutes a sweep takes (the levels route refuses data older than 40 minutes).
 * HOW IT REFRESHES. The first request after the data is older than fifteen minutes starts a sweep and is answered with what there is (nothing yet,
 * or the last sweep). A sweep asks four accounts a second, about 40% of the limit while it runs; 3,000 accounts take about 12.5 minutes, so with a refresh every 15 minutes it is running most of the time, and a request that arrives while one runs starts nothing (the `running` guard). Nobody is waiting
 * on it, and a failed account is skipped, never counted as empty. */
import 'server-only';
import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { HL_INFO_URL, parseHlAssetCtxs } from './hyperliquid.ts';
import { parseHlPositions, type HlPos } from './hlLevels.ts';

const REFRESH_MS = 15 * 60 * 1000;
const RETRY_MS = 60 * 1000;
const CENSUS_MS = 30 * 60 * 1000;
const PER_SECOND = 4;
const OTHER_ENV_ACCOUNTS = 20;

interface Snapshot { at: number; marks: Map<string, number>; positions: HlPos[]; accounts: number }

let snap: Snapshot | null = null;
let running = false;
let lastTry = 0;
let census: { at: number; list: string[] } | null = null;

async function post(body: unknown): Promise<unknown> {
  const r = await fetch(HL_INFO_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`Hyperliquid ${r.status}`);
  return r.json();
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
  const ctx = parseHlAssetCtxs(await post({ type: 'metaAndAssetCtxs' }));
  const marks = new Map(ctx.prices.map(p => [p.name, p.price]));
  const positions: HlPos[] = [];
  let ok = 0;
  for (let i = 0; i < list.length; i += PER_SECOND) {
    const started = Date.now();
    await Promise.all(list.slice(i, i + PER_SECOND).map(async addr => {
      try { positions.push(...parseHlPositions(await post({ type: 'clearinghouseState', user: addr }))); ok += 1; } catch { /* skipped, not empty */ }
    }));
    const wait = 1000 - (Date.now() - started);
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
  }
  /* A sweep that reached fewer than half of the tracked accounts (the venue's limit was hit, or it was down) is NOT shown as current: the bands would draw a fraction of the money as if it were all of it. The last good sweep stays until it is too old (app/api/hl-levels/route.ts). */
  if (ok >= Math.ceil(list.length / 2)) snap = { at: Date.now(), marks, positions, accounts: ok };
}

/** The latest snapshot (or null while the first sweep runs), starting a sweep when it is old and none is running. */
export function hlSnapshot(): Snapshot | null {
  if (!running && Date.now() - lastTry > RETRY_MS && (!snap || Date.now() - snap.at > REFRESH_MS)) {
    running = true;
    lastTry = Date.now();
    sweep().catch(() => { /* the next request tries again */ }).finally(() => { running = false; });
  }
  return snap;
}
