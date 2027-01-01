/* ROW 374 (PM, 1 Jan 2027): ALL 15 STRATEGIES ON BTC, THE REAL ROUTE IN BETWEEN. Every earlier browser check handed the page candles itself (page.route on /api/market/klines) in the 12-field shape a venue sends, so it never met what the klines route really answers
 * (six fields for a closed Binance futures read since row 366) and CVD absorption said "Needs Binance taker data." on the dev site while every test was green. THIS SPEC STUBS NO KLINES AND NO OPEN-INTEREST READ IN THE BROWSER: the page calls the real routes of the runner's build and only
 * the exchange is replaced (qa/server-intercept.mjs, the local-database run's server side). It picks each of the 15 strategies on BTC 1h and BTC 15m and reads the call box: no strategy may answer "needs data", "no live", "read unavailable", "price data did not load" or stay on "Reading
 * closed candles" unless lib/strategies/availability.ts says it cannot run there (worked out below from that file's rules, for BTC). One line per strategy: state, call, reason, marks. Dispatch-only. Prints "[S374] ..." lines. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installSyntheticSocket } from './_fixtures';
import { synthUpstream } from '../syntheticMarket.mjs';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted, historyEnds } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { pastSignals, withWatchedDrawing, PAST_MARKS_CANDLES } from '../../lib/strategies/chartDrawings.ts';
import { CLOSE_SKEW_MS, TF_MS, dropForming } from '../../lib/candles.ts';
import { ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[S374] ${s}`);
/* the registry's order (lib/strategies/index.ts STRATEGIES) */
const IDS = ['liq_sweep_mss', 'ny_open_breakout', 'ema_stack', 'supply_demand', 'bb_squeeze', 'vwap_reclaim', 'rsi_divergence', 'ema_cross', 'sr_flip', 'range_bounce', 'fvg', 'session_sweep', 'funding_oi_squeeze', 'cvd_absorption', 'bos_fvg'];
const MIN = 60_000, HOUR = 3_600_000;
/** lib/strategies/availability.ts, for a coin with Binance futures (BTC): which strategies cannot run on this timeframe, by design */
const cannotRun = (id: string, tfMs: number) => {
  switch (id) {
    case 'ny_open_breakout': return tfMs < 5 * MIN || tfMs > 30 * MIN || (30 * MIN) % tfMs !== 0;
    case 'session_sweep': return tfMs < 5 * MIN || tfMs > HOUR;
    case 'vwap_reclaim': return tfMs > HOUR;
    case 'funding_oi_squeeze': return tfMs < 5 * MIN;
    default: return false;
  }
};
const BAD = /needs binance taker|needs live funding|needs futures|no live|read unavailable|price data did not load|could not load|couldn.t load|failed to load/i;
type Ov = { name: string; extendData?: { past?: boolean; forming?: boolean } };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<{ overlays: Ov[]; coin: string; tf: string } | null>;
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();

