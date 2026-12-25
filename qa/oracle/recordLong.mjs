/* Records PUBLIC Binance futures candles (closed only) with a LONG history for the independent strategy check (qa/oracle/strategyOracle.mts): 8 timeframes x 6 instruments, about 2600 candles each, so every average can be computed from far more history than the app's window. Nothing private. */
import fs from 'node:fs';
const OUT = 'qa/fixtures/long-2026-12-25'; const BASE = 'https://fapi.binance.com';
const SYMS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', '1000PEPEUSDT', 'XAUUSDT', 'TSLAUSDT'];
const TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d']; const NEED = 2600; const now = Date.now();
for (const s of SYMS) for (const tf of TFS) {
  let rows = []; let end = now;
  while (rows.length < NEED) { const r = await fetch(`${BASE}/fapi/v1/klines?symbol=${s}&interval=${tf}&limit=1500&endTime=${end}`); if (!r.ok) throw new Error(`${r.status} ${s} ${tf}`); const page = await r.json(); if (!page.length) break; rows = page.concat(rows); end = page[0][0] - 1; if (page.length < 1500) break; }
  rows = rows.filter((k) => k[6] < now).map((k) => [k[0], k[1], k[2], k[3], k[4], k[5], k[6]]);
  fs.writeFileSync(`${OUT}/${s.toLowerCase()}-${tf}.json`, JSON.stringify(rows));
  console.log(s, tf, rows.length, new Date(rows[0][0]).toISOString().slice(0, 10));
}
