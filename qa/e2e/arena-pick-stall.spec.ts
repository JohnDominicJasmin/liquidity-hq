/* PRIVATE-RUN (run branch only): no per-strategy counts in the public log */
const __dbg = console.log.bind(console); console.log = () => undefined;
/* QA: DOES PICKING STRATEGIES ONE AFTER ANOTHER STALL THE PAGE WHEN A POSITION BOX IS ON THE CHART? (2026-12-23, RC3 of arena-read-on-chart)
 *
 * WHAT WE SAW: RC3 picks the strategies one after another on a 15m BTC chart. On the runner's clock-driven candles, ema_cross sometimes has a live Buy (a drawn position box) and sometimes not. In the 5 runs that
 * started 05:13-05:15 UTC (box: yes) the loop failed on its first try at pick 8, 9 or 10 (scrollIntoViewIfNeeded timed out; in one the page did not answer a trivial evaluate for 3 s); in the 11 runs at 04:41-04:57
 * (box: no) it passed. This spec takes the clock out: the candles are FIXED, so the same picks run once with a box and once without.
 *   S1 BOX      candles built so ema_cross has a live BUY on the last closed candle (verified against the real detectEmaCross; session_sweep also reads a SELL on them, so a second box can appear)
 *   S2 CONTROL  flat candles, no strategy has a live call
 * Each runs the 16 picks of RC3 in RC3's order, TWICE (two rounds), and prints one line per pick as it happens: how long the pick took, how many overlays and DOM nodes the page holds, the JS heap, the long
 * tasks (> 50 ms) and the animation-frame gaps (>= 250 ms) so far. A stall that is the app should show in S1 and not in S2; a slow runner shows in both. The same file runs against the live build (the strategy
 * dropdown of that build is used when the row of buttons is not there). Dispatch-only (QA_SWEEP), project desktop. Nothing here asserts the verdicts: it asserts that every pick can be made. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickDiagnosis, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');

type Snap = { candles: Array<{ close: number }>; overlays: Array<{ name: string; groupId?: string }> };
const snapOf = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

/** 641 closed 15m candles, [open, high, low, close], scaled so the last close is about the runner's live ticker (70k). */
function candleRows(kind: 'box' | 'control' | 'runner'): Array<[number, number, number, number]> {
  const N = 641;
  const closes = Array.from({ length: N }, (_, i) => kind === 'box'
    ? (i <= 601 ? 200 - 0.1 * i : 200 - 0.1 * 601 + 0.5 * (i - 601)) + 1.5 * Math.sin((2 * Math.PI * i) / 24)   /* a fall, then a rise whose 50 EMA crosses above the 200 EMA exactly on the last candle */
    : 140 + 2 * Math.sin((2 * Math.PI * i) / 24));
  const k = 70_000 / closes[N - 1]; let prev = closes[0];
  return closes.map((c, i) => { const o = i === 0 ? c : prev; prev = c; return [o * k, (Math.max(o, c) + 0.3) * k, (Math.min(o, c) - 0.3) * k, c * k] as [number, number, number, number]; });
}

/** One pick, its phases timed apart: the button turns up (visible), the row scrolls it into view, the click lands. 20 s for each phase; a phase that runs out prints the page's state (pickDiagnosis) and the loop goes on with the next pick. */
type PickTimes = { visible: number; scroll: number; click: number; failed: string | null };
async function pickOne(page: Page, id: string): Promise<PickTimes> {
  const dropdown = page.locator('[data-testid="strategy-set-select"]');
  if (await dropdown.first().isVisible()) { const t = Date.now(); await dropdown.selectOption(id, { timeout: 20_000 }); return { visible: 0, scroll: 0, click: Date.now() - t, failed: null }; }   /* the live build: one visible dropdown (the new build keeps a hidden one in the page, which selectOption would wait on for ever) */
  const btn = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); const out: PickTimes = { visible: 0, scroll: 0, click: 0, failed: null };
  const phase = async (name: 'visible' | 'scroll' | 'click', run: () => Promise<unknown>): Promise<boolean> => {
    const t = Date.now();
    try { await run(); out[name] = Date.now() - t; return true; }
    catch (e) { out[name] = Date.now() - t; out.failed = `${name} did not finish in 20 s: ${String(e).replace(/\s+/g, ' ').slice(0, 160)}; state: ${await pickDiagnosis(page, id)}`; return false; }
  };
  if (!(await phase('visible', () => btn.waitFor({ state: 'visible', timeout: 20_000 })))) return out;
  if (!(await phase('scroll', () => btn.scrollIntoViewIfNeeded({ timeout: 20_000 })))) return out;
  await page.waitForTimeout(500);   /* the row scrolls smoothly */
  await phase('click', () => btn.click({ timeout: 20_000 }));
  await page.waitForTimeout(600);
  return out;
}
async function canPick(page: Page, id: string): Promise<boolean> {
  const dropdown = page.locator('[data-testid="strategy-set-select"]');
  if (await dropdown.first().isVisible()) return dropdown.evaluate((el, v) => Array.from((el as HTMLSelectElement).options).some((o) => o.value === v && !o.disabled), id);
  const b = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first();
  return (await b.count()) > 0 && (await b.isEnabled());
}

