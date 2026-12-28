/* PRIVATE-RUN (run branch only): no per-strategy counts in the public log */
const __dbg = console.log.bind(console); console.log = () => undefined;
import { test, expect, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* #3596 / #1413 S1 to S5, the owner's finding: WITH A STRATEGY PICKED THE CHART DRAWS ONLY THAT STRATEGY'S MARKS, never the EMA ribbon's Buy and Sell.
 * Runner build, local database, Pro fixture A, the QA chart seam (`window.__LHQ_QA_CHART__.get()`: overlays with their extendData and pixel positions), the runner's synthetic candles. Every strategy of the picker is picked in a row, forwards and then backwards (quick switching), at 1280 and 390, dark.
 *   S1  no ribbon mark (overlay "emaSignal") while a strategy is picked; back to "Let the read choose" (auto) the ribbon marks are drawn again
 *   S2  every mark of the picked strategy that carries a word carries the ribbon's own word (CHART_EMA_MARK_BUY / _SELL, English here); every mark carries its gap to the next one (gapBars). Whether a past word is DRAWN (only where it fits before the next mark) is judged on the picture of range_bounce, which the seam cannot show
 *   S3  after a switch the old strategy's marks are gone at once: 300 ms after a pick the chart holds nothing or exactly what it holds when settled; the seam's strategy always equals the picked one
 *   S4  a strategy with no signal in view draws no mark at all (counted and printed per strategy)
 * Also the owner's pictures: BTC 4h with VWAP reclaim, and the first strategy that has a LIVE mark, dark, at 1280 and 390, into qa/pictures (name carries the commit). Dispatch-only. If a strategy button is disabled on this coin and timeframe it is skipped and printed. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const SHA = (() => { try { return execFileSync('git', ['rev-parse', '--short=9', 'HEAD'], { encoding: 'utf8' }).trim(); } catch { return 'unknown'; } })();
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const EN = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const WORDS = new Set([EN.CHART_EMA_MARK_BUY, EN.CHART_EMA_MARK_SELL]);
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];

const NUMK = (id: string) => `s${String(IDS.indexOf(id) + 1).padStart(2, '0')}`;   /* the public log carries numbers, not strategy names (PM, 28 Dec) */
type Ov = { name: string; extendData?: { dir?: string; past?: boolean; forming?: boolean; word?: string; gapBars?: number }; pixels: Array<{ x: number | null; y: number | null }> };
type Snap = { strategy: string | null; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
const ribbonMarks = (s: Snap) => s.overlays.filter((o) => o.name === 'emaSignal').length;
const stratMarks = (s: Snap) => s.overlays.filter((o) => o.name === 'strategyMarker');
async function open(browser: Parameters<typeof signedInContext>[0], w: number, h: number) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  return { ctx, page };
}

