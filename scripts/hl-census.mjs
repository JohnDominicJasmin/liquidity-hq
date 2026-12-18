#!/usr/bin/env node
/* Builds the list of Hyperliquid accounts the Arena's liquidation bands track, and posts it to /api/hl-census.
 *
 * Takes the largest accounts on the venue's leaderboard, drops vaults (asked of the venue's own vault endpoint), keeps the top TARGET and
 * sends their addresses and balances. Run daily by .github/workflows/hl-census.yml; run it with --dry to print counts and send nothing.
 *
 * The leaderboard file is undocumented and about 40 MB, which is why this runs on a runner and not in the web process. If it cannot be read,
 * or the vault check looks broken, this exits non-zero and sends nothing: the server keeps the last good list.
 *
 * Env: CENSUS_URL (the /api/hl-census address), CRON_SECRET (the header the route checks). Neither is needed with --dry. */
const LEADERBOARD = 'https://stats-data.hyperliquid.xyz/Mainnet/leaderboard';
const INFO = 'https://api.hyperliquid.xyz/info';
const TARGET = 1100;
const MAX_CHECKS = 1500;
const GAP_MS = 1200; // vaultDetails weighs 20 and the venue allows 1,200 a minute per address: one a second and a bit
const dry = process.argv.includes('--dry');

const sleep = ms => new Promise(r => setTimeout(r, ms));
const fail = msg => { console.error(`::error::${msg}`); process.exit(1); };

async function post(body) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const r = await fetch(INFO, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 429) { await sleep(30_000); continue; }
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
  throw new Error('rate limited five times');
}

const lb = await fetch(LEADERBOARD);
if (!lb.ok) fail(`leaderboard answered ${lb.status}`);
const json = await lb.json();
const rows = (Array.isArray(json) ? json : json?.leaderboardRows ?? [])
  .map(r => ({ address: String(r?.ethAddress ?? ''), balance: Number(r?.accountValue) }))
  .filter(r => /^0x[0-9a-fA-F]{40}$/.test(r.address) && Number.isFinite(r.balance) && r.balance > 0)
  .sort((a, b) => b.balance - a.balance);
if (rows.length < 5000) fail(`leaderboard has ${rows.length} usable rows, expected thousands: the format may have changed`);

const kept = [];
let vaults = 0, errors = 0, checked = 0;
for (const row of rows.slice(0, MAX_CHECKS)) {
  if (kept.length >= TARGET) break;
  checked += 1;
  try {
    const d = await post({ type: 'vaultDetails', vaultAddress: row.address });
    if (d && typeof d === 'object' && (d.name || d.leader)) vaults += 1; else kept.push(row);
  } catch { errors += 1; /* unknown is not "not a vault": leave it out */ }
  // The biggest accounts on the venue are vaults. None among the first 50 means the check is not working, so say so rather than send a list with them in.
  if (checked === 50 && vaults === 0) fail('no vault found among the 50 largest accounts: the vault check is not working');
  await sleep(GAP_MS);
}
console.log(`leaderboard rows ${rows.length}; checked ${checked}; vaults left out ${vaults}; check errors ${errors}; kept ${kept.length}`);
if (kept.length < 500) fail(`only ${kept.length} accounts kept`);
if (dry) { console.log('dry run: nothing sent'); process.exit(0); }

const url = process.env.CENSUS_URL, secret = process.env.CRON_SECRET;
if (!url || !secret) fail('CENSUS_URL and CRON_SECRET are required');
const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cron-secret': secret }, body: JSON.stringify({ accounts: kept }) });
console.log(`census answered ${res.status}: ${await res.text()}`);
if (!res.ok) process.exit(1);
