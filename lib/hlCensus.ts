/* Server only. Builds the list of Hyperliquid accounts the Arena's liquidation bands track, and stores it (lhq_hl_census).
 *
 * The venue's leaderboard is one undocumented JSON file of about 40 MB. The web service has 512 MB, so it is never held whole and never passed to
 * JSON.parse: lib/hlLeaderboard.ts reads it in chunks and keeps only the largest accounts. Memory stays at one chunk plus a few thousand small records.
 *
 * Vaults are left out by asking the venue's own vault endpoint about the largest accounts in order (weight 20, so one every four seconds, about
 * 300 of the 1,200 a minute the venue allows per address). 1,100 accounts took about 75 minutes; production now keeps 3,000, which would be about three
 * and a half hours, so an account the table already holds (checked on an earlier run, and a vault never changes back) is NOT asked about again: only the
 * newcomers are (about 1,900 on the first run, about two hours; a few a day after that), and each batch of 100 vetted newcomers is written as it is
 * found, so a restart in the middle keeps the work. This runs in the background after the cron route has answered. If the leaderboard looks wrong, or no vault turns up among the 100 largest accounts (vaults sit among the largest on the
 * venue; the first is about rank 12, so none in the first 100 means the check is not working), nothing is written and the last good list stays. */
import 'server-only';
import { getSupabaseAdmin } from './supabase-admin.ts';
import { T } from './tables.ts';
import { selectAllRows } from './selectAllRows.ts';
import { HL_INFO_URL } from './hyperliquid.ts';
import { topLeaderboard, type Account } from './hlLeaderboard.ts';

const LEADERBOARD = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';
/* Production keeps the top 3,000 (owner 2026-12-21; was 1,100). Every other service keeps 50 (about 4 minutes): dev is a free service that sleeps when idle and would kill a longer run, and it only ever sweeps 20 of them (lib/hlSweep.ts). */
const PROD = process.env.NEXT_PUBLIC_APP_ENV === 'prod';
const TARGET = PROD ? 3000 : 50;
const MIN_KEPT = PROD ? 1500 : 20;
/* The largest 3,800 leaderboard accounts are read so that, after the vaults (about one in ten near the top) are taken out, 3,000 are left. */
const CANDIDATES = PROD ? 3800 : 1500;
const SAVE_EVERY = 100;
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
  const db = getSupabaseAdmin();
  const startedAt = new Date().toISOString();
  /* Accounts the table already holds were checked on an earlier run and are not asked about again. */
  const known = new Set<string>();
  /* H1: READ TO THE END. One database answer stops at 1,000 rows and production tracks about 3,000, so the plain read missed most of them and every run asked the venue again about accounts it already knew. */
  const have = await selectAllRows('hl-census:known', 'address', () => db.from(T.hl_census).select('address'));
  if (have.error) throw new Error(have.error.message);
  for (const r of have.data ?? []) known.add(r.address as string);
  const kept: Account[] = [];
  let pending: Account[] = [];
  const save = async (rows: Account[]) => {
    if (!rows.length) return;
    const w = await db.from(T.hl_census).upsert(rows.map(a => ({ address: a.address, balance_usd: a.balance, updated_at: startedAt })), { onConflict: 'address' });
    if (w.error) throw new Error(w.error.message);
  };
  let vaults = 0, errors = 0, checked = 0, asked = 0;
  for (const a of top) {
    if (kept.length >= TARGET) break;
    checked += 1;
    if (known.has(a.address)) { kept.push(a); continue; }
    asked += 1;
    try { if (await isVault(a.address)) vaults += 1; else { kept.push(a); pending.push(a); } } catch { errors += 1; /* unknown is not "not a vault": left out */ }
    if (pending.length >= SAVE_EVERY) { await save(pending); pending = []; }
    if (checked === 100 && vaults === 0 && asked > 0 && asked === checked) throw new Error('no vault among the 100 largest accounts: the vault check is not working');
    await new Promise(r => setTimeout(r, GAP_MS));
  }
  await save(pending);
  if (kept.length < MIN_KEPT) throw new Error(`only ${kept.length} accounts kept`);
  const up = await db.from(T.hl_census).upsert(kept.map(a => ({ address: a.address, balance_usd: a.balance, updated_at: startedAt })), { onConflict: 'address' });
  if (up.error) throw new Error(up.error.message);
  const del = await db.from(T.hl_census).delete().lt('updated_at', startedAt);
  if (del.error) throw new Error(del.error.message);
  console.log(`hl-census: rows ${rows}, checked ${checked}, asked ${asked}, vaults ${vaults}, errors ${errors}, kept ${kept.length}`);
}
