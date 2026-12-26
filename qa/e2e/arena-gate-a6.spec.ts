/* ARENA GATE ROW A6 (issue 1413, PM 26 Dec): THE BOX STATUS WHEN A CANDLE CLOSES AND AFTER SLEEP. Recorded real candles (qa/fixtures/btc-klines-2026-12-25) are RE-TIMED so the chosen candle is the one running now (same method as arena-forming-marks);
 * there is no live feed, so what the page holds is the served series. WRITTEN RULE (changelog 22 Dec, lib/readOnChart.ts comment): the picked strategy's call is a box with take profit and stop; the FIRST candle after its signal candle whose range touches the target
 * or the stop decides: target touched = "Target hit", stop touched = "Stopped" (a candle that touches both = Stopped), and once decided the box stays; no candle touched = no text. The expected status is computed HERE from the recorded candles after the call's signal candle (the call itself
 * is the detector's own entry / stop / target, run in node); nothing of lib/readOnChart.ts is reused.
 *   S1 open: no text, not grey     S2 target: "Target hit", grey     S3 stopped: "Stopped", grey     S4 one candle touches both: "Stopped"      (page loaded with the chosen candle running)
 *   Z1 AFTER SLEEP, open -> Target hit    Z2 AFTER SLEEP, open -> Stopped    Z3 AFTER SLEEP, nothing touched: stays open   (the page is open and loaded, the tab is hidden, the clock jumps 3 periods, the served series gets the 3 new candles, the tab is shown again; no reload by the test)
 *   Z4 CONTROL: the same end state by a fresh page load gives the same status (so a red Z cell is the resume path, not the series)
 * The page's own box (its anchor candle and its price levels) is compared with the detector's call in every cell: a status on another box would not count. Prints "[A6] ..." lines. */
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['1h', '4h', '15m'];
const REC: Record<string, Record<string, Row[]>> = {};
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'channel', 'rsi_divergence', 'bb_squeeze'];
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const LABELS = JSON.parse(readFileSync('lib/labelDefaults.en.json', 'utf8')) as Record<string, string>;
const TXT = { target: LABELS.READ_DRAW_TARGET_HIT, stopped: LABELS.READ_DRAW_STOPPED };
/* the rows a series is served from: the recording, or - for the sleep cells - the recording with the closing candles CONSTRUCTED (row k+1 made to touch the target or the stop); see plan() */
const MUT: Record<string, Row[]> = {};
const rowsOf = (sym: string, tf: string): Row[] => MUT[`${sym}|${tf}`] ?? REC[sym][tf];
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const shiftRows = (rows: Row[], sh: number): Row[] => rows.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row);
const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;
const usable = (id: string, coin: string, tfMs: number) => { const d = findStrategy(id)!; return !d.needsLive && !d.needsTaker && !strategyUnavailable(id, coin, tfMs); };

type Call = { ts: number; dir: 'long' | 'short'; entry: number; stop: number; target: number };
/** the detector's own call on the closed candles, when rows[0..kLast-1] are closed and row kLast is the running candle; null on a wait or without target */
function callAt(id: string, coin: string, sym: string, tf: string, kLast: number): Call | null {
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const rows = rowsOf(sym, tf).slice(0, kLast + 1); const all = cands(rows);
  const closed = dropForming(all.slice(-candlesWanted(def, tfMs, Date.now())), tfMs, Date.now() - CLOSE_SKEW_MS);   // the running candle is dropped like the page does (the page is re-timed so its last candle runs now)
  const live = all.slice(-candlesWanted(def, tfMs, Date.now())).slice(0, -1);
  const use = closed.length === live.length ? closed : live;
  const cx = { coin, tf, tfMs, btcCandles: def.needsBtc && coin !== 'btc' ? cands(REC.BTCUSDT[tf].filter((r) => r[0] <= all[kLast].time).slice(-300)) : undefined } as never;
  let ov; try { ov = def.detect(use, cx).overlay; } catch { return null; }
  if (!ov?.marker) return null; const at = (key: string) => { const l = ov!.levels.find((x: { labelKey: string }) => x.labelKey === key); return l && Number.isFinite(l.price) ? l.price : null; };
  const entry = at('STRAT_OV_ENTRY'), stop = at('STRAT_OV_STOP'), target = at('STRAT_OV_TARGET');
  if (entry == null || stop == null || target == null || entry === stop) return null; return { ts: ov.marker.ts, dir: ov.marker.dir, entry, stop, target };
}
/** the written rule on the candles after the signal candle (rows up to and including kLast) */
function statusOf(call: Call, rows: Row[], kLast: number): 'open' | 'target' | 'stopped' {
  for (let i = 0; i <= kLast; i++) { const r = rows[i]; if (r[0] <= call.ts) continue; const hi = +r[2], lo = +r[3];
    const stopHit = call.dir === 'long' ? lo <= call.stop : hi >= call.stop; const tgtHit = call.dir === 'long' ? hi >= call.target : lo <= call.target;
    if (stopHit) return 'stopped'; if (tgtHit) return 'target'; }
  return 'open';
}
const sameCall = (a: Call, b: Call) => a.ts === b.ts && a.dir === b.dir && Math.abs(a.entry - b.entry) < 1e-9 * Math.abs(a.entry) && Math.abs(a.stop - b.stop) < 1e-9 * Math.abs(a.stop) && Math.abs(a.target - b.target) < 1e-9 * Math.abs(a.target);
const touchesBoth = (call: Call, r: Row) => { const hi = +r[2], lo = +r[3]; return (call.dir === 'long' ? lo <= call.stop && hi >= call.target : hi >= call.stop && lo <= call.target); };

