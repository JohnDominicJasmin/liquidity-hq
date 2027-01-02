import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { rebase } from './_rec';
import { independentPast, comparePast } from './_pastExpect';
import { installSyntheticSocket } from './_fixtures';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted, historyEnds } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { pastSignals, withWatchedDrawing, PAST_MARKS_CANDLES, PAST_MARKS_CAP } from '../../lib/strategies/chartDrawings.ts';
import { shownResult, ALTERNATE_LOOKBACK, alternateMarks } from '../../lib/strategyAlternate.ts';
/* PM, 25 Dec: these seven draw the "wrong if" line (a level with role invalid) instead of an entry and a stop; every OTHER strategy that says Buy or Sell must give an entry and a stop (the call box). A Buy or Sell that breaks its own kind is red. */
const SEVEN_NO_BOX = new Set(['bb_squeeze', 'ema_stack', 'liq_sweep_mss', 'ny_open_breakout', 'rsi_divergence', 'supply_demand', 'vwap_reclaim']);
const levelsProblem = (id: string, verdict: string, overlay: { levels?: Array<{ role?: string; price?: number; labelKey?: string }> } | undefined, boxExp: boolean): string | null => (verdict === 'wait' ? null : SEVEN_NO_BOX.has(id) ? (overlay?.levels?.some((l) => l.role === 'invalid') ? null : `s${String(IDS.indexOf(id) + 1).padStart(2, '0')} says ${verdict} without a "wrong if" line (role invalid)`) : boxExp || callTooClose(overlay as never) ? null : `s${String(IDS.indexOf(id) + 1).padStart(2, '0')} says ${verdict} without an entry and a stop`)   /* row 219: a stop too close to the entry gives no trade box, by design */;
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';
import { strategyCallFrom, callTooClose } from '../../lib/readOnChart.ts';

/* ARENA LAUNCH GATE A1 (#1413): SIGNALS ARE RIGHT. For every strategy of the picker, BTC / ETH / SOL, 15m / 1h / 4h / 1d: the marks the chart draws (the live one and the past ones) and the call box equal the DETECTOR'S OWN result on the same candles.
 * HOW: REAL recorded candles (Binance futures, closed candles only, qa/fixtures/btc-klines-2026-12-25, the same rows for any build) answer every candle request the Arena makes; the strategy is picked like a person picks it; the QA chart seam gives the marks the chart holds and the loaded candles.
 * The EXPECTED marks are computed here in node, from the same candles, with the app's OWN pure functions called the way lib/useStrategySignal.ts calls them: `def.detect` through `withWatchedDrawing` for the live call, `recentSignals` for the past ones, both limited to the candles the chart holds.
 *   - live: the chart draws one live mark iff the detector's verdict is buy or sell, at the detector's candle and direction
 *   - past: the chart's past marks are the detector's recentSignals, newest first (the browser stops at its time budget, so the chart's list must be a prefix of the node list)
 *   - call box: a position box exists iff the verdict is buy or sell
 *   Not compared: the two strategies that read live funding, open interest and taker volume (funding_oi_squeeze, cvd_absorption): their inputs are live, not candles; the printed line says so.
 * Dispatch-only; prints one line per cell and fails on any difference. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_500_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const REC: Record<string, Record<string, Row[]>> = {};
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['15m', '1h', '4h', '1d'];
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = rebase(JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[], iv); }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim', 'funding_oi_squeeze', 'cvd_absorption'];
const NUMK = (id: string) => `s${String(IDS.indexOf(id) + 1).padStart(2, '0')}`;   /* the public log carries numbers, not strategy names (PM, 28 Dec) */
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', D: '1d', '1h': '1h', '4h': '4h', '15m': '15m', '1d': '1d' };
const candles = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));

