/* ARENA LIST #1413, ROW A1, THE MISSING HALF (QA, 28 Dec; PM: "compare funding_oi_squeeze and cvd_absorption with stand-in inputs fed to both the page and the detector; and the call box's word, entry, stop and target for all 16. If the box is hidden by the rule 'stop too close', hidden is the right answer").
 * Same plumbing as arena-gate-a1.spec.ts: REAL recorded candles (qa/fixtures/btc-klines-2026-12-25) answer every candle request, the strategy is picked like a person picks it, the QA chart seam gives what the chart holds; the expected result is the app's OWN pure detector run in node on the same candles.
 *   V  the call box's WORD (buy / sell / wait, data-verdict of strategy-call-verdict) equals the detector's verdict
 *   N  the call box's NUMBERS: the chart's strategy box (positionBox of group strategy_box) holds the detector's entry, target (the entry again when there is none) and stop, on the detector's signal candle; and when the detector's call has no box (a wait, or the stop too close for trading costs) the chart has none and, for the stop-too-close case, the call box says so (strategy-call-no-box)
 *   L  the two strategies that read live inputs (funding_oi_squeeze: funding history + open interest history; cvd_absorption: taker volume) are run with INPUTS THE TEST SERVES to the page (the funding history, the open-interest history and the klines with taker volume are answered by routes) and computes the same inputs for the detector with the app's own functions (fundingClassRelative, oiRelative, the taker map); two input sets each (extreme, calm)
 * Strategy names are NOT printed (PM, 28 Dec): the messages carry s01 to s16 (the order of IDS below); the key is in QA's private folder. No counts of signals are printed. Dispatch-only; runner build, local database, paid AI fenced, nothing written. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { rebase } from './_rec';
import { installSyntheticSocket } from './_fixtures';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { withWatchedDrawing } from '../../lib/strategies/chartDrawings.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';
import { strategyCallFrom } from '../../lib/readOnChart.ts';
import { fundingClassRelative, fundingPerEight, oiRelative, parseBinanceFunding, OI_ROWS } from '../../lib/strategies/liveInputs.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Record<string, Row[]>> = {};
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['15m', '1h', '4h', '1d'];
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = rebase(JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[], iv); }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];
const NUM = (id: string) => `s${String(IDS.indexOf(id) + 1).padStart(2, '0')}`;
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', D: '1d', '1h': '1h', '4h': '4h', '15m': '15m', '1d': '1d' };
const candles = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const close = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 1e-9 + 1e-12;

/* the inputs this test serves for the two live-input strategies: a deterministic function of the candle index and the variant, the same rows go to the page and into the node computation */
type Variant = 'extreme' | 'calm';
const hash = (n: number) => { let h = 2166136261 ^ n; h = Math.imul(h, 16777619); h ^= h >>> 13; h = Math.imul(h, 16777619); return ((h >>> 0) % 1000) / 1000; };
/** funding settlements every 8 h over 90 days (Binance form); the page's own rate is read from its strip, so the history is built around it: extreme = the page's rate is above 95% of them, calm = it is inside the spread */
function fundingRows(nowMs: number, pageRate: number, v: Variant) {
  const out: Array<{ fundingTime: number; fundingRate: string }> = [];
  for (let k = 0; k < 270; k++) { const base = v === 'extreme' ? pageRate * (0.2 + 0.6 * hash(k)) : pageRate * (0.6 + 1.2 * hash(k)); out.push({ fundingTime: nowMs - (269 - k) * 8 * 3_600_000, fundingRate: base.toFixed(8) }); }
  return out;
}
function oiRows(tfMs: number, endTs: number, v: Variant) {
  const out: Array<{ sumOpenInterest: string; timestamp: number }> = [];
  for (let k = 0; k < OI_ROWS; k++) { const n = OI_ROWS - 1 - k; const wobble = 1_000_000 * (1 + 0.002 * (hash(k) - 0.5)); const surge = v === 'extreme' && n < 6 ? 1 + 0.01 * (6 - n) : 1; out.push({ sumOpenInterest: (wobble * surge).toFixed(2), timestamp: endTs - n * tfMs }); }
  return out;
}
/** klines with the taker buy volume at index 9 (Binance futures form); the buy share depends on the candle and the variant */
const withTaker = (rows: Row[], v: Variant) => rows.map((r, i) => { const vol = +r[5]; const share = v === 'extreme' ? (i % 4 === 0 ? 0.8 : 0.35) : 0.5 + 0.04 * (hash(i) - 0.5); return [r[0], r[1], r[2], r[3], r[4], r[5], r[6], '0', 0, (vol * share).toFixed(6), '0', '0'] as (string | number)[]; });