type Pick = { rows2?: Row[]; id: string; coin: string; sym: string; tf: string; k: number; call: Call; status: 'open' | 'target' | 'stopped'; both?: boolean; k2?: number; status2?: 'open' | 'target' | 'stopped' };
const M = 3;   // periods the clock jumps in the sleep cells
function plan() {
  const want: Record<string, Pick | null> = { S1: null, S2: null, S3: null, S4: null, Z1: null, Z2: null, Z3: null };
  outer: for (const id of IDS) for (const tf of TFS) for (const [coin, sym] of COINS) {
    const tfMs = TF_MS[tf]; if (!usable(id, coin, tfMs)) continue; const rows = REC[sym][tf]; const def = findStrategy(id)!; const need = Math.max(def.minCandles, 50) + 1;
    const calls: Array<Call | null> = []; for (let k = Math.max(need, rows.length - 160); k < rows.length; k++) calls[k] = callAt(id, coin, sym, tf, k);
    for (let k = Math.max(need, rows.length - 160); k < rows.length; k++) { const c = calls[k]; if (!c) continue; const st = statusOf(c, rows, k);
      const mk = (extra: Partial<Pick> = {}): Pick => ({ id, coin, sym, tf, k, call: c, status: st, ...extra });
      if (st === 'open' && !want.S1) want.S1 = mk(); if (st === 'target' && !want.S2) want.S2 = mk(); if (st === 'stopped' && !want.S3) want.S3 = mk();
      if (!want.S4 && st === 'stopped') { for (let i = 0; i <= k; i++) if (rows[i][0] > c.ts && touchesBoth(c, rows[i])) { want.S4 = mk({ both: true }); break; } }
      /* THE SLEEP CELLS ARE BUILT: the recording is cut at candle k (the call is open), then the M candles of the sleep arrive. Z1 / Z2: candle k+1 is made to touch the target / the stop (its other prices kept); Z3: the recording as it is. The cell stands only when the detector gives the SAME call after the sleep and the written rule gives the wanted status on those rows. */
      if (st === 'open' && k + M < rows.length) for (const kind of ['Z1', 'Z2', 'Z3'] as const) { if (want[kind]) continue;
        const rows2 = rows.map((x) => [...x] as Row); const r1 = rows2[k + 1]; const hi = +r1[2], lo = +r1[3];
        if (kind !== 'Z3') { const lvl = kind === 'Z1' ? c.target : c.stop; const up = lvl > c.entry; if (up) r1[2] = String(Math.max(hi, lvl)); else r1[3] = String(Math.min(lo, lvl)); }
        MUT[`${sym}|${tf}`] = rows2; let c2: Call | null = null; try { c2 = callAt(id, coin, sym, tf, k + M); } finally { delete MUT[`${sym}|${tf}`]; }
        const exp = kind === 'Z1' ? 'target' : kind === 'Z2' ? 'stopped' : 'open';
        if (c2 && sameCall(c, c2) && statusOf(c2, rows2, k + M) === exp) want[kind] = mk({ k2: k + M, status2: exp, rows2 }); }
      if (Object.values(want).every(Boolean)) break outer; } }
  return want;
}

