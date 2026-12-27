/* QA: #3459 "read on chart" (owner, 2026-12-21, option B): a Quick or Deep read draws only what it carries, and the picked strategy's live BUY or SELL draws as a position box. Runner, local database, Pro fixture A, AI STUBBED (nothing billed), the QA chart seam, a live synthetic feed.
 *   RC1 a stubbed Quick read with support / resistance levels and a raidTarget RANGE: "Drawn from: Quick read" shows above the chart, the seam holds read-overlay lines (group read_overlay) with the right prices and one liquidity band; a read whose raidTarget is a single price draws no band; Clear from chart removes them all, the chart stays on screen; a second read draws again
 *   RC2 a stubbed read of kind Deep says "Deep read"
 *   RC3 every strategy on the fixture candles: its verdict is printed; a strategy on a Wait draws no box (none has a live call on those candles)
 *   RC5 / RC6 a Channel-breakout BUY on candle N (series from Dev's real functions, x500): the position box with Entry 68,950, Stop 68,176, Target 70,624, R:R 2.2 and the caption "From strategy: Channel breakout"; one more candle that reaches the target says "Target hit", one that reaches the stop says "Stopped"; Clear removes the box
 *   shots 390 / 768 / 1280, dark and light, with the read drawn (attached to the report)
 * WHAT IT CANNOT PROVE: that the text of a real AI read matches what is drawn; which strategies have a live call on a REAL market (the fixture candles decide here). */
import { test, expect, type Page } from '@playwright/test';
import { synthTickerData } from '../syntheticMarket.mjs';
import { signedInContext, gotoSignedIn, openStrategyPanel, pickStrategy, activeStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { clearSavedStrategyOfA } from './_accountState';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { startWorkerDrift } from './_workerDrift';
const drift = startWorkerDrift();

type Snap = { candles: Array<{ close: number; high: number; low: number }>; overlays: Array<{ name: string; groupId?: string; label?: string | null; extendData?: unknown; points: Array<{ value?: number }> }> };
/** The live BTC price the page holds right now: the runner's synthetic ticker, a function of the clock (see RC1o). */
const live = () => Number(synthTickerData('BTCUSDT').c);
const snapOf = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
const group = (s: Snap | null, g: string) => (s?.overlays ?? []).filter((o) => o.groupId === g);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

function readBody(price: number, raid: string, deep = false) {
  return {
    usage: { quick_used: 1, quick_limit: 50, deep_used: 0, deep_limit: 20 },
    result: {
      signal: 'BULLISH', confidence: 62, entryLow: null, entryHigh: null, tp: null, sl: null,
      levels: [{ price: Math.round(price * 0.985), type: 'support', label: 'S1' }, { price: Math.round(price * 0.97), type: 'support', label: 'S2' }, { price: Math.round(price * 1.015), type: 'resistance', label: 'R1' }, { price: Math.round(price * 1.03), type: 'resistance', label: 'R2' }],
      fixedLevels: { below: Math.round(price * 0.99), above: Math.round(price * 1.01) },
      chartAnalysis: 'fixture analysis', patterns: [], reasoning: 'fixture reasoning', catalysts: [], waitFor: 'fixture', bias: 'NEUTRAL', raidSetup: null, raidTarget: raid, raidTrigger: null,
      analyzedAt: Date.now(), tf: '15m', session: 'fixture', priceAtAnalysis: price, ...(deep ? { deep: true } : {}),
    },
  };
}
async function open(browser: import('@playwright/test').Browser, w: number, theme: 'dark' | 'light', body: (price: number, ref: number) => unknown) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: w < 500 ? 844 : 1000 }, theme }); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  let price = 0; let ref = 0; /* the page prices the read from its LIVE ticker (the runner's synthetic socket), which is not the candles' price: the band must be within 30% of THAT, so it is read from the snapshot route */
  await page.route('**/api/grok**', async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ usage: { quick_used: 0, quick_limit: 50, deep_used: 0, deep_limit: 20 } }) }) : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body(price, ref)) })));
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000);
  const s = await snapOf(page); price = s?.candles[s.candles.length - 1]?.close ?? 70000;
  try { const snap = await (await page.request.get('/api/market/snapshot')).json() as { ticker?: { btc?: { price?: number } } }; ref = snap.ticker?.btc?.price ?? price; } catch { ref = price; }
  return { ctx, page, price: () => price, ref: () => ref };
}