for (const [tf, tfMs] of [['1h', HOUR], ['15m', 15 * MIN]] as const) test(`BTC ${tf}: all 15 strategies answer from the real klines route; none says it needs data unless availability.ts says it cannot run`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page); const problems: string[] = [];
  const klines: string[] = []; page.on('response', (r) => { const u = r.url(); if (/\/api\/market\/klines\?/.test(u) && /source=binance-futures/.test(u) && /closed=1/.test(u)) klines.push(`${r.status()} ${new URL(u).searchParams.get('interval')} limit=${new URL(u).searchParams.get('limit')}`); });
  try {
    await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(6000);
    const rows: string[] = [];
    for (const id of IDS) {
      const btn = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first();
      await btn.waitFor({ state: 'visible', timeout: 20_000 }); await btn.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined); await page.waitForTimeout(400);
      const disabled = await btn.isDisabled().catch(() => false); const title = (await btn.getAttribute('title').catch(() => '')) ?? '';
      const want = cannotRun(id, tfMs);
      if (disabled !== want) problems.push(`${tf} ${id}: the menu button is ${disabled ? 'greyed' : 'open'} but availability.ts says it ${want ? 'cannot' : 'can'} run on BTC ${tf}`);
      if (disabled) { rows.push(`${id}: CANNOT RUN BY DESIGN (greyed: "${oneLine(title)}")`); say(`${tf} ${id}: cannot run by design, greyed: "${oneLine(title)}"`); continue; }
      await btn.click({ timeout: 10_000 }); await page.waitForTimeout(800);
      const box = page.locator('[data-testid="strategy-call-box"]').first();
      let loading = true;
      for (let i = 0; i < 50 && loading; i++) { loading = (await box.locator('[data-testid="strategy-call-loading"]').count()) > 0 || (await box.count()) === 0; if (loading) await page.waitForTimeout(500); }
      await page.waitForTimeout(5000);   /* the past marks are worked out after the call */
      const text = oneLine(await box.innerText({ timeout: 4000 }).catch(() => ''));
      const has = async (t: string) => (await box.locator(`[data-testid="${t}"]`).count()) > 0;
      const state = (await has('strategy-call-unavailable')) ? 'UNAVAILABLE' : (await has('strategy-call-cant-run')) ? 'CANT-RUN' : (await has('strategy-call-tf-unavailable')) ? 'TF-UNAVAILABLE' : (await has('strategy-call-lines-only')) ? 'LINES-ONLY' : (await has('strategy-call-loading')) ? 'STILL-LOADING' : (await has('strategy-call-verdict')) ? 'CALL' : 'NO-BOX';
      const verdict = await box.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null);
      const reason = oneLine(await box.locator('[data-testid="strategy-call-reason"]').first().innerText({ timeout: 2000 }).catch(() => ''));
      const s = await snap(page); const marks = (s?.overlays ?? []).filter((o) => /strategyMarker|emaSignal/.test(o.name)).length; const on = s ? `${s.coin} ${s.tf}` : 'no seam';
      rows.push(`${id}: ${state} ${verdict ?? '-'} | ${reason || text.slice(0, 120)} | marks ${marks}`);
      say(`${tf} ${id}: state ${state}, call ${verdict ?? '-'}, reason "${reason || text.slice(0, 160)}", marks ${marks} (chart on ${on})`);
      if (state !== 'CALL') problems.push(`${tf} ${id}: the call box is in state ${state}: "${text.slice(0, 200)}"`);
      else if (BAD.test(text)) problems.push(`${tf} ${id}: the call box says "${text.slice(0, 200)}"`);
      if (s && (s.coin !== 'btc' || s.tf !== tf)) problems.push(`${tf} ${id}: the chart is on ${on}, not BTC ${tf}`);
    }
    say(`${tf}: closed Binance futures reads the page made through the real route: ${klines.length ? [...new Set(klines)].join(' | ') : 'NONE'}`);
    say(`${tf}: ${rows.length} rows, ${IDS.length - IDS.filter((id) => cannotRun(id, tfMs)).length} expected to run`);
    if (!klines.length) problems.push(`${tf}: the page made no closed Binance futures klines read: this run did not go through the real route`);
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});

/* S15 (PM, 1 Jan 2027, row 376): THE MARKS COME FROM THE FIRST VENUE'S CANDLES. The runner's stand-in exchange serves DIFFERENT candles for the two venues (qa/syntheticMarket.mjs: Bybit's price path is the generator seven candles on). With the first venue (Binance futures) healthy, every mark the chart draws for S/R flip, the session sweep
 * and VWAP reclaim, on 1h and 15m, is one the detector gives on the FIRST venue's candles (time and side); a mark that exists only on the second venue's candles is nowhere. CONTROLS: across the six cells the chart draws marks at all (else "nothing drawn" would pass) and the second venue's candles really give marks the first does not (else the two venues would be the same). */