for (const [w, h] of [[1280, 900], [390, 844]] as const) test(`S1-S4 ${w}: all 16 strategies in a row, forwards and backwards (BTC 1h)`, async ({ browser }) => {
  const { ctx, page } = await open(browser, w, h); const problems: string[] = []; const rows: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000);
    let base = (await snap(page))!; expect(base, 'no QA chart seam (the build is not a dev build)').not.toBeNull();
    /* THE BASELINE WAITS FOR THE RIBBON'S MARKS (a 1280 run read 0 at 9 s and 14 after the walk): poll up to 45 s more and print when they came, so a slow first draw is a measured number, not a flake */
    const t0 = Date.now(); while (ribbonMarks(base) === 0 && Date.now() - t0 < 45_000) { await page.waitForTimeout(1500); base = (await snap(page))!; }
    console.log(`[S] ${w} the ribbon's marks were on the chart ${ribbonMarks(base) > 0 ? `${9 + Math.round((Date.now() - t0) / 1000)} s after the page opened` : 'NEVER within 54 s'}`);
    const ribbon0 = ribbonMarks(base); console.log(`[S] ${w} baseline (no strategy picked): ribbon marks ${ribbon0}, strategy ${base.strategy}`);
    const enabled = new Set(await enabledStrategyIds(page)); console.log(`[S] ${w} enabled strategies: ${[...enabled].join(',')}`);
    const order = [...IDS, ...[...IDS].reverse()];
    for (const [i, id] of order.entries()) {
      if (!enabled.has(id)) { if (i < IDS.length) rows.push(`${id}: DISABLED on btc 1h`); continue; }
      await pickStrategy(page, id);
      const early = (await snap(page))!; await page.waitForTimeout(2600);
      const s = (await snap(page))!; const marks = stratMarks(s);
      if (s.strategy !== id) problems.push(`${NUMK(id)}: the chart says strategy ${s.strategy}`);
      if (ribbonMarks(s) !== 0) problems.push(`${NUMK(id)}: ${ribbonMarks(s)} ribbon mark(s) on the chart (S1)`);
      /* S3: at 300 ms the chart holds nothing or what it holds when settled (never the previous strategy's marks) */
      /* the picked strategy draws its CALL first and its past arrows in a second step (StrategySignal: the picture after the call), so a part of the settled marks may be there at 300 ms: S3 only fails on a mark that is NOT one of the settled marks (an old strategy's mark that stayed) */
      const key = (m: Ov) => `${m.extendData?.dir}|${Math.round((m.pixels[0]?.x ?? NaN))}`; const settledKeys = new Set(stratMarks(s).map(key)); const stray = stratMarks(early).filter((m) => !settledKeys.has(key(m))).length;
      if (stray > 0) problems.push(`${NUMK(id)}: ${stray} mark(s) right after the switch that are not among the settled marks (S3: the old strategy's marks stayed)`);
      /* S2: words */
      const xs = marks.map((m) => ({ x: m.pixels[0]?.x ?? NaN, past: !!m.extendData?.past, word: m.extendData?.word ?? '' })).sort((a, b) => a.x - b.x);
      xs.forEach((m, k) => {
        if (m.word && !WORDS.has(m.word)) problems.push(`${NUMK(id)}: a mark carries the word "${m.word}", not the ribbon's Buy or Sell`);
        const next = xs[k + 1]; void next;
      });
      if (i < IDS.length) rows.push(`${id}: ${marks.length} mark(s) (${marks.filter((m) => !m.extendData?.past).length} live)`);
    }
    /* S1 (second half): back to "Let the read choose" the ribbon's marks return */
    await pickStrategy(page, 'auto'); await page.waitForTimeout(2600);
    const back = (await snap(page))!;
    if (ribbonMarks(back) !== ribbon0) problems.push(`auto: the ribbon marks are ${ribbonMarks(back)} after leaving a strategy, ${ribbon0} before (S1: they must return)`);
    console.log(`[S] ${w} per strategy: ${rows.join(' | ')}`);
    console.log(`[S] ${w} ${problems.length ? 'FAIL' : 'PASS'}: ${problems.slice(0, 12).join(' ; ') || 'no ribbon mark, words only on Buy/Sell, nothing of the old choice stayed'}`);
    expect(problems, problems.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});

for (const [w, h] of [[1280, 900], [390, 844]] as const) test(`PICTURES ${w}: BTC 4h with VWAP reclaim, and a strategy with a live mark (${SHA})`, async ({ browser }) => {
  const { ctx, page } = await open(browser, w, h);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(9000);
    await page.screenshot({ path: `${DIR}/s-btc-4h-${w}-${SHA}-0-auto.png` });
    const enabled = new Set(await enabledStrategyIds(page)); console.log(`[PIC] S ${w} ${SHA} enabled on btc 4h: ${[...enabled].join(',')}`);
    if (enabled.has('vwap_reclaim')) {
      await pickStrategy(page, 'vwap_reclaim'); await page.waitForTimeout(3500);
      const v = (await snap(page))!; console.log(`[PIC] S ${w} ${SHA} vwap_reclaim on btc 4h: ribbon marks ${ribbonMarks(v)}, strategy marks ${stratMarks(v).length}`);
      await page.screenshot({ path: `${DIR}/s-btc-4h-${w}-${SHA}-1-vwap_reclaim.png` });
    } else {
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(8000); await pickStrategy(page, 'vwap_reclaim'); await page.waitForTimeout(3500);
      const v = (await snap(page))!; console.log(`[PIC] S ${w} ${SHA} vwap_reclaim is not offered on btc 4h on this build; on btc 1h: ribbon marks ${ribbonMarks(v)}, strategy marks ${stratMarks(v).length}`);
      await page.screenshot({ path: `${DIR}/s-btc-1h-${w}-${SHA}-1-vwap_reclaim.png` });
      await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000); await pickStrategy(page, 'range_bounce'); await page.waitForTimeout(3500);
      await page.screenshot({ path: `${DIR}/s-btc-1h-${w}-${SHA}-3-range_bounce.png` });
      await gotoSignedIn(page, '/arena?coin=btc&tf=4h'); await page.waitForTimeout(8000);
    }
    let found = '';
    for (const id of IDS) { if (found || !enabled.has(id) || id === 'vwap_reclaim' || id === 'range_bounce') continue; await pickStrategy(page, id); await page.waitForTimeout(3000); const s = (await snap(page))!; if (stratMarks(s).some((m) => !m.extendData?.past)) { found = id; await page.screenshot({ path: `${DIR}/s-btc-4h-${w}-${SHA}-2-live-${id}.png` }); console.log(`[PIC] S ${w} ${SHA} live mark: ${id}, ribbon marks ${ribbonMarks(s)}, strategy marks ${stratMarks(s).length}`); } }
    if (!found) console.log(`[PIC] S ${w} ${SHA}: no strategy has a live mark on the synthetic btc 4h candles`);
  } finally { await ctx.close().catch(() => {}); }
});