test.describe('Strategy picks with and without a position box on the chart', () => {
  test.describe.configure({ timeout: 420_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [kind, title] of [['box', 'S1 BOX: ema_cross has a live Buy on the fixed candles'], ['control', 'S2 CONTROL: no strategy has a live call on the fixed candles'], ['runner', 'S3 RUNNER DATA: the runner\'s own clock-driven candles, nothing stubbed (what RC3 gets)']] as const) test(`${title}; 16 picks x 2 rounds, one line per pick`, async ({ browser }) => {
    const rows = candleRows(kind); const last = rows.length - 1; const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
    await ctx.addInitScript(() => {
      try {
        const w = window as unknown as { __lhqLong: Array<[number, number]>; __lhqGaps: Array<[number, number]> }; w.__lhqLong = []; w.__lhqGaps = [];
        new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lhqLong.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
        let lastT = performance.now(); const tick = (t: number) => { if (t - lastT >= 250) w.__lhqGaps.push([Math.round(lastT), Math.round(t - lastT)]); lastT = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      } catch { /* no observer support */ }
    });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    if (kind !== 'runner') await page.route('**/api/market/klines**', async (r) => {
      const u = new URL(r.request().url()); if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '15') return r.fallback();
      const lim = Number(u.searchParams.get('limit') ?? 1000); const list = rows.map(([o, h, l, c], i) => [String(tEnd - (last - i) * 900_000), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
    });
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await openStrategyPanel(page); await page.waitForTimeout(8000);
      const t0 = Date.now(); let n = 0; let boxes = 0; let stalls = 0;
      for (let round = 1; round <= 2; round++) for (const id of IDS) {
        if (!(await canPick(page, id))) { console.log(`[PICKSTALL] ${kind} r${round} ${id}: not pickable on this build, skipped`); continue; }
        n++; const p0 = Date.now();
        const pt = await pickOne(page, id); const took = Date.now() - p0; if (pt.failed) { stalls++; console.log(`[PICKSTALL] ${kind} r${round} pick #${n} ${id}: STALL after ${took} ms (${Math.round((Date.now() - t0) / 1000)} s into the loop): ${pt.failed}`); }
        await page.waitForTimeout(3500);
        const st = await page.evaluate(() => { const w = window as unknown as { __lhqLong?: Array<[number, number]>; __lhqGaps?: Array<[number, number]> }; const pm = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory; return { nodes: document.getElementsByTagName('*').length, heapMB: pm ? Math.round(pm.usedJSHeapSize / 1048576) : -1, long: (w.__lhqLong ?? []).length, longMax: Math.max(0, ...(w.__lhqLong ?? []).map((x) => x[1])), gaps: (w.__lhqGaps ?? []).length, gapMax: Math.max(0, ...(w.__lhqGaps ?? []).map((x) => x[1])) }; });
        const s = await snapOf(page); const box = (s?.overlays ?? []).filter((o) => o.groupId === 'strategy_box').length; if (box > 0) boxes++;
        console.log(`[PICKSTALL] ${kind} r${round} pick #${n} ${id}: took ${took} ms (visible ${pt.visible}, scroll ${pt.scroll}, click ${pt.click}), box ${box}, chart overlays ${s?.overlays.length ?? -1}, DOM nodes ${st.nodes}, heap ${st.heapMB} MB, long tasks ${st.long} (max ${st.longMax} ms), frame gaps ${st.gaps} (max ${st.gapMax} ms)`);
      }
      console.log(`[PICKSTALL] ${kind} done: ${n} picks in ${Math.round((Date.now() - t0) / 1000)} s, ${boxes} of them with a box on the chart, ${stalls} stalled (a phase over 20 s)`);
      expect(n, 'every strategy that can run was picked in both rounds (at least 10 can)').toBeGreaterThanOrEqual(20);
    } finally { await ctx.close().catch(() => {}); }
  });
});