type Ov = { name: string; points?: Array<{ timestamp: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;

for (const [coin, sym] of COINS) test(`A1 ${coin}: every strategy against the detector, 15m / 1h / 4h / 1d`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let lastClose = '0';
  await installSyntheticSocket(page, { priceOverride: (s) => (s === sym ? lastClose : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const rows = iv && REC[symbol] ? REC[symbol][iv] : undefined;
    if (!rows) return r.fallback();
    const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const diffs: string[] = []; let shownCells = 0; const shownBy: Record<string, number> = {}; let compared = 0, skipped = 0, independentSkipped = 0, budgetCases = 0;
  try {
    for (const tf of TFS) {
      lastClose = REC[sym][tf][REC[sym][tf].length - 1][4]; const tfMs = TF_MS[tf];
      await gotoSignedIn(page, `/arena?coin=${coin}&tf=${tf}`); await page.waitForTimeout(9000);
      const offered = new Set(await enabledStrategyIds(page));
      for (const id of IDS) {
        const def = findStrategy(id)!; const tag = `${coin} ${tf} ${NUMK(id)}`;
        if (!offered.has(id) || strategyUnavailable(id, coin, tfMs)) { skipped++; console.log(`[A1] ${tag}: not offered on this coin and timeframe`); continue; }
        if (def.needsLive || def.needsTaker) { skipped++; console.log(`[A1] ${tag}: NOT COMPARED (reads live funding, open interest or taker volume)`); continue; }
        try { await pickStrategy(page, id); } catch (e) { diffs.push(`${tag}: could not pick (${String(e).split('\n')[0].slice(0, 80)})`); continue; }
        await page.waitForTimeout(6000);   /* the page works the past marks in slices for up to 4 s */
        const s = (await snap(page))!; const held = new Set(s.candles.map((c) => c.timestamp));
        const closed = dropForming(candles(REC[sym][tf].slice(-candlesWanted(def, tfMs, Date.now()))), tfMs, Date.now() - CLOSE_SKEW_MS);
        const btcClosed = def.needsBtc && coin !== 'btc' ? dropForming(candles(REC.BTCUSDT[tf].slice(-1000)), tfMs, Date.now() - CLOSE_SKEW_MS) : undefined;
        const cx = { coin, tf, tfMs, btcCandles: btcClosed } as never;
        const read = withWatchedDrawing(def, def.detect(closed, cx), closed, cx);
        let liveExp: string[] = [];   /* set below: a repeat of the direction of the signal before it is not drawn (the owner's alternation rule of 28 Dec) */
        /* THE PAST MARKS, AS THE APP DRAWS THEM SINCE 26 DEC (f45f1d0c0, 14e8eeff6): worked out over every loaded candle (the chart loads about 1000), each on the strategy's own window of candles ending at it (lib/useStrategySignal.ts, pastSignals with window), newest first, capped. The old expectation (recentSignals, 160 bars back from the newest) is another rule; a mark the page draws must also be a signal of the plain detector on its own window (checked below, by running def.detect, not by the same function). */
        const wantedN = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wantedN, PAST_MARKS_CANDLES);
        const loadedAll = dropForming(candles(REC[sym][tf].slice(-fetchN)), tfMs, Date.now() - CLOSE_SKEW_MS);
        { const mk = read.overlay?.marker; if (mk && held.has(mk.ts)) {
            /* the page keeps a live call only when the app's own walk (lib/strategyAlternate.ts shownResult) says it is shown: the strategy's own window, the walk back over the candles the page loads */
            const walkFrom = dropForming(candles(REC[sym][tf].slice(-Math.max(wantedN + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES))), tfMs, Date.now() - CLOSE_SKEW_MS);
            const ctxAt = (i: number) => ({ coin, tf, tfMs, historyComplete: false, btcCandles: btcClosed?.filter((x) => x.time <= walkFrom[i].time) }) as never;
            const sh = await shownResult(def, walkFrom, { ts: mk.ts, dir: mk.dir }, { window: wantedN, ctxAt, isCancelled: () => false });
            if (sh.shown) liveExp = [`${mk.dir}:${mk.ts}`]; else console.log(`[A1] ${tag}: the detector's call (${mk.dir}) repeats the direction of the signal before it: not drawn, by the alternation rule`); } }
        const pastAll = alternateMarks((await pastSignals(def, loadedAll, cx, { window: wantedN, historyComplete: historyEnds(loadedAll.length, fetchN) })).map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => loadedAll.findIndex((c) => c.time === ts)).slice(0, PAST_MARKS_CAP).filter((p) => held.has(p.ts)).map((p) => `${p.dir}:${p.ts}`);
        const idxOf = new Map(loadedAll.map((c, i) => [c.time, i] as const));
        const marks = s.overlays.filter((o) => o.name === 'strategyMarker');
        /* the HOLLOW mark on the page's own running candle (what that candle would fire if it closed now) is not the detector's call on the closed candles: counted apart (A1b proved it disappears with the running candle blocked) */
        const formingN = marks.filter((m) => !m.extendData?.past && m.extendData?.forming).length;
        const liveAct = marks.filter((m) => !m.extendData?.past && !m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`);
        const pastAct = marks.filter((m) => m.extendData?.past).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`);
        const boxAct = s.overlays.some((o) => o.name === 'positionBox'); const boxExp = !!strategyCallFrom(read.overlay as never) && liveExp.length > 0;   /* a repeat of the direction before it: no live mark and no box */ if (liveExp.length > 0) { shownCells++; shownBy[id] = (shownBy[id] ?? 0) + 1; }   // the chart draws the call box only when the overlay carries an entry and a stop (lib/readOnChart.ts)
        const problems: string[] = []; if (liveExp.length > 0) { const lp = levelsProblem(id, read.verdict, read.overlay as never, boxExp); if (lp) problems.push(lp); }
        /* INDEPENDENT SET (PM, 28 Dec): the plain detector on every cut-off, rules R1-R7 written out in _pastExpect.ts, compared with what the page drew in the range it worked (from its oldest drawn mark to the newest candle). A mark that pastSignals itself leaves out is missing here only if the plain detector also does not find it. */
        {
          /* THE PAGE MAY NOT DROP ITS OLDEST MARKS (PM, 28 Dec): the range check starts at the page's oldest drawn mark, so a page that stops short would pass it. The plain detector's full set says whether it finds marks OLDER than the page's oldest. If it does: the page may still be working (it works the past marks in slices for up to 4 s), so it is looked at again 8 s later; the SAME oldest mark then is a stop that the 4 s budget does not explain (red), a moved oldest mark is the budget (the page was still working; the later picture is the one compared). Rule R5 (60) ends the check: a page at the cap has nothing older to draw. */
          let drawn = pastAct; const fullExp = independentPast(def, loadedAll, cx, wantedN, -Infinity);
          const oldestOf = (l: string[]) => (l.length ? Math.min(...l.map((x) => Number(x.split(':')[1]))) : Infinity);
          if (drawn.length < PAST_MARKS_CAP && fullExp.some((m) => m.ts < oldestOf(drawn))) {
            await page.waitForTimeout(8000);
            const again = ((await snap(page))!.overlays).filter((o) => o.name === 'strategyMarker' && o.extendData?.past).map((o) => `${o.extendData?.dir}:${o.points?.[0]?.timestamp}`);
            if (oldestOf(again) === oldestOf(drawn)) problems.push('the page stopped short of older past marks the plain detector finds: its oldest mark is the same 8 s later, so the 4 s budget does not explain it');
            else { budgetCases++; drawn = again; }
          }
          if (drawn.length > 0) { const indep = comparePast(drawn, independentPast(def, loadedAll, cx, wantedN, oldestOf(drawn))); if (indep) problems.push(indep); } else independentSkipped++;
        }
        if (s.strategy !== id) problems.push(`the chart says another strategy than the one picked`);
        if (JSON.stringify(liveAct) !== JSON.stringify(liveExp)) problems.push(`the live mark differs from the detector's (direction or candle)`);
        const prefix = pastAct.every((x) => pastAll.includes(x)) && pastAll.slice(0, pastAct.length).join() === pastAct.slice().sort((a, b) => pastAll.indexOf(a) - pastAll.indexOf(b)).join();
        if (!prefix) problems.push(`the drawn past marks are not the newest part of the app's own pastSignals list`);
        if (boxAct !== boxExp) problems.push(`call box ${boxAct ? 'drawn' : 'absent'} but the overlay ${boxExp ? 'carries' : 'carries no'} entry and stop`);
        compared++;
        console.log(`[A1] ${tag}: verdict ${read.verdict}; live ${liveAct.length}/${liveExp.length} (hollow forming marks ${formingN}), past ${pastAct.length}/${pastAll.length}, box ${boxAct}/${boxExp}: ${problems.length ? 'DIFF ' + problems.join(' ; ') : 'OK'}`);
        if (problems.length) diffs.push(`${tag}: ${problems.join(' ; ')}`);
      }
    }
    console.log(`[A1] ${coin}: cells that are SHOWN calls (the box and the live mark are expected) ${shownCells}; per strategy ${JSON.stringify(shownBy)}; strategies with no shown call here: ${IDS.filter((i) => !shownBy[i]).map(NUMK).join(' ') || 'none'}`);
    console.log(`[A1] ${coin}: compared ${compared}, not offered or not comparable ${skipped}, differences ${diffs.length}; independent past-marks set: cells where the 4 s budget explained an older stop ${budgetCases}, cells with no past mark drawn ${independentSkipped}`);
    expect(diffs, diffs.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