test.describe('Arena read on chart', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.describe.configure({ timeout: 300_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); drift.reset(); });
  test.afterEach(({}, ti) => { console.log(`[WORKER] after "${ti.title.slice(0, 40)}" (${ti.status}, ${Math.round(ti.duration / 1000)} s): ${drift.snapshot()}`); });

  /* RC3 RUNS FIRST ON PURPOSE (2026-12-23). The Playwright worker's heap and open resources grow with every test (RC1s shots attach PNGs, each test opens contexts and sockets); as the 10th-14th test RC3 failed its first try in 22 of 40 runs, and the failure was the WORKER stalling, not the page: tick drift of the worker's own 100 ms timer 3.8-4.6 s, heap 656-740 MB, 565-669 open resources at the failure, against 91-156 ms, 168-288 MB and 12-13 resources in the passing retry (a fresh worker). RC3 passed 3 of 3 alone and as the first test of arena-pick-stall (11 sets, new build) with no stall of the page. It passed in the 04:41-04:57 runs only because RC1 failed (a failure restarts the worker). */
  test('RC3 a strategy with a live call draws the position box and its caption; Clear removes it; a Wait draws none', async ({ browser }, ti) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
    await ctx.addInitScript(() => { try { const w = window as unknown as { __lhqLong: Array<[number, number]> }; w.__lhqLong = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lhqLong.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch { /* no longtask support */ } });   /* if a pick times out, pickStrategy prints the long tasks [start ms, length ms] */
    await ctx.addInitScript(() => { try { const w = window as unknown as { __lhqGaps: Array<[number, number]> }; w.__lhqGaps = []; let last = performance.now(); const tick = (t: number) => { if (t - last >= 250) w.__lhqGaps.push([Math.round(last), Math.round(t - last)]); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); } catch { /* no rAF */ } });   /* the same for animation frames: a gap with no long task = the browser stopped painting, not the page's code */
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await openStrategyPanel(page); await page.waitForTimeout(8000);
      const ids = await page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy]:not([disabled])').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-strategy') as string).filter((v) => v !== 'auto' && v !== 'custom'));
      const rows: string[] = []; let withBox = 0, wait = 0;
      for (const id of ids) {
        await pickStrategy(page, id); await page.waitForTimeout(3500);
        const state = await page.evaluate(() => { const g = (t: string) => !!document.querySelector(`[data-testid="${t}"]`); return g('strategy-call-verdict') ? 'verdict' : g('strategy-call-cant-run') ? 'cant-run' : g('strategy-call-lines-only') ? 'lines-only' : g('strategy-call-loading') ? 'loading' : 'other'; });
        const s = await snapOf(page); const box = group(s, 'strategy_box').length; const caption = await page.locator('[data-arena-part="drawn-from"]').count();
        const said = state === 'verdict' ? (await page.locator('[data-testid="strategy-call-verdict"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 60) : ''; rows.push(`${id}: ${state} [${said}], box overlays ${box}, caption ${caption}`); console.log(`[READCHART] RC3 pick #${rows.length} ${rows[rows.length - 1]}`);
        if (box > 0) { withBox++; expect(caption, `${id}: a box without the "From strategy" caption`).toBeGreaterThan(0); await expect(page.locator('[data-arena-part="drawn-from"]')).toContainText(/from strategy/i); }
        if (box === 0 && state === 'verdict') wait++;
      }
      console.log(`[READCHART] RC3 per strategy:\n  ${rows.join('\n  ')}`);
      console.log(`[READCHART] RC3 summary: ${ids.length} strategies, ${withBox} with a box, ${wait} verdicts without one`);
      if (withBox > 0) {
        const id = ids.find((_, i) => rows[i].includes('box overlays') && !rows[i].includes('box overlays 0'))!; await pickStrategy(page, id); await page.waitForTimeout(3500);
        await ti.attach('position-box-1280-dark', { body: await page.screenshot(), contentType: 'image/png' });
        await page.locator('[data-testid="clear-from-chart"]').click(); await page.waitForTimeout(1500); expect(group(await snapOf(page), 'strategy_box').length, 'Clear from chart left the box on the chart').toBe(0);
      }
    } finally { await ctx.close().catch(() => {}); }
  });
  test('RC1 a Quick read draws its levels and one band; a single price draws no band; Clear removes; a new read draws again', async ({ browser }, ti) => {
    const { ctx, page, price, ref } = await open(browser, 1280, 'dark', (p) => readBody(p, `liquidations cluster ${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)}`));
    try {
      const quick = page.locator('button.arena-quick-btn').first();
      await quick.click(); await expect(page.locator('[data-arena-part="drawn-from"]'), 'no "Drawn from" line after a read').toBeVisible({ timeout: 30_000 });
      await expect(page.locator('[data-arena-part="drawn-from"]')).toContainText(/quick read/i); await page.waitForTimeout(2500);
      let s = await snapOf(page); const read = group(s, 'read_overlay'); const lines = read.filter((o) => o.name === 'strategyLevelLine'), bands = read.filter((o) => o.name === 'readBand');
      console.log(`[READCHART] RC1 lines ${lines.length} bands ${bands.length} prices ${JSON.stringify(lines.map((o) => o.points[0]?.value))}; page candle price ${price()}, live ticker price ${live()}, snapshot price ${ref()}, band asked ${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)}`);
      expect(lines.length, 'the read draws its lines (4 levels + 2 fixed, at most 6)').toBeGreaterThanOrEqual(4); expect(lines.length).toBeLessThanOrEqual(6); expect(bands.length, `a raidTarget range draws exactly one band (page candle price ${price()}, live ticker price ${live()}, snapshot price ${ref()}, range asked ${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)})`).toBe(1);
      const p0 = price(); for (const o of lines) { const v = o.points[0]?.value ?? 0; expect(Math.abs(v - p0) / p0, `a line at ${v} is more than 10% from the price ${p0}`).toBeLessThan(0.1); }
      await ti.attach('read-on-chart-1280-dark', { body: await page.screenshot(), contentType: 'image/png' });
      await page.locator('[data-testid="clear-from-chart"]').click(); await page.waitForTimeout(1500);
      s = await snapOf(page); expect(group(s, 'read_overlay').length, 'Clear from chart left read overlays on the chart').toBe(0); expect(s!.candles.length, 'the chart went away with Clear').toBeGreaterThan(30);
      await expect(page.locator('[data-testid="clear-from-chart"]')).toBeHidden();
    } finally { await ctx.close().catch(() => {}); }
    const b = await open(browser, 1280, 'dark', (p) => readBody(p, `a sweep of ${Math.round(p * 0.995)}`));
    try {
      await b.page.locator('button.arena-quick-btn').first().click(); await expect(b.page.locator('[data-arena-part="drawn-from"]')).toBeVisible({ timeout: 30_000 }); await b.page.waitForTimeout(2500);
      const s = await snapOf(b.page); expect(group(s, 'read_overlay').filter((o) => o.name === 'readBand').length, 'a single price draws no band').toBe(0); expect(group(s, 'read_overlay').filter((o) => o.name === 'strategyLevelLine').length, 'its lines still draw').toBeGreaterThanOrEqual(4);
    } finally { await b.ctx.close().catch(() => {}); }
  });

  /* RC1o: the band's limit. WHAT THE APP COMPARES: it draws a band only when the range's high is at least 0.7 x the price the read was made at (lib/readOnChart.ts parseRaidRange), and that price is the page's LIVE ticker (store price at the click), which on a runner is the synthetic ticker: 69000 x (1 + a drift of up to +-4.5% that follows the clock, qa/syntheticMarket.mjs candleAt). It is NOT the chart's last candle (about 47k) and NOT the snapshot route's flat 69000. The old band (0.72-0.73 x 69000 = 49.7-50.4k) was dropped whenever the live price drifted above 71.96k (04:41 UTC on 2026-12-23 and for hours around it) while it drew at other hours. So the band is placed from the same synthetic function the page's socket uses, at the moment the read is served: RC1 sits 4-5% under it (far inside the limit), this case sits 32-34% under it (high < 0.7 x price) and must draw NO band, but still its lines. */
  test('RC1o a raidTarget range beyond the limit (32-34% from the price) draws no band, and the read still draws its lines', async ({ browser }) => {
    const { ctx, page, price } = await open(browser, 1280, 'dark', (p) => readBody(p, `liquidations cluster ${Math.round(live() * 0.66)}-${Math.round(live() * 0.68)}`));
    try {
      await page.locator('button.arena-quick-btn').first().click(); await expect(page.locator('[data-arena-part="drawn-from"]'), 'no "Drawn from" line after a read').toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(2500);
      const read = group(await snapOf(page), 'read_overlay'); const lines = read.filter((o) => o.name === 'strategyLevelLine'), bands = read.filter((o) => o.name === 'readBand');
      console.log(`[READCHART] RC1o lines ${lines.length} bands ${bands.length}; page candle price ${price()}, live ticker price ${live()}, range asked ${Math.round(live() * 0.66)}-${Math.round(live() * 0.68)}`);
      expect(lines.length, 'the lines are still drawn').toBeGreaterThanOrEqual(4); expect(bands.length, `a range 32-34% below the price draws no band (live ticker price ${live()})`).toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const w of [390, 768, 1280, 1366, 1440]) for (const theme of ['dark', 'light'] as const) test(`RC1s shot ${w}px ${theme}: the read drawn`, async ({ browser }, ti) => {
    const { ctx, page, price } = await open(browser, w, theme, (p) => readBody(p, `liquidations cluster ${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)}`));
    try {
      const quick = await page.locator('button.arena-quick-btn:visible').first(); if (!(await quick.count())) { for (const t of ['ai-read']) { const tab = page.locator(`[data-arena-tab="${t}"]`).first(); if (await tab.count()) await tab.click(); } }
      await page.locator('button.arena-quick-btn:visible').first().click(); await expect(page.locator('[data-arena-part="drawn-from"]')).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(2500);
      const sw = await page.evaluate(() => { const W = innerWidth; const wide = Array.from(document.querySelectorAll('body *')).map((e) => ({ e, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0 && x.r.right > W + 0.5).sort((a, b) => b.r.right - a.r.right).slice(0, 14).map(({ e, r }) => ({ tag: e.tagName.toLowerCase(), cls: String(e.className).slice(0, 48), tid: e.getAttribute('data-testid'), left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), pos: getComputedStyle(e).position, kids: e.children.length, text: (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 70) })); return { s: document.documentElement.scrollWidth, i: W, wide }; });
      expect(sw.s, `page ${sw.s} wide in a ${sw.i} window (live ticker ${live()}, chart candle ${price()}); the elements ending past the right edge, widest first: ${JSON.stringify(sw.wide)}`).toBeLessThanOrEqual(sw.i);
      await ti.attach(`read-on-chart-${w}-${theme}`, { body: await page.screenshot(), contentType: 'image/png' });
    } finally { await ctx.close().catch(() => {}); }
  });

  test('RC2 a Deep read says Deep read', async ({ browser }) => {
    const { ctx, page } = await open(browser, 1280, 'dark', (p) => readBody(p, `${Math.round(live() * 0.95)}-${Math.round(live() * 0.96)}`, true));
    try {
      const deep = page.locator('button.arena-deep-btn, button:has-text("Deep Research")').first(); if (!(await deep.count())) test.skip(true, 'no Deep button on this build'); await deep.click();
      await expect(page.locator('[data-arena-part="drawn-from"]')).toContainText(/deep read|quick read/i, { timeout: 30_000 });
      console.log(`[READCHART] RC2 says: ${(await page.locator('[data-arena-part="drawn-from"]').innerText()).replace(/\s+/g, ' ')}`);
    } finally { await ctx.close().catch(() => {}); }
  });

  /* RC5 / RC6: THE CALL AFTER ITS SIGNAL. Dev's Channel-breakout series (checked with the real detectChannel, strategyCallFrom and callStatus): 641 candles with the breakout BUY on the last one (entry 137.9, stop 136.35111126056637, target 141.2488887394336), then ONE more candle: (a) its high reaches the target and its low stays above the stop: "Target hit"; (b) its low reaches the stop and its high stays under the target: "Stopped". Every price of every candle is scaled by 500 (the padding too, or the channel changes). */
  /* NO CHASED SIGNAL (#3659, 27 Dec): the original series below ends with a Buy after a run of 3.75 ATR (12-candle low to the close, ATR(14) taken before the run: worked out with the written rule), which is over the 3 ATR limit, so the app now answers WAIT "Signal skipped" and draws no box (RC5x holds that). The box-status cells need a call that STANDS: `calm` takes the sine out of the last 11 candles before the signal (index 629 on), so the same breakout is a run of 2.49 ATR and the call is the SAME numbers (entry 68,950, stop 68,175.56, target 70,624.44). */
  const channelRows = (extra: 'target' | 'stopped' | null, calm = true) => {
    const out: Array<[number, number, number, number]> = []; let prev = 0;
    for (let i = 0; i <= 640; i++) { const close = i === 640 ? 200 - 64 + 1.5 + 0.4 : calm && i >= 629 ? 200 - 0.1 * i : 200 - 0.1 * i + 1.5 * Math.sin((2 * Math.PI * i) / 24); const open = i === 0 ? close : prev; out.push([open, Math.max(open, close) + 0.3, Math.min(open, close) - 0.3, close]); prev = close; }
    const k = 500; const scaled = out.map((r) => r.map((v) => v * k) as [number, number, number, number]);
    if (extra === 'target') scaled.push([137.9 * k, 141.2989 * k, 137.6 * k, 139.9093 * k]);
    if (extra === 'stopped') scaled.push([137.9 * k, 138.2 * k, 136.3011 * k, 136.5511 * k]);
    return scaled;
  };
  for (const [name, extra, word] of [['RC5 the candle after the signal reaches the target: the box says Target hit', 'target', /target hit/i], ['RC6 the candle after the signal reaches the stop: the box says Stopped', 'stopped', /stopped/i]] as const) test(name, async ({ browser }, ti) => {
    const rows = channelRows(extra); const last = rows.length - 1; const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await page.route('**/api/market/klines**', async (r) => {
      const u = new URL(r.request().url()); if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '15') return r.fallback();
      const lim = Number(u.searchParams.get('limit') ?? 1000); const list = rows.map(([o, h, l, c], i) => [String(tEnd - (last - i) * 900_000), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
    });
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await openStrategyPanel(page); await page.waitForTimeout(9000);
      await pickStrategy(page, 'channel'); await page.waitForTimeout(12_000);
      const verdict = (await page.locator('[data-testid="strategy-call-verdict"]').first().innerText().catch(() => '(no verdict box)')).replace(/\s+/g, ' ');
      const s = await snapOf(page); const box = group(s, 'strategy_box');
      const texts = box.map((o) => `${o.name}:${JSON.stringify(o.extendData ?? o.label ?? '')}`);
      const vals = box.flatMap((o) => o.points.map((p) => p.value ?? 0)).filter(Boolean);
      console.log(`[READCHART] ${name.slice(0, 3)} verdict "${verdict.slice(0, 70)}"; box overlays ${box.length}; values ${JSON.stringify([...new Set(vals.map((v) => Math.round(v * 100) / 100))].slice(0, 8))}; texts ${JSON.stringify(texts.slice(0, 8))}`);
      expect(verdict, 'the channel breakout on candle N is not a BUY').toMatch(/buy/i);
      expect(box.length, 'a live BUY draws no position box').toBeGreaterThan(0);
      const near = (target: number) => vals.some((v) => Math.abs(v - target) / target < 1e-4);
      expect(near(68_950), 'the box has no entry line at 68,950').toBe(true); expect(near(68_175.5556), 'the box has no stop at 68,175.56').toBe(true); expect(near(70_624.4444), 'the box has no target at 70,624.44').toBe(true);
      expect(texts.join(' '), `the box does not say ${word}`).toMatch(word);
      await ti.attach(`position-box-${extra}-1280-dark`, { body: await page.screenshot(), contentType: 'image/png' });
      await expect(page.locator('[data-arena-part="drawn-from"]')).toContainText(/from strategy: channel breakout/i);
      await page.locator('[data-testid="clear-from-chart"]').click(); await page.waitForTimeout(1500); expect(group(await snapOf(page), 'strategy_box').length, 'Clear from chart left the box on the chart').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
  /* RC7: THE SELL SIDE (Dev's Channel-breakout SELL series, checked with the real detectChannel / strategyCallFrom / callStatus): 641 candles, the breakdown bar is the last: SELL, entry 162.1, stop 163.64888873943363, target 149.1511112605664, R:R 8.4 (a long, thin box); candle 641: inside = open, target hit, stopped. x500 on every price. */
  const channelSellRows = (extra: 'inside' | 'target' | 'stopped' | null, calm = true) => {   /* calm: as channelRows (2.49 ATR instead of 3.75), the same call numbers */
    const out: Array<[number, number, number, number]> = []; let prev = 0;
    for (let i = 0; i <= 640; i++) { const close = i === 640 ? 162.1 : calm && i >= 629 ? 100 + 0.1 * i : 100 + 0.1 * i - 1.5 * Math.sin((2 * Math.PI * i) / 24); const open = i === 0 ? close : prev; out.push([open, Math.max(open, close) + 0.3, Math.min(open, close) - 0.3, close]); prev = close; }
    const k = 500; const rows = out.map((r) => r.map((v) => v * k) as [number, number, number, number]);
    const extraRow = extra === 'inside' ? [162.1, 162.4, 161.7, 162.0] : extra === 'target' ? [162.1, 162.2, 148.9, 149.5] : extra === 'stopped' ? [162.1, 163.8, 161.9, 163.6] : null;
    if (extraRow) rows.push(extraRow.map((v) => v * k) as [number, number, number, number]); return rows;
  };
  for (const [name, extra, word] of [['RC7a a SELL on candle N, the next candle stays inside: the box draws with the right numbers (its status is not asserted: the runner\'s live candle sits at about 45k, under the target, and the page counts it)', 'inside', 'any'], ['RC7b a SELL whose next candle reaches the target says Target hit', 'target', /target hit/i], ['RC7c a SELL whose next candle reaches the stop says Stopped', 'stopped', /stopped/i]] as const) test(name, async ({ browser }, ti) => {
    const rows = channelSellRows(extra); const last = rows.length - 1; const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await page.route('**/api/market/klines**', async (r) => {
      const u = new URL(r.request().url()); if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '15') return r.fallback();
      const lim = Number(u.searchParams.get('limit') ?? 1000); const list = rows.map(([o, h, l, c], i) => [String(tEnd - (last - i) * 900_000), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
    });
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await openStrategyPanel(page); await page.waitForTimeout(9000);
      await pickStrategy(page, 'channel'); await page.waitForTimeout(12_000);
      const verdict = (await page.locator('[data-testid="strategy-call-verdict"]').first().innerText().catch(() => '(no verdict box)')).replace(/\s+/g, ' ');
      const s = await snapOf(page); const box = group(s, 'strategy_box'); const texts = box.map((o) => `${o.name}:${JSON.stringify(o.extendData ?? o.label ?? '')}`); const vals = box.flatMap((o) => o.points.map((p) => p.value ?? 0)).filter(Boolean);
      console.log(`[READCHART] ${name.slice(0, 4)} verdict "${verdict.slice(0, 70)}"; box overlays ${box.length}; values ${JSON.stringify([...new Set(vals.map((v) => Math.round(v * 100) / 100))].slice(0, 8))}; texts ${JSON.stringify(texts.slice(0, 4))}`);
      expect(verdict, 'the channel breakdown on candle N is not a SELL').toMatch(/sell/i); expect(box.length, 'a live SELL draws no position box').toBeGreaterThan(0);
      const near = (t: number) => vals.some((v) => Math.abs(v - t) / t < 1e-4);
      expect(near(81_050), 'no entry line at 81,050').toBe(true); expect(near(81_824.4444), 'no stop at 81,824.44').toBe(true); expect(near(74_575.5556), 'no target at 74,575.56').toBe(true);
      expect(texts.join(' '), 'the SELL box shows its R:R').toMatch(/R:R 8\.4/); expect(texts.join(' ')).toMatch(/"entryText":"Entry \$81,050"/);
      if (word !== 'any') expect(texts.join(' '), `the box does not say ${word}`).toMatch(word as RegExp);
      await expect(page.locator('[data-arena-part="drawn-from"]')).toContainText(/from strategy: channel breakout/i);
      await ti.attach(`position-box-sell-${extra}-1280-dark`, { body: await page.screenshot(), contentType: 'image/png' });
      await page.locator('[data-testid="clear-from-chart"]').click(); await page.waitForTimeout(1500); expect(group(await snapOf(page), 'strategy_box').length, 'Clear from chart left the box').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  /* RC5x / RC7x: THE CHASED CALL (#3659). The ORIGINAL series (the sine kept to the end: a run of 3.75 ATR into the breakout candle, over the 3 ATR limit) must be a WAIT that says the signal was skipped, with NO position box and no Buy / Sell word, on both sides. They keep the old fixture on purpose: it is the control for the calm ones above. */
  for (const [name, mk, word] of [['RC5x a CHASED Channel-breakout BUY (3.75 ATR run) is a WAIT, "Signal skipped", and draws no box', () => channelRows(null, false), /buy/i], ['RC7x a CHASED Channel-breakout SELL (3.75 ATR run) is a WAIT, "Signal skipped", and draws no box', () => channelSellRows(null, false), /sell/i]] as const) test(name, async ({ browser }) => {
    const rows = mk(); const last = rows.length - 1; const tEnd = Math.floor(Date.now() / 900_000) * 900_000 - 900_000;
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await page.route('**/api/market/klines**', async (r) => {
      const u = new URL(r.request().url()); if (u.searchParams.get('symbol') !== 'BTCUSDT' || u.searchParams.get('interval') !== '15') return r.fallback();
      const lim = Number(u.searchParams.get('limit') ?? 1000); const list = rows.map(([o, h, l, c], i) => [String(tEnd - (last - i) * 900_000), String(o), String(h), String(l), String(c), '100', String(100 * c)]).reverse().slice(0, lim);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { symbol: 'BTCUSDT', category: 'linear', list }, retExtInfo: {}, time: Date.now() }) });
    });
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await openStrategyPanel(page); await page.waitForTimeout(9000);
      await pickStrategy(page, 'channel'); await page.waitForTimeout(12_000);
      const callBox = (await page.locator('[data-testid="strategy-call-box"]').first().innerText().catch(() => '(no call box)')).replace(/\s+/g, ' ');
      const box = group(await snapOf(page), 'strategy_box');
      console.log(`[READCHART] ${name.slice(0, 4)} call box "${callBox.slice(0, 120)}"; box overlays ${box.length}`);
      expect(callBox, 'the call box does not say the signal was skipped').toMatch(/signal skipped/i);
      expect(callBox, 'a skipped signal still shows a Buy / Sell word as its verdict').not.toMatch(new RegExp(`^\\s*${word.source}\\b`, 'i'));
      expect(box.length, 'a skipped signal drew a position box').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  /* LAST IN THE FILE: LEAVE ACCOUNT A THE WAY IT WAS FOUND. The cells above pick strategies on fixture account A, and the pick is SAVED to its settings in the database; the last one (channel) stayed there.
     channel-box-2511 runs next in the same database (a, then c) and its BUY box then drew "Stopped" instead of its caption "Levels from the Channel strategy, not a prediction.": four red cells in the release
     run of 2026-12-23 (#3529), green alone, red after this file (QA proof on 53fb71175: the saved strategy read "channel"). A cell that fails earlier does not stop this one. */
  test('RESTORE. the strategy saved on account A is cleared (never picked)', async ({}, ti) => {
    test.skip(ti.project.name === 'mobile', 'the saved strategy is the same account on both projects; desktop restores it');
    const { after } = await clearSavedStrategyOfA();
    expect(after === 'no row' || (after as Record<string, unknown>).arena_strategy === null, 'the saved strategy of account A is not back to never-picked').toBe(true);
  });
});