type Ov = { name: string; groupId?: string | null; points?: Array<{ timestamp: number; value?: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;

for (const [coin, sym] of COINS) test(`A1c ${coin}: the call box's word and numbers equal the detector's, all 16 strategies, 15m / 1h / 4h / 1d; the two live-input strategies with served inputs`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let lastClose = '0'; let variant: Variant = 'calm'; let curTf = '15m';
  await installSyntheticSocket(page, { priceOverride: (s) => (s === sym ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const rows = iv && REC[symbol] ? REC[symbol][iv] : undefined;
    if (!rows) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else if (q.get('source') === 'binance-futures') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(withTaker(slice, variant)) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  let pageRate = 0.0001; const nowAtServe = () => Date.now();
  await page.route(/\/api\/proxy\?type=funding-rate-1/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fundingRows(nowAtServe(), pageRate, variant)) }));
  await page.route(/\/api\/proxy\?type=oi-hist/, (r) => { const q = new URL(r.request().url()).searchParams; const tfMs = TF_MS[q.get('period') ?? curTf] ?? TF_MS[curTf]; const last = REC[sym][curTf][REC[sym][curTf].length - 1][0]; return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(oiRows(tfMs, last, variant)) }); });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const diffs: string[] = []; let compared = 0, skipped = 0;
  try {
    for (const tf of TFS) for (const v of ['calm', 'extreme'] as Variant[]) {
      curTf = tf; variant = v; lastClose = REC[sym][tf][REC[sym][tf].length - 1][4]; const tfMs = TF_MS[tf];
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000);   /* a fresh page per input set: the funding history is cached in the page for half an hour */
      const offered = new Set(await enabledStrategyIds(page));
      /* the funding rate the page itself holds (its market strip), so the history is built around it and the detector gets the very same rate */
      const stripTxt = await page.locator('[data-arena-part="market-strip"] .cms-strip-item').nth(2).locator('.cms-strip-val').first().innerText().catch(() => ''); const fm = /([+-]?\d+(?:\.\d+)?)\s*%/.exec(stripTxt);   /* the strip's third item is the funding rate (VWAP, open interest, funding) */ if (fm) pageRate = Number(fm[1]) / 100;
      for (const id of IDS) {
        const def = findStrategy(id)!; const tag = `${coin} ${tf} ${NUM(id)}`; const live = !!(def.needsLive || def.needsTaker);
        if (v === 'extreme' && !live) continue;
        if (!offered.has(id) || strategyUnavailable(id, coin, tfMs)) { skipped++; continue; }
        if (live && !fm) { diffs.push(`${tag}: the page's funding rate could not be read from its strip (its third item reads "${stripTxt.replace(/\s+/g, ' ').slice(0, 40)}"), the live-input cell cannot be compared`); continue; }
        try { await pickStrategy(page, id); } catch (e) { diffs.push(`${tag}: could not pick (${String(e).split('\n')[0].slice(0, 80)})`); continue; }
        await page.waitForTimeout(live ? 4500 : 3200);
        const s = (await snap(page))!;
        const closed = dropForming(candles(REC[sym][tf].slice(-candlesWanted(def, tfMs, Date.now()))), tfMs, Date.now() - CLOSE_SKEW_MS);
        const btcClosed = def.needsBtc && coin !== 'btc' ? dropForming(candles(REC.BTCUSDT[tf].slice(-300)), tfMs, Date.now() - CLOSE_SKEW_MS) : undefined;
        let cx: Record<string, unknown> = { coin, tf, tfMs, btcCandles: btcClosed };
        if (live) {
          const nowMs = Date.now(); const hist = fundingPerEight(parseBinanceFunding(fundingRows(nowMs, pageRate, v))); const fc = fundingClassRelative(pageRate, hist, nowMs);
          const oi = oiRelative(oiRows(tfMs, REC[sym][tf][REC[sym][tf].length - 1][0], v), tfMs);
          const tk = withTaker(REC[sym][tf].slice(-300), v); const taker = new Map<number, { buy: number; sell: number }>(); for (const k of tk) { const vol = +k[5], buy = +k[9]; if (Number.isFinite(vol) && Number.isFinite(buy)) taker.set(+k[0], { buy, sell: vol - buy }); }
          cx = { ...cx, ...(fc ?? {}), oiChange6Pct: oi?.oiChange6Pct ?? null, oiExtreme: oi?.oiExtreme ?? null, taker: taker.size ? taker : undefined };
        }
        const read = withWatchedDrawing(def, def.detect(closed, cx as never), closed, cx as never);
        const call = strategyCallFrom(read.overlay as never);
        const problems: string[] = [];
        if (s.strategy !== id) problems.push('the chart holds another strategy than the pick');
        /* V: the word */
        const word = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null);
        if (word === null) { const st = await page.locator('[data-testid^="strategy-call-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid'))).catch(() => []); problems.push(`V no verdict word in the call box (it shows ${JSON.stringify(st).slice(0, 80)})`); }
        else if (word !== read.verdict) problems.push(`V the call box says ${word}, the detector ${read.verdict}`);
        /* N: the numbers (or no box) */
        const box = s.overlays.find((o) => o.name === 'positionBox' && o.groupId === 'strategy_box');
        if (call) {
          if (!box) problems.push('N the detector has a call with a box, the chart has none');
          else { const pv = (box.points ?? []).map((p) => p.value ?? NaN); const want = [call.entry, call.target ?? call.entry, call.stop]; const ts = box.points?.[0]?.timestamp;
            if (pv.length !== 3 || !want.every((w, i) => close(pv[i], w))) problems.push(`N box entry/target/stop ${JSON.stringify(pv)} vs detector ${JSON.stringify(want)}`);
            if (ts !== call.ts) problems.push(`N box anchored on candle ${ts}, detector ${call.ts}`); }
        } else if (box) problems.push('N the chart draws a box, the detector has none (a wait, or the stop too close)');
        compared++;
        if (problems.length) diffs.push(`${tag}${live ? ` inputs ${v}` : ''}: ${problems.join(' ; ')}`);
      }
    }
    console.log(`[A1C] ${coin}: cells compared ${compared}, not offered ${skipped}, differences ${diffs.length}`);
    expect(diffs, diffs.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