const S15_IDS = ['sr_flip', 'session_sweep', 'vwap_reclaim'];
type Cn = { time: number; open: number; high: number; low: number; close: number; volume: number };
const venueCandles = (venue: 'first' | 'second', tf: string): Cn[] => {
  if (venue === 'first') { const rows = JSON.parse(synthUpstream(`https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=${tf}&limit=1500`) ?? '[]') as Array<Array<string | number>>; return rows.map((r) => ({ time: +r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] })); }
  const body = JSON.parse(synthUpstream(`https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=${tf === '1h' ? '60' : '15'}&limit=1000`) ?? '{}') as { result?: { list?: string[][] } };
  return (body.result?.list ?? []).slice().reverse().map((r) => ({ time: +r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
};
/** the marks (live and past, side and candle) the detector gives on these candles, by the app's own pure functions called the way the hook calls them */
async function marksOn(id: string, tf: string, candles: Cn[]): Promise<{ set: Set<string>; recentFrom: number }> {
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const cx = { coin: 'btc', tf, tfMs } as never; const wantedN = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wantedN + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);   /* as the hook reads */
  const loaded = dropForming(candles.slice(-fetchN), tfMs, Date.now() - CLOSE_SKEW_MS); const closed = loaded.slice(-wantedN);
  const recentFrom = loaded[Math.max(0, loaded.length - 500)].time;   /* the newest 500 candles only: the page and this oracle may hold different numbers of older candles, and a mark at the old edge of a window is a window effect, not a venue */
  const out = new Set<string>(); const read = withWatchedDrawing(def, def.detect(closed, cx), closed, cx); const m = read.overlay?.marker; if (m) out.add(`${m.dir}:${m.ts}`);
  for (const p of await pastSignals(def, loaded, cx, { window: wantedN, historyComplete: historyEnds(loaded.length, fetchN) })) if (p.ts >= recentFrom) out.add(`${p.dir}:${p.ts}`);
  return { set: out, recentFrom };
}
test('S15. the chart draws only marks the first venue\'s candles give; the second venue\'s marks are nowhere (S/R flip, session sweep, VWAP reclaim; 1h and 15m)', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page); const problems: string[] = []; let drawnTotal = 0, onlySecondTotal = 0;
  try {
    for (const tf of ['1h', '15m']) {
      await gotoSignedIn(page, `/arena?coin=btc&tf=${tf}`); await page.waitForTimeout(7000);
      for (const id of S15_IDS) {
        if (strategyUnavailable(id, 'btc', TF_MS[tf])) { say(`S15 ${tf} ${id}: cannot run here by design`); continue; }
        const m1 = await marksOn(id, tf, venueCandles('first', tf)), m2 = await marksOn(id, tf, venueCandles('second', tf)); const first = m1.set, second = m2.set; const onlySecond = [...second].filter((k) => !first.has(k));
        const btn = page.locator(`[data-arena-part="strategy-picker"] [data-arena-strategy="${id}"]`).first(); await btn.scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => undefined); await btn.click({ timeout: 10_000 }); await page.waitForTimeout(8000);   /* the page works the past marks for up to 4 s */
        const s = await snap(page) as unknown as { strategy: string | null; overlays: Array<{ name: string; points?: Array<{ timestamp: number }>; extendData?: { dir?: string; forming?: boolean } }> } | null;
        const drawn = (s?.overlays ?? []).filter((o) => o.name === 'strategyMarker' && !o.extendData?.forming && (o.points?.[0]?.timestamp ?? 0) >= m1.recentFrom).map((o) => `${o.extendData?.dir}:${o.points?.[0]?.timestamp}`);
        const notFirst = drawn.filter((k) => !first.has(k)), fromSecond = drawn.filter((k) => onlySecond.includes(k));
        say(`S15 ${tf} ${id}: drawn ${drawn.length}; first venue gives ${first.size}, second ${second.size}, only on the second ${onlySecond.length}; drawn but not on the first ${notFirst.length}; drawn from the second only ${fromSecond.length}`);
        if (s?.strategy !== id) problems.push(`${tf} ${id}: the chart says strategy ${s?.strategy}`);
        if (onlySecond.length === 0) problems.push(`${tf} ${id}: CONTROL: no mark exists only on the second venue's candles in this cell, so it proves nothing about the venue`);
        if (drawn.length === 0) problems.push(`${tf} ${id}: CONTROL: the chart drew no mark in this cell`);
        for (const k of notFirst) problems.push(`${tf} ${id}: the chart draws ${k}, which the first venue's candles do not give`);
        for (const k of fromSecond) problems.push(`${tf} ${id}: the chart draws ${k}, a mark that exists only on the second venue's candles`);
        drawnTotal += drawn.length; onlySecondTotal += onlySecond.length;
      }
    }
    if (drawnTotal === 0) problems.push('CONTROL: the chart drew no mark in any of the six cells, so "no mark from the second venue" proves nothing');
    if (onlySecondTotal === 0) problems.push('CONTROL: the second venue\'s candles give no mark the first does not, so the two venues are not told apart');
  } finally { await ctx.close(); }
  expect(problems, problems.join('\n')).toEqual([]);
});
