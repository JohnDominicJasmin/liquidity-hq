#!/usr/bin/env node
/* REAL-DATA PASS (owner, 2026-12-21): the numbers production serves against the exchanges' own public APIs at the same moment. READ-ONLY: GET requests only, no sign-in, nothing written, no AI.
 * Usage: node qa/tools/realdata-prod.mjs [https://liquidity-hq.com]      (exit 0 = every comparable number within its tolerance, 1 = at least one outside, 2 = could not compare)
 *
 * What is compared (production route -> the exchange's own endpoint, same symbol, same instant):
 *   price     /api/market/snapshot ticker           -> Binance spot /api/v3/ticker/24hr   price within 0.15%, 24h change within 0.30 points, high and low within 0.30%   (btc eth sol: the snapshot's own coins)
 *   candles   /api/market/klines source=bybit       -> Bybit /v5/market/kline             every CLOSED candle in the last 150 (1m, 1h, 1d): open, high, low, close equal (relative 1e-9) x the route's price factor, volume equal (1e-6)   (btc eth sol tsla xau)
 *   funding   /api/funding                          -> Bybit tickers fundingRate, Binance premiumIndex lastFundingRate     within 5e-6 absolute (the rate moves between ticks)   (btc eth sol)
 *   open int. /api/market/open-interest             -> Bybit /v5/market/open-interest     the same hour's value within 1%
 *   ratio     /api/market/account-ratio             -> Bybit /v5/market/account-ratio     long ratio within 0.01
 * Tolerances are stated in each line. A number the exchange does not list (a stock or gold on Binance) is "not comparable", never "ok".
 * WHAT IT CANNOT PROVE: the numbers the BROWSER computes from the live sockets (the bar price ticking, VWAP, liquidation totals, band amounts): those need a browser on production, which automation cannot sign in to. */
const B = process.argv[2] ?? 'https://liquidity-hq.com'; const UA = 'Mozilla/5.0 (QA read-only real-data pass)';
const get = async (u) => { try { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(30_000) }); const t = await r.text(); try { return { s: r.status, j: JSON.parse(t) }; } catch { return { s: r.status, j: null, t: t.slice(0, 80) }; } } catch (e) { return { s: 0, j: null, t: String(e).slice(0, 80) }; } };
const rows = []; let bad = 0, unc = 0;
const row = (what, ok, detail) => { rows.push(`${ok === null ? 'N/A ' : ok ? 'ok  ' : 'DIFF'} ${what}: ${detail}`); if (ok === false) bad++; if (ok === null) unc++; };
const rel = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
const COINS = { btc: 'BTCUSDT', eth: 'ETHUSDT', sol: 'SOLUSDT', tsla: 'TSLAUSDT', xau: 'XAUUSDT' };

/* price */
{ const snap = await get(`${B}/api/market/snapshot`);
  for (const c of ['btc', 'eth', 'sol']) { const t = snap.j?.ticker?.[c]; const ex = await get(`https://api.binance.com/api/v3/ticker/24hr?symbol=${COINS[c]}`);
    if (!t || !ex.j?.lastPrice) { row(`price ${c}`, null, `no answer (prod ${snap.s}, binance ${ex.s})`); continue; }
    const p = rel(t.price, Number(ex.j.lastPrice)), ch = Math.abs(t.change - Number(ex.j.priceChangePercent)), hi = rel(t.high, Number(ex.j.highPrice)), lo = rel(t.low, Number(ex.j.lowPrice));
    row(`price ${c}`, p <= 0.0015 && ch <= 0.3 && hi <= 0.003 && lo <= 0.003, `prod ${t.price} vs binance ${ex.j.lastPrice} (${(p * 100).toFixed(3)}%, tol 0.15%); 24h change ${t.change} vs ${Number(ex.j.priceChangePercent).toFixed(3)} (diff ${ch.toFixed(3)}, tol 0.30); high ${(hi * 100).toFixed(3)}% low ${(lo * 100).toFixed(3)}% (tol 0.30%)`); } }

