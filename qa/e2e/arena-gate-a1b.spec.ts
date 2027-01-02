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
import { strategyCallFrom, callTooClose } from '../../lib/readOnChart.ts';
/* PM, 25 Dec: these seven draw the "wrong if" line (a level with role invalid) instead of an entry and a stop; every OTHER strategy that says Buy or Sell must give an entry and a stop (the call box). A Buy or Sell that breaks its own kind is red. */
const SEVEN_NO_BOX = new Set(['bb_squeeze', 'ema_stack', 'liq_sweep_mss', 'ny_open_breakout', 'rsi_divergence', 'supply_demand', 'vwap_reclaim']);
const levelsProblem = (id: string, verdict: string, overlay: { levels?: Array<{ role?: string; price?: number; labelKey?: string }> } | undefined, boxExp: boolean): string | null => (verdict === 'wait' ? null : SEVEN_NO_BOX.has(id) ? (overlay?.levels?.some((l) => l.role === 'invalid') ? null : `s${String(IDS.indexOf(id) + 1).padStart(2, '0')} says ${verdict} without a "wrong if" line (role invalid)`) : boxExp || callTooClose(overlay as never) ? null : `s${String(IDS.indexOf(id) + 1).padStart(2, '0')} says ${verdict} without an entry and a stop`)   /* row 219: a stop too close to the entry gives no trade box, by design */;
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';

/* ARENA LAUNCH GATE A1b (#1413, PM's second point on A1): THE LIVE MARK WHEN THE DETECTOR FIRES. A1 compared 147 cells but only 3 had a live Buy or Sell. Here the same recorded real candles are CUT at a candle where the detector fires: for each strategy, the newest candle (BTC, ETH, SOL x 1h, 4h, 15m, 1d, scanned newest-first) at which `def.detect` over the candles up to it says BUY, and one for SELL, if the recordings have one (the strategies with none are printed).
 * The recording served to the page ends at that candle and the test price feed starts at its close. Checked in the browser, against the detector run in node on the same cut candles: the live mark exists, at that candle, in that direction; the past marks are the detector's newest ones; a position box is drawn exactly when the overlay carries an entry and a stop (strategyCallFrom, the rule the chart uses). Not compared: the two strategies that read live funding, open interest and taker volume. Dispatch-only. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 2_400_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['1h', '4h', '15m', '1d'];
const REC: Record<string, Record<string, Row[]>> = {};
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = rebase(JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[], iv); }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'rsi_divergence', 'bb_squeeze', 'ny_open_breakout', 'session_sweep', 'vwap_reclaim'];
const NUMK = (id: string) => `s${String(IDS.indexOf(id) + 1).padStart(2, '0')}`;   /* the public log carries numbers, not strategy names (PM, 28 Dec) */
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', D: '1d', '1h': '1h', '4h': '4h', '15m': '15m', '1d': '1d' };
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));

type Found = { id: string; coin: string; sym: string; tf: string; dir: 'buy' | 'sell'; k: number };
function ctxFor(coin: string, tf: string, tfMs: number, upTo: number, btcFull: Row[] | undefined) {
  return { coin, tf, tfMs, btcCandles: btcFull ? cands(btcFull.filter((r) => r[0] <= upTo).slice(-1000)) : undefined } as never;
}
/** the newest candle (scan window: the last 400 of each recording) at which the detector's call is `want` and was formed ON that candle */
async function findFire(id: string, want: 'buy' | 'sell'): Promise<Found | null> {
  const def = findStrategy(id)!;
  for (const tf of TFS) for (const [coin, sym] of COINS) {
    const tfMs = TF_MS[tf]; if (strategyUnavailable(id, coin, tfMs)) continue;
    const all = cands(REC[sym][tf]); const need = Math.max(def.minCandles, 50);
    for (let k = all.length - 1; k >= Math.max(need, all.length - 400); k--) {
      const upTo = all.slice(Math.max(0, k + 1 - candlesWanted(def, tfMs, Date.now())), k + 1);
      const r = def.detect(upTo, ctxFor(coin, tf, tfMs, all[k].time, def.needsBtc && coin !== 'btc' ? REC.BTCUSDT[tf] : undefined));
      if (r.verdict === want && r.signalTimestamp === all[k].time) {
        /* only a SHOWN call is a cell: a repeat of the direction before it draws no mark and no box (the alternation rule of 28 Dec), so it proves nothing here */
        const wantedN = candlesWanted(def, tfMs, Date.now()); const loaded = all.slice(Math.max(0, k + 1 - Math.max(wantedN + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES)), k + 1);
        const btcAll = def.needsBtc && coin !== 'btc' ? cands(REC.BTCUSDT[tf].filter((x) => x[0] <= all[k].time).slice(-1000)) : undefined;
        const ctxAt = (i: number) => ({ coin, tf, tfMs, historyComplete: false, btcCandles: btcAll?.filter((x) => x.time <= loaded[i].time) }) as never;
        const sh = await shownResult(def, loaded, { ts: r.signalTimestamp, dir: r.signalDir as 'long' | 'short' }, { window: wantedN, ctxAt, isCancelled: () => false });
        if (sh.shown) return { id, coin, sym, tf, dir: want, k };
      }
    }
  }
  return null;
}

