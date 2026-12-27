/* #3656 rows 224 and 226 (PM, 27 Dec). Prints "[ROW3656] ..." lines. Local stack only; dispatch-only; AI fenced; nothing is written.
 *   R224  GEX near expiry: a served BTC options chain with ONE option 0 to 24 hours from expiry. The net GEX the panel shows is compared with a figure worked out here, by hand, in this file (Black-Scholes gamma, r = 0, per 1% move:
 *         gamma x open interest x S^2 x 0.01, calls plus, puts minus), WITHOUT the near option (the old build) and WITH it at T held at one day (the new rule).
 *   R226  chart scroll-back venue: Bybit refuses every kline read; Binance gives the first page; scroll back. Older pages must be asked from the venue that gave the first page (binance-futures), the candles must join without a hole
 *         and in the chart's one unit (a coin with a scaled Bybit symbol: turbo = 1000TURBO on Bybit, per token on Binance; sats = 10000SATS vs 1000SATS). Control: Bybit gives the first page, so older pages come from Bybit. */
import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });
const say = (s: string) => console.log(`[ROW3656] ${s}`);
const INIT = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

/* ---------- R224 ---------- */
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const code = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()}${MON[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}`; };
/** the next 08:00 UTC after `now` (0 to 24 hours away) */
const next0800 = (now: number) => { const d = new Date(now); let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 8, 0, 0, 0); if (t <= now + 60_000) t += 86_400_000; return t; };
const normPdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
/** Black-Scholes gamma, r = 0: pdf(d1) / (S sigma sqrt(T)); T in years */
const gamma = (S: number, K: number, T: number, sigma: number) => { const sq = Math.sqrt(T); const d1 = (Math.log(S / K) + 0.5 * sigma * sigma * T) / (sigma * sq); return normPdf(d1) / (S * sigma * sq); };

test('R224: GEX counts an option that expires within a day (worked out by hand)', async ({ browser }) => {
  const now = Date.now(); const nearMs = next0800(now); const farMs = now + 30 * 86_400_000; const farAt = Date.UTC(new Date(farMs).getUTCFullYear(), new Date(farMs).getUTCMonth(), new Date(farMs).getUTCDate(), 8);
  const S = 49_000, IV = 60; const YEAR = 365.25 * 86_400_000;
  type Row = { name: string; oi: number; k: number; type: 'C' | 'P'; at: number };
  const rows: Row[] = [];
  for (const k of [44_000, 46_000, 48_000, 50_000, 52_000, 54_000]) for (const type of ['C', 'P'] as const) rows.push({ name: `BTC-${code(farAt)}-${k}-${type}`, oi: 10 + ((k / 2000) % 7) * 6 + (type === 'C' ? 4 : 0), k, type, at: farAt });
  rows.push({ name: `BTC-${code(nearMs)}-49000-C`, oi: 40, k: 49_000, type: 'C', at: nearMs });   /* the ONE option under a day from expiry */
  const gex = (withNear: boolean) => rows.filter((r) => withNear || r.at !== nearMs).reduce((a, r) => { const T0 = (r.at - now) / YEAR; if (!(T0 > 0)) return a; const T = Math.max(T0, 1 / 365); return a + (r.type === 'C' ? 1 : -1) * gamma(S, r.k, T, IV / 100) * r.oi * S * S * 0.01; }, 0);
  const without = gex(false), withNear = gex(true);
  say(`R224 fixture: ${rows.length} options; the near one expires ${code(nearMs)} 08:00 UTC, in ${((nearMs - now) / 3_600_000).toFixed(1)} h; by hand: net GEX without it ${Math.round(without)}, with it (T held at one day) ${Math.round(withNear)}`);
  expect(Math.abs(withNear - without) / Math.abs(without), 'CONTROL: the near option changes the number by more than 5%').toBeGreaterThan(0.05);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.route((u) => u.pathname === '/api/proxy' && u.searchParams.get('type') === 'deribit-book', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ result: rows.map((x) => ({ instrument_name: x.name, open_interest: x.oi, mark_iv: IV, underlying_price: S })) }) }));
  try {
    await gotoSignedIn(page, '/liq'); await page.waitForTimeout(12_000);
    const chip = page.locator('.gex-net-chip').first(); const text = (await chip.count()) ? (await chip.innerText()).replace(/\s+/g, ' ').trim() : '(no net GEX chip)';
    const m = /([+−-])\s*\$\s*([\d,.]+)\s*([KMB]?)/i.exec(text); const mult = m ? ({ K: 1e3, M: 1e6, B: 1e9, '': 1 } as Record<string, number>)[m[3].toUpperCase()] : NaN; const shown = m ? (m[1] === '+' ? 1 : -1) * Number(m[2].replace(/,/g, '')) * mult : NaN;
    const err = (x: number) => Math.abs(shown - x) / Math.abs(x);
    say(`R224: the panel shows ${JSON.stringify(text)} = ${shown}; off the no-near figure by ${(err(without) * 100).toFixed(2)}%, off the with-near figure by ${(err(withNear) * 100).toFixed(2)}%`);
    const shot = await page.locator('.gex-table').first().screenshot().catch(() => null); if (shot) await test.info().attach('gex-panel', { body: shot, contentType: 'image/png' });
    expect(Number.isFinite(shown), 'CONTROL: the panel shows a net GEX').toBe(true);
    expect(err(withNear), `the panel's net GEX is the figure that counts the near option (${Math.round(withNear)})`).toBeLessThan(0.01);
  } finally { await ctx.close().catch(() => {}); }
});