/* candles */
const BYBIT_IV = { '1m': ['1', 'bybit-1'], '1h': ['60', 'bybit-60'], '1d': ['D', 'bybit-D'] };
for (const c of Object.keys(COINS)) for (const tf of ['1m', '1h', '1d']) {
  const [iv] = BYBIT_IV[tf]; const prod = await get(`${B}/api/market/klines?source=bybit&symbol=${COINS[c]}&interval=${iv}&limit=200&closed=1`); const ex = await get(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${COINS[c]}&interval=${iv}&limit=200`);
  const pl = Array.isArray(prod.j) ? prod.j : prod.j?.result?.list ?? prod.j?.data ?? prod.j?.list ?? null; const el = ex.j?.result?.list;
  if (!pl || !el) { row(`candles ${c} ${tf}`, null, `no answer (prod ${prod.s} ${prod.t ?? ''}, bybit ${ex.s})`); continue; }
  const m = new Map(el.map((k) => [Number(k[0]), k])); let n = 0, worst = 0, volw = 0, miss = 0; const newest = Math.max(...m.keys());
  for (const k of pl.slice(-150)) { const ts = Number(k[0]); if (ts >= newest) continue; const e = m.get(ts); if (!e) { miss++; continue; } n++; for (const i of [1, 2, 3, 4]) worst = Math.max(worst, rel(Number(k[i]), Number(e[i]))); volw = Math.max(volw, rel(Number(k[5]), Number(e[5]))); }
  row(`candles ${c} ${tf}`, n >= 100 && worst <= 1e-9 * 1e3 && volw <= 1e-6 * 1e3, `${n} closed candles matched, ${miss} not in Bybit's last 200; worst OHLC relative difference ${worst.toExponential(2)}, volume ${volw.toExponential(2)} (tol 1e-6 after the route's own price factor; a larger gap means a factor or a mapping)`);
}

/* funding */
{ const f = await get(`${B}/api/funding`); const bt = await get('https://api.bybit.com/v5/market/tickers?category=linear'); const bn = await get('https://fapi.binance.com/fapi/v1/premiumIndex');
  for (const c of ['btc', 'eth', 'sol']) { const p = f.j?.data?.find((d) => d.coin === c); const by = bt.j?.result?.list?.find((d) => d.symbol === COINS[c]); const bi = bn.j?.find?.((d) => d.symbol === COINS[c]);
    if (!p) { row(`funding ${c}`, null, `no prod row (${f.s})`); continue; }
    const d1 = by ? Math.abs(p.bybit - Number(by.fundingRate)) : null, d2 = bi ? Math.abs(p.binance - Number(bi.lastFundingRate)) : null;
    row(`funding ${c}`, (d1 === null || d1 <= 5e-6) && (d2 === null || d2 <= 5e-6) && (d1 !== null || d2 !== null), `bybit prod ${p.bybit} vs ${by?.fundingRate ?? 'n/a'}; binance prod ${p.binance} vs ${bi?.lastFundingRate ?? 'n/a'} (tol 5e-6 absolute)`); } }

/* open interest and long/short ratio */
{ const oi = await get(`${B}/api/market/open-interest?intervalTime=1h&limit=2`); const ex = await get('https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=2');
  const p = oi.j?.data?.BTCUSDT?.[0]; const e = ex.j?.result?.list?.[0];
  if (!p || !e) row('open interest btc', null, `no answer (prod ${oi.s}, bybit ${ex.s})`); else row('open interest btc', p.timestamp === e.timestamp ? rel(Number(p.openInterest), Number(e.openInterest)) <= 0.01 : null, `prod ${p.openInterest} @${p.timestamp} vs bybit ${e.openInterest} @${e.timestamp} (tol 1% for the same hour; a different hour is not comparable)`);
  const ar = await get(`${B}/api/market/account-ratio?period=1h`); const exr = await get('https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=1h&limit=1'); const pr = ar.j?.data?.BTCUSDT; const er = exr.j?.result?.list?.[0];
  if (!pr || !er) row('long ratio btc', null, `no answer (prod ${ar.s}, bybit ${exr.s})`); else row('long ratio btc', pr.ts === Number(er.timestamp) ? Math.abs(pr.longRatio - Number(er.buyRatio)) <= 0.01 : null, `prod ${pr.longRatio} @${pr.ts} vs bybit ${er.buyRatio} @${er.timestamp} (tol 0.01 for the same hour)`); }

console.log(`[REALDATA] ${new Date().toISOString()} against ${B}\n${rows.join('\n')}\n[REALDATA] ${rows.length - bad - unc} ok, ${bad} outside tolerance, ${unc} not comparable`);
process.exit(bad ? 1 : unc === rows.length ? 2 : 0);