type Ov = { name: string; points?: Array<{ timestamp: number; value: number }>; extendData?: { status?: string; grey?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;

test('A6: the box status on a closing candle and after sleep', async ({ browser }) => {
  const want = plan(); console.log(`[A6] plan: ${JSON.stringify(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v && { id: v.id, coin: v.coin, tf: v.tf, k: v.k, status: v.status, k2: v.k2, status2: v.status2 }])))}`);
  const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A6] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
  for (const k of Object.keys(want)) if (!want[k]) say(`${k} CONTROL`, false, 'no cell of this kind exists in the recordings (see the plan line)');
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __skew: number; __vis: string }; w.__skew = 0; w.__vis = 'visible'; const realNow = Date.now.bind(Date); Date.now = () => realNow() + w.__skew;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => w.__vis }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__vis !== 'visible' });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let cur: { sym: string; tf: string; last: number; sh: number } | null = null;
  /* a socket that OPENS and says nothing: the page's reconnect after the sleep can then run its gap backfill from the served klines (a closed socket would never open); it sends no 24 h figures, so the running candle is the served one */
  await page.routeWebSocket(/.*/, () => { /* open, silent */ });
  const served = (symbol: string, iv: string): Row[] | undefined => { const full = symbol === cur?.sym && iv === cur?.tf ? rowsOf(symbol, iv) : REC[symbol]?.[iv]; if (!full) return undefined; if (!cur || cur.tf !== iv) return full; const lastTime = REC[cur.sym][iv][cur.last][0]; return shiftRows(full.filter((r) => r[0] <= lastTime), cur.sh); };
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv ? served(symbol, iv) : undefined;
    if (!full) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));

  const read = async (p: Pick, call: Call) => { const s = (await snap(page))!; const box = s.overlays.filter((o) => o.name === 'positionBox' && o.extendData && 'status' in o.extendData);
    const b = box[0]; const pts = b?.points ?? []; const unit = 1; void unit;
    return { n: box.length, status: b?.extendData?.status ?? null, grey: b?.extendData?.grey ?? null, anchor: pts[0]?.timestamp ?? null, e: pts[0]?.value ?? null, tg: pts[1]?.value ?? null, st: pts[2]?.value ?? null, lastBar: s.candles.at(-1)?.timestamp ?? null, call, p }; };
  const wantTxt = (s: 'open' | 'target' | 'stopped') => (s === 'open' ? '' : TXT[s]);
  async function load(p: Pick, k: number) {
    const tfMs = TF_MS[p.tf]; const sh = periodStart(tfMs) - REC[p.sym][p.tf][k][0]; cur = { sym: p.sym, tf: p.tf, last: k, sh };   // (for Z1 / Z2 the series is the constructed one after the sleep, the recording before it)
    await page.evaluate(() => { (window as unknown as { __skew?: number }).__skew = 0; }).catch(() => {}); await gotoSignedIn(page, `/arena?coin=${p.coin}&tf=${p.tf}`); await page.waitForTimeout(8000);
    expect(await enabledStrategyIds(page), `${p.id} is not offered on ${p.coin} ${p.tf}`).toContain(p.id); await pickStrategy(page, p.id); await page.waitForTimeout(6000);
  }
  const check = async (cell: string, p: Pick, expected: 'open' | 'target' | 'stopped', k: number) => {
    const v = await read(p, p.call); const rows = REC[p.sym][p.tf];
    say(`${cell} CONTROL box`, v.n === 1 && v.anchor != null, `one box on the chart: ${v.n}`);
    /* the page's box is the detector's call: anchored on its signal candle, entry and stop at the detector's prices (the page draws them in the chart's own unit, so compare the ratios target-entry : entry-stop) */
    const ratioPage = v.e != null && v.st != null && v.tg != null ? (v.tg - v.e) / (v.e - v.st) : NaN; const ratioCall = (p.call.target - p.call.entry) / (p.call.entry - p.call.stop);
    const shifted = v.anchor != null && v.anchor - p.call.ts === cur!.sh;
    say(`${cell} CONTROL same call`, shifted && Math.abs(ratioPage - ratioCall) < 1e-6 * Math.abs(ratioCall), `box anchored on the signal candle (anchor ${v.anchor}, call ${p.call.ts} + shift ${cur!.sh}); target:stop ratio page ${ratioPage} vs detector ${ratioCall}`);
    void rows; void k;
    say(`${cell} status`, (v.status ?? '') === wantTxt(expected), `${p.id} ${p.coin} ${p.tf}: page says ${JSON.stringify(v.status)}, the written rule on the recorded candles says ${JSON.stringify(wantTxt(expected))}`);
    say(`${cell} grey`, (v.grey === true) === (expected !== 'open'), `greyed ${v.grey} when status ${expected}`);
  };
  try {
    for (const c of ['S1', 'S2', 'S3', 'S4']) { const p = want[c]; if (!p) continue; await load(p, p.k); await check(c, p, p.status, p.k); }
    for (const c of ['Z1', 'Z2', 'Z3']) { const p = want[c]; if (!p) continue;
      await load(p, p.k); await check(`${c} before sleep`, p, 'open', p.k);
      const tfMs = TF_MS[p.tf]; const sh2 = periodStart(tfMs) + M * tfMs - REC[p.sym][p.tf][p.k2!][0];
      await page.evaluate(() => { const w = window as unknown as { __vis: string }; w.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500);
      MUT[`${p.sym}|${p.tf}`] = p.rows2!; cur = { sym: p.sym, tf: p.tf, last: p.k2!, sh: sh2 };   // the served series now holds the candles of the sleep (candle k+1 built to touch the level for Z1 / Z2)
      await page.evaluate((ms) => { const w = window as unknown as { __skew: number; __vis: string }; w.__skew += ms; w.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); }, M * tfMs); await page.waitForTimeout(15_000);
      await check(`${c} after sleep`, { ...p, call: p.call }, p.status2!, p.k2!);
      if (c !== 'Z3') { await load(p, p.k2!); const v = await read(p, p.call); say('Z4 CONTROL fresh load', (v.status ?? '') === wantTxt(p.status2!), `${c}: a fresh page load on the same series says ${JSON.stringify(v.status)}, expected ${JSON.stringify(wantTxt(p.status2!))}`); }
      delete MUT[`${p.sym}|${p.tf}`];   // the next cell starts from the recording
    }
  } finally { for (const k of Object.keys(MUT)) delete MUT[k]; await ctx.close().catch(() => {}); }
  expect(bad, 'the box status differs from the written rule').toEqual([]);
});
