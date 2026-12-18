/* Server only. Builds the list of Hyperliquid accounts the Arena's liquidation bands track, and stores it (lhq_hl_census).
 *
 * The venue's leaderboard is one undocumented JSON file of about 40 MB. The web service has 512 MB, so it is never held whole and never passed to
 * JSON.parse: lib/hlLeaderboard.ts reads it in chunks and keeps only the largest accounts. Memory stays at one chunk plus a few thousand small records.
 *
 * Vaults are left out by asking the venue's own vault endpoint about the largest accounts in order (weight 20, so one every four seconds, about
 * 300 of the 1,200 a minute the venue allows per address): 1,100 accounts take about 75 minutes, which is why this runs in the background after the
 * cron route has answered. If the leaderboard looks wrong, or no vault turns up among the 100 largest accounts (vaults sit among the largest on the
 * venue; the first is about rank 12, so none in the first 100 means the check is not working), nothing is written and the last good list stays. */
import 'server-only';
import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { HL_INFO_URL } from './hyperliquid.ts';
import { topLeaderboard, type Account } from './hlLeaderboard.ts';

const LEADERBOARD = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';
/* Production keeps the top 1,100 (about 75 minutes of vault checks). Every other service keeps 50 (about 4 minutes): dev is a free service that sleeps when idle and would kill a longer run, and it only ever sweeps 20 of them (lib/hlSweep.ts). */
const PROD = process.env.NEXT_PUBLIC_APP_ENV === 'prod';
const TARGET = PROD ? 1100 : 50;
const MIN_KEPT = PROD ? 500 : 20;
const CANDIDATES = 1500;
const GAP_MS = 4000;
const MIN_ROWS = 5000;

async function isVault(address: string): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const r = await fetch(HL_INFO_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'vaultDetails', vaultAddress: address }), signal: AbortSignal.timeout(15000) });
    if (r.status === 429) { await new Promise(res => setTimeout(res, 30_000)); continue; }
    if (!r.ok) throw new Error(`Hyperliquid ${r.status}`);
    const d = (await r.json()) as { name?: unknown; leader?: unknown } | null;
    return !!d && typeof d === 'object' && !!(d.name || d.leader);
  }
  throw new Error('rate limited five times');
}

let running = false;

/** Starts a census in the background; false when one is already running. Never throws: a failed run writes nothing. */
export function startCensus(): boolean {
  if (running) return false;
  running = true;
  runCensus().catch(e => console.error('hl-census failed:', e instanceof Error ? e.message : e)).finally(() => { running = false; });
  return true;
}

async function runCensus(): Promise<void> {
  const res = await fetch(LEADERBOARD, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok || !res.body) throw new Error(`leaderboard answered ${res.status}`);
  const { top, rows } = await topLeaderboard(res.body, CANDIDATES);
  if (rows < MIN_ROWS) throw new Error(`leaderboard has ${rows} usable rows: the format may have changed`);
  const kept: Account[] = [];
  let vaults = 0, errors = 0, checked = 0;
  for (const a of top) {
    if (kept.length >= TARGET) break;
    checked += 1;
    try { if (await isVault(a.address)) vaults += 1; else kept.push(a); } catch { errors += 1; /* unknown is not "not a vault": left out */ }
    if (checked === 100 && vaults === 0) throw new Error('no vault among the 100 largest accounts: the vault check is not working');
    await new Promise(r => setTimeout(r, GAP_MS));
  }
  if (kept.length < MIN_KEPT) throw new Error(`only ${kept.length} accounts kept`);
  const db = getSupabaseAdmin();
  const startedAt = new Date().toISOString();
  const up = await db.from(T.hl_census).upsert(kept.map(a => ({ address: a.address, balance_usd: a.balance, updated_at: startedAt })), { onConflict: 'address' });
  if (up.error) throw new Error(up.error.message);
  const del = await db.from(T.hl_census).delete().lt('updated_at', startedAt);
  if (del.error) throw new Error(del.error.message);
  console.log(`hl-census: rows ${rows}, checked ${checked}, vaults ${vaults}, errors ${errors}, kept ${kept.length}`);
}