/* ---------- R226 ---------- */
const TF = 900_000; const N = 2600;
const SYMS: Record<string, { bybit: string; binance: string; p0: number }> = { btc: { bybit: 'BTCUSDT', binance: 'BTCUSDT', p0: 65_000 }, turbo: { bybit: '1000TURBOUSDT', binance: 'TURBOUSDT', p0: 12 }, sats: { bybit: '10000SATSUSDT', binance: '1000SATSUSDT', p0: 0.9 } };
const lead = (s: string) => { const m = /^(\d+)/.exec(s); return m ? Number(m[1]) : 1; };
type Bar = { t: number; o: number; h: number; l: number; c: number; v: number };
function series(p0: number, end: number): Bar[] {
  let s = 4242; const rnd = () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296; const out: Bar[] = []; let px = p0; const base = end - (N - 1) * TF;
  for (let i = 0; i < N; i++) { const o = px; px = Math.max(p0 * 0.2, px * (1 + (rnd() - 0.5) * 0.004)); const c = px; out.push({ t: base + i * TF, o, h: Math.max(o, c) * (1 + rnd() * 0.001), l: Math.min(o, c) * (1 - rnd() * 0.001), c, v: 100 + (i % 50) }); }
  return out;
}
type Mode = 'control' | 'bybit-refused' | 'bybit-and-spot-refused';
const EXPECT: Record<Mode, string> = { control: 'bybit', 'bybit-refused': 'binance', 'bybit-and-spot-refused': 'binance-futures' };
async function run(browser: import('@playwright/test').Browser, coin: keyof typeof SYMS, mode: Mode) {
  const refuse = mode !== 'control';
  const sym = SYMS[coin]; const end = Math.floor(Date.now() / TF) * TF; const rows = series(sym.p0, end); const ratio = lead(sym.binance) / lead(sym.bybit);   /* chart price x ratio = the Binance price */
  const log: Array<{ source: string; symbol: string; end: number | null; limit: number; status: number }> = [];
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark', context: { hasTouch: false } }); await ctx.addInitScript(INIT);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const source = q.get('source') ?? ''; const symbol = q.get('symbol') ?? ''; const iv = q.get('interval') ?? '';
    if (![sym.bybit, sym.binance].includes(symbol) || !/^(15|15m)$/.test(iv)) return r.fallback();
    const e = q.get('end') ? Number(q.get('end')) : Infinity; const limit = Number(q.get('limit') ?? 500); const closedOnly = q.get('closed') === '1';
    const slice = rows.filter((x) => x.t <= e && (!closedOnly || x.t < end)).slice(-limit);
    if (source === 'bybit') {
      if (refuse) { log.push({ source, symbol, end: Number.isFinite(e) ? e : null, limit, status: 502 }); return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream refused' }) }); }
      log.push({ source, symbol, end: Number.isFinite(e) ? e : null, limit, status: 200 });
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x.t), String(x.o), String(x.h), String(x.l), String(x.c), String(x.v), '0']) }, retExtInfo: {}, time: Date.now() }) });
    }
    if (mode === 'bybit-and-spot-refused' && source === 'binance') { log.push({ source, symbol, end: Number.isFinite(e) ? e : null, limit, status: 502 }); return r.fulfill({ status: 502, contentType: 'application/json', body: JSON.stringify({ error: 'upstream refused' }) }); }
    log.push({ source, symbol, end: Number.isFinite(e) ? e : null, limit, status: 200 });
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice.map((x) => [x.t, String(x.o * ratio), String(x.h * ratio), String(x.l * ratio), String(x.c * ratio), String(x.v / ratio), x.t + TF - 1, '0', 0, '0', '0', '0'])) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  try {
    await gotoSignedIn(page, `/arena?coin=${coin}&tf=15m`); await page.waitForTimeout(11_000);
    await page.evaluate(() => { const w = window as unknown as { __uChart?: () => unknown }; w.__uChart = () => { const el = document.querySelector('.klc-canvas') as HTMLElement | null; if (!el) return null; const key = Object.keys(el).find((k) => k.startsWith('__reactFiber$')); if (!key) return null; let f = (el as unknown as Record<string, unknown>)[key] as { memoizedState?: unknown; return?: unknown } | null; while (f) { let s = f.memoizedState as { memoizedState?: { current?: { getOverlays?: unknown } } | null; next?: unknown } | null; let n = 0; while (s && n < 300) { const q = s.memoizedState; if (q && typeof q === 'object' && q.current && typeof q.current.getOverlays === 'function') return q.current; s = s.next as typeof s; n++; } f = f.return as typeof f; } return null; }; });
    const candles = () => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { candles: Array<{ timestamp: number; open: number; high: number; low: number; close: number }> } } }).__LHQ_QA_CHART__?.get().candles ?? []));
    const first = await candles(); const firstTs0 = first[0]?.timestamp ?? 0; const logAtLoad = log.length;
    let now = first.length;
    for (let i = 0; i < 10; i++) { await page.evaluate((d) => { (window as unknown as { __uChart?: () => { scrollByDistance?: (d: number, ms?: number) => void } | null }).__uChart?.()?.scrollByDistance?.(d, 0); }, 6000); await page.waitForTimeout(2500); const c = await candles(); if (c.length > now) now = c.length; if (c.length >= first.length + 1000) break; }
    const all = await candles(); const older = log.slice(logAtLoad).filter((x) => x.end != null && x.end < firstTs0 + 1);
    const firstPage = log.find((x) => x.status === 200 && x.end == null && x.limit >= 1000 && x.source === EXPECT[mode]) ?? log.find((x) => x.status === 200 && x.end == null && x.limit >= 1000);
    const bySource = (s: string) => older.filter((x) => x.source === s).length;
    const holes: number[] = []; for (let i = 1; i < all.length; i++) if (all[i].timestamp - all[i - 1].timestamp !== TF) holes.push(i);
    const byTs = new Map(rows.map((x) => [x.t, x])); let bad = 0, worst = 0; for (const c of all) { const e = byTs.get(c.timestamp); if (!e) { bad++; continue; } const rel = Math.abs(c.close - e.c) / e.c; if (rel > 1e-6) bad++; worst = Math.max(worst, rel); }
    say(`R226 ${coin} (${mode}; the venue that must give the older pages: ${EXPECT[mode]}): first page from ${firstPage ? `${firstPage.source} ${firstPage.symbol}` : 'none'}; candles loaded ${first.length} -> ${all.length}; older-page reads ${older.length} (${['bybit', 'binance-futures', 'binance'].map((s) => `${s} ${bySource(s)}`).join(', ')}); holes ${holes.length}${holes.length ? ' at ' + holes.slice(0, 4).join(',') : ''}; candles whose close is not the chart-unit value ${bad} of ${all.length} (worst relative gap ${worst.toExponential(2)})`);
    return { first, all, older, firstPage, holes, bad, bySource, expected: EXPECT[mode] };
  } finally { await ctx.close().catch(() => {}); }
}
for (const mode of ['bybit-refused', 'bybit-and-spot-refused', 'control'] as const) for (const coin of (mode === 'control' ? ['btc'] : ['btc', 'turbo', 'sats']) as Array<keyof typeof SYMS>) test(`R226 ${coin} (${mode}): scroll back, older pages from the venue that gave the first page`, async ({ browser }) => {
  const r = await run(browser, coin, mode);
  expect(r.firstPage?.source, `CONTROL: the first page came from ${r.expected}`).toBe(r.expected); expect(r.older.length, 'older pages were asked for').toBeGreaterThan(0); expect(r.all.length, 'older pages were loaded').toBeGreaterThan(r.first.length + 200);
  expect(r.older.every((x) => x.source === r.expected), `every older page came from ${r.expected}`).toBe(true); expect(r.bySource('bybit') === 0 || mode === 'control', 'no older page was asked from Bybit').toBe(true);
  expect(r.holes, 'no hole between candles').toEqual([]); expect(r.bad, 'every candle is in the chart unit').toBe(0);
});
