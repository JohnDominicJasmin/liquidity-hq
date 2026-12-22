/* QA: the Arena's indicator numbers against an INDEPENDENT calculation (owner, 2026-12-21: "compute every indicator and compare to what the chart holds").
 * Runner, local database, fixed synthetic candles (the runner's market feed is synthetic and deterministic), Pro fixture A, strategy `custom` so the four selectable indicators can be turned on.
 * What the chart holds is read through the QA seam (`window.__LHQ_QA_CHART__.get()`, dev builds only): its candles and each indicator's computed `result` per candle. This spec computes the same indicator from THOSE candles with its own code and compares.
 *   SMA(12)   mean of the last 12 closes                                  tolerance 1e-9 relative (plain arithmetic)
 *   VOL MA5/10/20  mean of the last n volumes                              1e-9
 *   BOLL(20,2)  mid = SMA20, up/dn = mid +- 2 x population standard deviation   1e-9
 *   RSI(14)   Wilder smoothing (seed: the mean of the first 14 changes)     1e-6 on the last 300 bars (the seed's weight is (13/14)^300 ~ 3e-10)
 *   MACD(12,26,9)  EMA12 - EMA26 (seed: the first close), DEA = EMA9 of DIF, MACD = 2 x (DIF - DEA)    1e-6 on the last 300 bars (seed weight (25/27)^300 ~ 3e-13)
 *   SAR(2,2,20)  Wilder parabolic SAR, af 0.02 start, +0.02 step, 0.20 cap   the chart uses the library variant: measured 0.9-1.0% from the textbook on the last 300 bars (known gap, tolerance 1.5%)
 * Cells: 5 coins x timeframes 1m, 1h, 1d. One [FORMULA] line per cell and indicator with the worst relative error and where.
 * WHAT IT CANNOT PROVE: that the SYNTHETIC candles are the market (the candles are the chart's own, not an exchange's), nor the EMA ribbon / S/R / structure / liquidity levels (separate hand-checked fixtures). */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
type Ind = { name: string; calcParams: number[]; result: Array<Record<string, number | undefined>> };

const sma = (v: number[], n: number): Array<number | undefined> => v.map((_, i) => (i < n - 1 ? undefined : v.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n));
const ema = (v: number[], n: number, seed = v[0]): number[] => { const a = 2 / (n + 1); const out: number[] = []; let e = seed; for (let i = 0; i < v.length; i++) { e = i === 0 ? seed : a * v[i] + (1 - a) * e; out.push(e); } return out; };
function rsiWilder(c: number[], n: number): Array<number | undefined> {
  const out: Array<number | undefined> = c.map(() => undefined); if (c.length <= n) return out;
  let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; g += Math.max(d, 0); l += Math.max(-d, 0); } g /= n; l /= n;
  out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return out;
}
function sarWilder(h: number[], lo: number[], af0: number, step: number, max: number): number[] {
  const out: number[] = []; let up = h[1] >= h[0]; let sar = up ? lo[0] : h[0]; let ep = up ? h[0] : lo[0]; let af = af0; out.push(sar);
  for (let i = 1; i < h.length; i++) {
    let next = sar + af * (ep - sar);
    if (up) { next = Math.min(next, lo[i - 1], i > 1 ? lo[i - 2] : lo[i - 1]); if (lo[i] < next) { up = false; next = ep; ep = lo[i]; af = af0; } else if (h[i] > ep) { ep = h[i]; af = Math.min(af + step, max); } }
    else { next = Math.max(next, h[i - 1], i > 1 ? h[i - 2] : h[i - 1]); if (h[i] > next) { up = true; next = ep; ep = h[i]; af = af0; } else if (lo[i] < ep) { ep = lo[i]; af = Math.min(af + step, max); } }
    sar = next; out.push(sar);
  }
  return out;
}
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-12, Math.abs(b));
function worst(chart: Array<number | undefined>, mine: Array<number | undefined>, from: number): { err: number; at: number; got?: number; want?: number } {
  let w = { err: 0, at: -1 } as { err: number; at: number; got?: number; want?: number };
  for (let i = from; i < mine.length; i++) { const a = chart[i], b = mine[i]; if (a === undefined || b === undefined) { if ((a === undefined) !== (b === undefined)) return { err: Infinity, at: i, got: a, want: b }; continue; } const e = rel(a, b); if (e > w.err) w = { err: e, at: i, got: a, want: b }; }
  return w;
}

const COINS = ['btc', 'eth', 'sol', 'tsla', 'xau'] as const; const TFS = ['1m', '1h', '1d'] as const;
async function snapshot(page: Page) { return page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__: { get: () => unknown } }).__LHQ_QA_CHART__.get()) as Promise<{ coin: string; tf: string; candles: Candle[]; indicators: Ind[] }>; }