type Ov = { name: string; points?: Array<{ timestamp: number }>; extendData?: { dir?: string; past?: boolean; forming?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number; open?: number; high?: number; low?: number; close?: number; volume?: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;

test('A1b: every strategy at a candle where it fires a Buy and a Sell (recorded real candles)', async ({ browser }) => {
  const plan: Found[] = []; const none: string[] = [];
  for (const id of IDS) for (const want of ['buy', 'sell'] as const) { const f = await findFire(id, want); if (f) plan.push(f); else none.push(`${id} ${want}`); }
  console.log(`[A1b] cells found: ${plan.map((p) => `${p.id}/${p.dir}@${p.coin}${p.tf}`).join(' ')}`);
  console.log(`[A1b] NO such candle in the recordings (BTC/ETH/SOL x 1h/4h/15m/1d, last 400 candles each): ${none.join(', ') || 'none'}`);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let cut: { sym: string; tf: string; k: number } | null = null; let price = '0'; let priceSym = 'BTCUSDT';
  await installSyntheticSocket(page, { priceOverride: (s) => (s === priceSym ? price : undefined) });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv && REC[symbol] ? REC[symbol][iv] : undefined;
    if (!full) return r.fallback();
    const rows = cut && cut.sym === symbol && cut.tf === iv ? full.slice(0, cut.k + 1) : full; const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  /* the same routes on a page with NO live price feed */
  const quiet = await ctx.newPage(); await installPaidAiFence(quiet);
  const seenApi = new Set<string>(); quiet.on('request', (rq) => { const u = new URL(rq.url()); if (u.pathname.startsWith('/api/')) seenApi.add(`${u.pathname}${u.searchParams.get('type') ? '?type=' + u.searchParams.get('type') : ''}${u.searchParams.get('source') ? ' source=' + u.searchParams.get('source') : ''}`); });
  /* NO LIVE PRICE ANYWHERE: every socket closes, and the REST routes that carry the running candle or the live price are aborted (the first blocked run, 51791889832, closed only the socket and the page still got its running candle from /api/market/kline-batch) */
  await quiet.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await quiet.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await quiet.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv && REC[symbol] ? REC[symbol][iv] : undefined;
    if (!full) return r.fallback();
    const rows = cut && cut.sym === symbol && cut.tf === iv ? full.slice(0, cut.k + 1) : full; const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = rows.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await quiet.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const diffs: string[] = []; let compared = 0, independentSkipped = 0, budgetCases = 0; const hollowCells: string[] = [];
  try {
    for (const f of plan) {
      const def = findStrategy(f.id)!; const tfMs = TF_MS[f.tf]; const tag = `${NUMK(f.id)} ${f.dir} ${f.coin} ${f.tf}`;
      if (def.needsLive || def.needsTaker) { console.log(`[A1b] ${tag}: NOT COMPARED (live inputs)`); continue; }
      cut = { sym: f.sym, tf: f.tf, k: f.k }; price = REC[f.sym][f.tf][f.k][4]; priceSym = f.sym;
      await gotoSignedIn(page, `/arena?coin=${f.coin}&tf=${f.tf}`); await page.waitForTimeout(8000);
      if (!(await enabledStrategyIds(page)).includes(f.id)) { console.log(`[A1b] ${tag}: not offered by the picker`); continue; }
      try { await pickStrategy(page, f.id); } catch (e) { diffs.push(`${tag}: could not pick`); continue; }
      await page.waitForTimeout(6000);
      const s = (await snap(page))!; const held = new Set(s.candles.map((c) => c.timestamp));
      const all = cands(REC[f.sym][f.tf].slice(0, f.k + 1)); const closed = dropForming(all.slice(-candlesWanted(def, tfMs, Date.now())), tfMs, Date.now() - CLOSE_SKEW_MS);
      const cx = ctxFor(f.coin, f.tf, tfMs, all[f.k].time, def.needsBtc && f.coin !== 'btc' ? REC.BTCUSDT[f.tf] : undefined);
      const read = withWatchedDrawing(def, def.detect(closed, cx), closed, cx);
      const liveExp = read.overlay?.marker && held.has(read.overlay.marker.ts) ? [`${read.overlay.marker.dir}:${read.overlay.marker.ts}`] : [];
      /* THE PAST MARKS, AS THE APP DRAWS THEM SINCE 26 DEC (f45f1d0c0, 14e8eeff6): worked out over every loaded candle (the chart loads about 1000), each on the strategy's own window of candles ending at it (lib/useStrategySignal.ts, pastSignals with window), newest first, capped. The old expectation (recentSignals, 160 bars back from the newest) is another rule; a mark the page draws must also be a signal of the plain detector on its own window (checked below, by running def.detect, not by the same function). */
      const wantedN = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wantedN, PAST_MARKS_CANDLES);
      const loadedAll = dropForming(all.slice(-fetchN), tfMs, Date.now() - CLOSE_SKEW_MS);
      const pastAll = alternateMarks((await pastSignals(def, loadedAll, cx, { window: wantedN, historyComplete: historyEnds(loadedAll.length, fetchN) })).map((p) => ({ ts: p.ts, dir: p.dir })), (ts) => loadedAll.findIndex((c) => c.time === ts)).slice(0, PAST_MARKS_CAP).filter((p) => held.has(p.ts)).map((p) => `${p.dir}:${p.ts}`);
      const idxOf = new Map(loadedAll.map((c, i) => [c.time, i] as const));
      const marks = s.overlays.filter((o) => o.name === 'strategyMarker');
      /* the HOLLOW mark on the live, still forming candle (from the test price feed) is not the detector's call: counted apart */
      const forming = marks.filter((m) => !m.extendData?.past && m.extendData?.forming).length;
      /* THE HOLLOW MARK, EXPECTED FROM ITS WRITTEN RULE (lib/formingMarker.ts header; PM, 25 Dec): the detector on the closed candles PLUS the chart's running candle (the one bar after the closed set); a hollow mark stands ON that candle with the direction the detector gives, and there is none when the detector says wait. The running candle is read from the chart (the seam) and the detector is run here in node: nothing of the hook is reused. */
      const nb = s.candles.length; const lastBar = s.candles[nb - 1]; const sharedBar = s.candles[nb - 2]; let expHollow: string[] = [];
      if (nb >= 2 && sharedBar.timestamp === closed[closed.length - 1].time && lastBar.close != null) {
        const liveC = { time: lastBar.timestamp, open: lastBar.open!, high: lastBar.high!, low: lastBar.low!, close: lastBar.close!, volume: lastBar.volume ?? 0 };
        const r3 = def.detect([...closed, liveC], cx); const m3 = r3.overlay?.marker; if (m3 && m3.ts === liveC.time && r3.verdict !== 'wait') expHollow = [`${m3.dir}:${liveC.time}`];
      }
      const actHollow = marks.filter((m) => !m.extendData?.past && m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`);
      if (forming > 0) {
        /* WHAT IS THE HOLLOW MARK? (PM, 25 Dec) The page's own running candle is appended to the recorded closed candles. Feed the detector those closed candles plus that running candle, as if it had closed: if it fires there, the hollow mark is the rule on the page's data and the expectation was wrong; if it does not, it is an app defect. */
        const bar = s.candles[s.candles.length - 1]; const lastRec = all[f.k];
        if (bar && bar.close != null && bar.timestamp > lastRec.time) {
          const asClosed = [...closed, { time: bar.timestamp, open: bar.open!, high: bar.high!, low: bar.low!, close: bar.close!, volume: bar.volume ?? 0 }];
          const r2 = def.detect(asClosed, cx);
          console.log(`[A1b] ${f.id} ${f.dir} ${f.coin} ${f.tf}: running candle ${new Date(bar.timestamp).toISOString()} O ${bar.open} H ${bar.high} L ${bar.low} C ${bar.close}; last recorded candle ${new Date(lastRec.time).toISOString()} close ${lastRec.close} (${Math.round((bar.timestamp - lastRec.time) / tfMs)} candles later, price change ${(((bar.close! / lastRec.close) - 1) * 100).toFixed(2)} percent); the detector on the recorded candles plus that candle as closed says ${r2.verdict}`);
        }
      }
      const liveAct = marks.filter((m) => !m.extendData?.past && !m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`);
      const pastAct = marks.filter((m) => m.extendData?.past).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`);
      const boxAct = s.overlays.some((o) => o.name === 'positionBox'); const boxExp = !!strategyCallFrom(read.overlay as never);
      const wantDir = f.dir === 'buy' ? 'long' : 'short'; const problems: string[] = []; { const lp = levelsProblem(f.id, read.verdict, read.overlay as never, boxExp); if (lp) problems.push(lp); }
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
      if (s.strategy !== f.id) problems.push(`the chart says another strategy than the one picked`);
      if (JSON.stringify(actHollow) !== JSON.stringify(expHollow)) problems.push(`the HOLLOW mark differs from the detector on the closed candles plus the running candle`);
      hollowCells.push(`${tag}: expected ${expHollow.length ? expHollow[0] : 'none'}, drawn ${actHollow.length ? actHollow[0] : 'none'}`);
      if (read.verdict !== f.dir) problems.push(`CONTROL: the detector on the served candles says ${read.verdict}, not ${f.dir}`);
      if (liveAct.length !== 1 || !liveAct[0].startsWith(`${wantDir}:${all[f.k].time}`)) problems.push(`the live mark is not the expected ${wantDir} on the firing candle`);
      if (JSON.stringify(liveAct) !== JSON.stringify(liveExp)) problems.push(`the live mark differs from the detector's (direction or candle)`);
      const prefix = pastAct.every((x) => pastAll.includes(x)) && pastAll.slice(0, pastAct.length).join() === pastAct.slice().sort((a, b) => pastAll.indexOf(a) - pastAll.indexOf(b)).join();
      if (!prefix) problems.push(`the drawn past marks are not the newest part of the app's own pastSignals list`);
      if (boxAct !== boxExp) problems.push(`call box ${boxAct ? 'drawn' : 'absent'} but the overlay ${boxExp ? 'carries' : 'carries no'} entry and stop`);
      compared++;
      console.log(`[A1b] ${tag}: live ${liveAct.length}/${liveExp.length} (hollow forming marks ${forming}), past ${pastAct.length}/${pastAll.length}, box ${boxAct}/${boxExp}: ${problems.length ? 'DIFF ' + problems.join(' ; ') : 'OK'}`);
      if (problems.length) diffs.push(`${tag}: ${problems.join(' ; ')}`);
      /* PM's proof (25 Dec): a cell that showed a hollow forming mark is run again with the live feed BLOCKED: one live mark, no forming mark, same detector result */
      if (forming > 0) {
        await gotoSignedIn(quiet, `/arena?coin=${f.coin}&tf=${f.tf}`); await quiet.waitForTimeout(8000);
        try { await pickStrategy(quiet, f.id); } catch { diffs.push(`${tag}: could not pick on the page without a feed`); continue; }
        await quiet.waitForTimeout(3500);
        const q2 = (await snap(quiet))!; const m2 = q2.overlays.filter((o) => o.name === 'strategyMarker');
        const live2 = m2.filter((m) => !m.extendData?.past && !m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`); const forming2 = m2.filter((m) => !m.extendData?.past && m.extendData?.forming).length; console.log(`[A1b] ${tag}: forming marks on the page without a feed: ${JSON.stringify(m2.filter((m) => m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`))}; api paths asked so far: ${[...seenApi].sort().join(', ')}`);
        const ok2 = forming2 === 0 && JSON.stringify(live2) === JSON.stringify(liveExp);
        console.log(`[A1b] ${tag}: WITH THE FEED BLOCKED: live ${live2.length}, hollow forming marks ${forming2}: ${ok2 ? 'OK' : 'DIFF'}`);
        if (!ok2) diffs.push(`${tag}: with the live feed blocked: live ${JSON.stringify(live2)}, forming ${forming2}`);
      }
    }
    console.log(`[A1b] HOLLOW marks per cell: ${hollowCells.join(" | ")}`);
    console.log(`[A1b] compared ${compared} fired cells, differences ${diffs.length}`);
    expect(compared, 'CONTROL: no fired cell could be compared').toBeGreaterThan(0);
    expect(diffs, diffs.join('\n')).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
