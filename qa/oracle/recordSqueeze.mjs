/* Records PUBLIC Binance futures market data for the funding_oi_squeeze check (qa/oracle/squeezeOracle.mts): closed candles, settled funding rates, open interest history. Nothing private. Run once: node qa/oracle/recordSqueeze.mjs */
import fs from 'node:fs';
const OUT = 'qa/fixtures/squeeze-2026-12-25'; const BASE = 'https://fapi.binance.com';
const SYMS = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', '1000PEPEUSDT', 'XAUUSDT', 'TSLAUSDT'];
const TFS = { '15m': 900_000, '1h': 3_600_000, '4h': 14_400_000 };
const NEED = { '15m': 3200, '1h': 1100, '4h': 520 };
const now = Date.now(); const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
for (const s of SYMS) {
  const fund = await get(`${BASE}/fapi/v1/fundingRate?symbol=${s}&limit=1000`);
  fs.writeFileSync(`${OUT}/${s.toLowerCase()}-funding.json`, JSON.stringify(fund.map((f) => [f.fundingTime, f.fundingRate])));
  for (const [tf, ms] of Object.entries(TFS)) {
    let rows = []; let end = now;
    while (rows.length < NEED[tf]) { const page = await get(`${BASE}/fapi/v1/klines?symbol=${s}&interval=${tf}&limit=1500&endTime=${end}`); if (!page.length) break; rows = page.concat(rows); end = page[0][0] - 1; }
    rows = rows.filter((k) => k[6] < now).map((k) => [k[0], k[1], k[2], k[3], k[4], k[5], k[6]]);
    let oi = []; let e2 = now;
    for (let g = 0; g < 12; g++) { let page; try { page = await get(`${BASE}/futures/data/openInterestHist?symbol=${s}&period=${tf}&limit=500&endTime=${e2}`); } catch { break; } if (!page.length) break; oi = page.concat(oi); e2 = page[0].timestamp - 1; if (page.length < 500) break; }
    fs.writeFileSync(`${OUT}/${s.toLowerCase()}-${tf}.json`, JSON.stringify({ candles: rows, oi: oi.map((o) => [o.timestamp, o.sumOpenInterest]) }));
    console.log(s, tf, 'candles', rows.length, 'oi', oi.length, 'funding', fund.length, oi.length ? new Date(oi[0].timestamp).toISOString().slice(0, 10) : '-');
  }
}