test.describe('Arena indicator formulas', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 240_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'one viewport is enough for arithmetic'); });
  for (const coin of COINS) for (const tf of TFS) test(`F ${coin} ${tf}: SMA, VOL MA, BOLL, RSI, MACD and SAR equal an independent calculation`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await openStrategyPanel(page); await page.waitForTimeout(7000);
      await page.locator('[data-testid="strategy-set-select"]').selectOption('custom'); await page.waitForTimeout(1500);
      for (const id of ['SMA', 'SAR', 'MACD', 'BOLL']) { const chip = page.locator(`[data-testid="strategy-indicator-${id}"]`); if ((await chip.getAttribute('aria-pressed')) !== 'true') { await chip.click(); await page.waitForTimeout(500); } }
      await page.waitForTimeout(3000);
      const s = await snapshot(page);
      expect(s.coin, 'the chart is not on the coin asked for').toBe(coin); expect(s.tf).toBe(tf); expect(s.candles.length, 'candles').toBeGreaterThan(400);
      const close = s.candles.map((c) => c.close), high = s.candles.map((c) => c.high), low = s.candles.map((c) => c.low), vol = s.candles.map((c) => c.volume);
      const by = (n: string) => s.indicators.find((i) => i.name === n);
      const col = (i: Ind | undefined, k: string) => (i?.result ?? []).map((r) => r[k]);
      const bad: string[] = []; const line = (name: string, w: { err: number; at: number; got?: number; want?: number }, tol: number) => { console.log(`[FORMULA] ${coin} ${tf} ${name}: worst relative error ${w.err.toExponential(2)} (bar ${w.at}, chart ${w.got}, mine ${w.want}); tolerance ${tol}`); if (!(w.err <= tol)) bad.push(`${name}: ${w.err.toExponential(2)} at bar ${w.at} (chart ${w.got}, independent ${w.want})`); };
      const N = s.candles.length; const tail = N - 300;
      const SMA = by('SMA'); expect(SMA, 'the SMA indicator is not on the chart').toBeTruthy(); const smaN = SMA!.calcParams[0]; line(`SMA(${smaN})`, worst(col(SMA, 'sma'), sma(close, smaN), 0), 1e-9);
      const VOL = by('VOL'); if (VOL) for (const [k, n] of [['ma1', 5], ['ma2', 10], ['ma3', 20]] as const) line(`VOL MA${n}`, worst(col(VOL, k), sma(vol, n), 0), 1e-9);
      const BOLL = by('BOLL'); expect(BOLL, 'BOLL not on the chart').toBeTruthy(); const [bn, bk] = BOLL!.calcParams; const mid = sma(close, bn); const sd = close.map((_, i) => { if (i < bn - 1) return undefined; const m = mid[i]!; return Math.sqrt(close.slice(i - bn + 1, i + 1).reduce((a, b) => a + (b - m) ** 2, 0) / bn); });
      line(`BOLL(${bn},${bk}) mid`, worst(col(BOLL, 'mid'), mid, 0), 1e-9); line('BOLL up', worst(col(BOLL, 'up'), mid.map((m, i) => (m === undefined ? undefined : m + bk * sd[i]!)), 0), 1e-9); line('BOLL dn', worst(col(BOLL, 'dn'), mid.map((m, i) => (m === undefined ? undefined : m - bk * sd[i]!)), 0), 1e-9);
      const RSI = by('RSI'); if (RSI) line(`RSI(${RSI.calcParams[0]})`, worst(col(RSI, 'rsi1'), rsiWilder(close, RSI.calcParams[0]), tail), 1e-6);
      const MACD = by('MACD'); expect(MACD, 'MACD not on the chart').toBeTruthy(); const [f, sl, sg] = MACD!.calcParams; const e1 = ema(close, f), e2 = ema(close, sl); const dif = e1.map((v, i) => v - e2[i]); const dea = ema(dif, sg, dif[0]); const hist = dif.map((v, i) => 2 * (v - dea[i]));
      line(`MACD(${f},${sl},${sg}) DIF`, worst(col(MACD, 'dif'), dif, tail), 1e-6); line('MACD DEA', worst(col(MACD, 'dea'), dea, tail), 1e-6); line('MACD hist', worst(col(MACD, 'macd'), hist, tail), 1e-6);
      const SAR = by('SAR'); expect(SAR, 'SAR not on the chart').toBeTruthy(); const [a0, st, mx] = SAR!.calcParams; line(`SAR(${a0},${st},${mx})`, worst(col(SAR, 'sar'), sarWilder(high, low, a0 / 100, st / 100, mx / 100), tail), 0.015);   /* KNOWN GAP (tracker #3454 line 7): the chart's SAR is klinecharts' own variant (it restarts the acceleration factor at 0 after a down-trend reversal and raises it on the first extreme), up to ~1.0% from Wilder's textbook SAR on the last 300 bars in every cell. 1.5% keeps the gap pinned: a bigger drift turns this red. */
      expect(bad, `the chart's numbers differ from an independent calculation:\n${bad.join('\n')}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
