/* ARENA GATE ROW A6 (issue 1413, PM 26 Dec): THE BOX STATUS WHEN A CANDLE CLOSES AND AFTER SLEEP. Recorded real candles (qa/fixtures/btc-klines-2026-12-25) are RE-TIMED so the chosen candle is the one running now (same method as arena-forming-marks);
 * there is no live feed, so what the page holds is the served series. WRITTEN RULE (changelog 22 Dec, lib/readOnChart.ts comment): the picked strategy's call is a box with take profit and stop; the FIRST candle after its signal candle whose range touches the target
 * or the stop decides: target touched = "Target hit", stop touched = "Stopped" (a candle that touches both = Stopped), and once decided the box stays; no candle touched = no text. The expected status is computed HERE from the recorded candles after the call's signal candle (the call itself
 * is the detector's own entry / stop / target, run in node); nothing of lib/readOnChart.ts is reused.
 *   S1 open: no text, not grey     S2 target: "Target hit", grey     S3 stopped: "Stopped", grey     S4 one candle touches both: "Stopped"      (page loaded with the chosen candle running)
 *   L1 THE RUNNING CANDLE REACHES THE TARGET WHILE THE PAGE IS OPEN (a live candle update sent over the page's stream): "Target hit", grey, within 12 s     L2 it reaches the stop: "Stopped"     L3 it moves inside the range: no text     L4 after a hit the price comes back: the box stays "Target hit"     L5 one update touches both: "Stopped"
 *   Z1 AFTER SLEEP with a hit shown: tab hidden, clock +3 periods, the 3 new candles served, tab shown: the page holds exactly what the detector gives on those candles (the strategy says wait on a later candle, so no box and no stale "Target hit")     Z2 the same from an open box
 *   Z3 the same sleep with the TAB LEFT VISIBLE (the clock jumps, no visibilitychange event)     Z4 the DEFAULT BUY/SELL MARKS (no strategy picked) after the same sleep: the marks on the slept page = the marks of a fresh load of the same candles
 *   Z5 A SHORT TAB SWITCH (hidden 5 s, no candle closed, no clock jump): no candle request leaves the page
 *   The detector keeps a call only while its verdict stands (it gives none a candle later for the strategies in the recordings), so a call lives inside the candle after its signal: the live cells L1-L5 are that candle, the sleep cells Z are what is left of it.
 * The page's own box (its anchor candle and its price levels) is compared with the detector's call in every cell: a status on another box would not count. Prints "[A6] ..." lines. */
import { stopTooClose } from '../../lib/strategies/shared';
let tooClose = 0;
import { test, expect, type Page } from '@playwright/test';
import { readFileSync, mkdirSync } from 'node:fs';
import { clearSavedStrategyOfA } from './_accountState';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { strategyUnavailable } from '../../lib/strategies/availability.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';
import { withWatchedDrawing, PAST_MARKS_CANDLES } from '../../lib/strategies/chartDrawings.ts';
import { shownResult, ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';

mkdirSync('qa/.shots', { recursive: true });
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['1h', '4h', '15m'];
const REC: Record<string, Record<string, Row[]>> = {};
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IDS = ['ema_stack', 'ema_cross', 'range_bounce', 'liq_sweep_mss', 'supply_demand', 'sr_flip', 'fvg', 'bos_fvg', 'rsi_divergence', 'bb_squeeze'];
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

type Call = { ts: number; dir: 'long' | 'short'; entry: number; stop: number; target: number; tooClose?: boolean };
/** the detector's own call on the closed candles, when rows[0..kLast-1] are closed and row kLast is the running candle; null on a wait or without target */
function callAt(id: string, coin: string, sym: string, tf: string, kLast: number): Call | null {
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const rows = rowsOf(sym, tf).slice(0, kLast + 1); const all = cands(rows);
  const closed = dropForming(all.slice(-candlesWanted(def, tfMs, Date.now())), tfMs, Date.now() - CLOSE_SKEW_MS);   // the running candle is dropped like the page does (the page is re-timed so its last candle runs now)
  const live = all.slice(-candlesWanted(def, tfMs, Date.now())).slice(0, -1);
  const use = closed.length === live.length ? closed : live;
  const cx = { coin, tf, tfMs, btcCandles: def.needsBtc && coin !== 'btc' ? cands(REC.BTCUSDT[tf].filter((r) => r[0] <= all[kLast].time).slice(-300)) : undefined } as never;
  /* the overlay the page draws is the detector's, passed through the watched-drawing rule (same as arena-forming-marks) */
  let ov; try { ov = withWatchedDrawing(def, def.detect(use, cx), use, cx).overlay; } catch { return null; }
  if (!ov?.marker) return null; const at = (key: string) => { const l = ov!.levels.find((x: { labelKey: string }) => x.labelKey === key); return l && Number.isFinite(l.price) ? l.price : null; };
  const entry = at('STRAT_OV_ENTRY'), stop = at('STRAT_OV_STOP'), target = at('STRAT_OV_TARGET');
  if (entry == null || stop == null || target == null || entry === stop) return null; if (stopTooClose(entry, stop)) { tooClose++; return { ts: ov.marker.ts, dir: ov.marker.dir, entry, stop, target, tooClose: true }; }   /* #3650: a call whose stop is within 0.30 % of its entry has no box on the page, so it cannot be a cell of this gate */ return { ts: ov.marker.ts, dir: ov.marker.dir, entry, stop, target };
}
/** 1 Jan 2027 (PM: the owner's rule of 28 Dec, BUY AND SELL ALTERNATE): a call in the direction of the raw signal before it is not shown (no box, the sentence "Same direction as the last signal, so it is not shown again."). Worked out with the app's own walk, lib/strategyAlternate.ts shownResult, on the candles the page loads (the strategy's own window, the walk back), the running candle left out like the page does. */
async function shownAt(id: string, coin: string, sym: string, tf: string, kLast: number, c: { ts: number; dir: 'long' | 'short' }): Promise<boolean> {
  const def = findStrategy(id)!; const tfMs = TF_MS[tf]; const wanted = candlesWanted(def, tfMs, Date.now()); const fetchN = Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES);
  const loaded = cands(rowsOf(sym, tf).slice(0, kLast + 1)).slice(-fetchN).slice(0, -1);
  const btcAll = def.needsBtc && coin !== 'btc' ? cands(REC.BTCUSDT[tf].filter((r) => r[0] <= loaded[loaded.length - 1].time).slice(-1000)) : undefined;
  const ctxAt = (i: number) => ({ coin, tf, tfMs, historyComplete: false, btcCandles: btcAll?.filter((x) => x.time <= loaded[i].time) }) as never;
  const r = await shownResult(def, loaded, { ts: c.ts, dir: c.dir }, { window: wanted, ctxAt, isCancelled: () => false }); return r.shown;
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

type Pick = { id: string; coin: string; sym: string; tf: string; k: number; call: Call; status: 'open' | 'target' | 'stopped'; both?: boolean; built?: boolean };
let repeatOne: { id: string; coin: string; sym: string; tf: string; k: number; call: Call } | null = null;   // a call that is a repeat of the same direction: no box, the sentence (the control of the alternation rule)
const closeOnes: Array<{ id: string; coin: string; sym: string; tf: string; k: number; call: Call; status: 'open' }> = [];
async function plan() {
  const want: Record<string, Pick | null> = { S1: null, S2: null, S3: null, S4: null };
  outer: for (const id of IDS) for (const tf of TFS) for (const [coin, sym] of COINS) {
    const tfMs = TF_MS[tf]; if (!usable(id, coin, tfMs)) continue; const rows = REC[sym][tf]; const def = findStrategy(id)!; const need = Math.max(def.minCandles, 50) + 1;
    for (let k = Math.max(need, rows.length - 160); k < rows.length; k++) { const c = callAt(id, coin, sym, tf, k); if (!c) continue; if (c.tooClose) { if (closeOnes.length < 2 && !closeOnes.some((x) => x.id === id && x.coin === coin && x.tf === tf) && (await shownAt(id, coin, sym, tf, k, c))) closeOnes.push({ id, coin, sym, tf, k, call: c, status: 'open' }); continue; } const st = statusOf(c, rows, k);
      if (!((st === 'open' && !want.S1) || (st === 'target' && !want.S2) || (st === 'stopped' && (!want.S3 || !want.S4)) || !repeatOne)) continue;
      if (!(await shownAt(id, coin, sym, tf, k, c))) { if (!repeatOne) repeatOne = { id, coin, sym, tf, k, call: c }; continue; }   // a repeat of the same direction draws no box: not a cell of this gate
      if (!((st === 'open' && !want.S1) || (st === 'target' && !want.S2) || (st === 'stopped' && (!want.S3 || !want.S4)))) continue;
      const mk = (extra: Partial<Pick> = {}): Pick => ({ id, coin, sym, tf, k, call: c, status: st, ...extra });
      if (st === 'open' && !want.S1) want.S1 = mk(); if (st === 'target' && !want.S2) want.S2 = mk(); if (st === 'stopped' && !want.S3) want.S3 = mk();
      if (!want.S4 && st === 'stopped') { for (let i = 0; i <= k; i++) if (rows[i][0] > c.ts && touchesBoth(c, rows[i])) { want.S4 = mk({ both: true }); break; } }
      if (Object.values(want).every(Boolean)) break outer; } }
  /* S4 MUST NOT DEPEND ON LUCK (PM, 27 Dec): with the close-stop and the chased calls left out, no recorded call has a candle that touches both its target and its stop. Then the cell is BUILT: the S1 call (a call whose later candles touch neither) with its RUNNING candle widened to touch both. The call is worked out on closed candles only, so widening the running candle cannot change it. The written rule: a candle that touches both = Stopped. */
  if (!want.S4 && want.S1) { want.S4 = { ...want.S1, status: 'stopped', both: true, built: true }; console.log('[A6] S4: no recorded call has a candle that touches both its target and its stop: the cell is BUILT from the S1 call, its running candle widened to touch both'); }
  return want;
}

type Ov = { name: string; points?: Array<{ timestamp: number; value: number }>; extendData?: { status?: string; grey?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
const IVB: Record<string, string> = { '1h': '60', '4h': '240', '15m': '15' };

test('A6: the box status on a live candle, a closing candle and after sleep', async ({ browser }) => {
  const want = await plan(); console.log(`[A6] calls left out because their stop is within 0.30 % of the entry (no box since #3650): ${tooClose}`); console.log(`[A6] plan: ${JSON.stringify(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, v && { id: v.id, coin: v.coin, tf: v.tf, k: v.k, status: v.status }])))}`);
  const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A6] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
  for (const k of Object.keys(want)) if (!want[k]) say(`${k} CONTROL`, false, 'no cell of this kind exists in the recordings (see the plan line)');
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __skew: number; __vis: string }; w.__skew = 0; w.__vis = 'visible'; const realNow = Date.now.bind(Date); Date.now = () => realNow() + w.__skew;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => w.__vis }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__vis !== 'visible' });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let cur: { sym: string; tf: string; last: number; sh: number } | null = null; let curP: Pick | null = null;
  /* THE PAGE'S STREAM IS THIS TEST: a socket that opens and says nothing until the test sends a candle update in the exchange's own shape (Bybit v5 kline frame). The running candle is the served one until then. */
  const socks: Array<{ send: (m: string) => void; closed: boolean }> = [];
  await page.routeWebSocket(/.*/, (ws) => { const s = { send: (m: string) => { try { ws.send(m); } catch { /* gone */ } }, closed: false }; socks.push(s); ws.onClose(() => { s.closed = true; });
    /* 1 Jan 2027 (PM): the chart gives up a stream with no frame after 10 s (BINANCE_LIVE_FIRST_FRAME_MS) and goes to the other venue and then to our server's feed; every new socket is answered AT ONCE with the running candle as served */
    if (cur && curP) { const rr = rowsOf(curP.sym, curP.tf)[cur.last]; s.send(frame(curP, +rr[1], +rr[2], +rr[3], +rr[4])); } });
  const frame = (p: Pick, o: number, h: number, l: number, c: number) => { const rows = REC[p.sym][p.tf]; const start = rows[cur!.last][0] + cur!.sh; const sym = p.sym; /* the Binance futures stream's own frame (wss fstream.binance.com/market/ws/<sym>@kline_<interval>): { e: 'kline', k: { t, T, s, i, o, c, h, l, v, x } }; the Bybit frame of before is no longer what the chart listens to for these coins */ return JSON.stringify({ e: 'kline', E: Date.now(), s: sym, k: { t: start, T: start + TF_MS[p.tf] - 1, s: sym, i: p.tf, o: String(o), c: String(c), h: String(h), l: String(l), v: rows[cur!.last][5], n: 1, x: false } }); };
  const push = (m: string) => { for (const s of socks) if (!s.closed) s.send(m); };
  const served = (symbol: string, iv: string): Row[] | undefined => { const full = symbol === cur?.sym && iv === cur?.tf ? rowsOf(symbol, iv) : REC[symbol]?.[iv]; if (!full) return undefined; if (!cur || cur.tf !== iv) return full; const lastTime = REC[cur.sym][iv][cur.last][0]; return shiftRows(full.filter((r) => r[0] <= lastTime), cur.sh); };
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (/^(1|1m)$/.test(q.get('interval') ?? '')) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });   /* the server's own feed asks for 1m candles: none are served, so it can never show the synthetic market's price */
    const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; const full = iv ? served(symbol, iv) : undefined;
    if (!full) return r.fallback(); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));

  /* pictures go into the run's report (attachments), not into a path */
  const shot = async (name: string) => { const b = await page.locator('[data-arena-part="chart"]').first().screenshot().catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' }); };
  const read = async () => { const s = (await snap(page))!; const box = s.overlays.filter((o) => o.name === 'positionBox' && o.extendData && 'status' in o.extendData); const b = box[0]; const pts = b?.points ?? [];
    return { n: box.length, status: b?.extendData?.status ?? null, grey: b?.extendData?.grey ?? null, anchor: pts[0]?.timestamp ?? null, e: pts[0]?.value ?? null, tg: pts[1]?.value ?? null, st: pts[2]?.value ?? null, lastBar: s.candles.at(-1) }; };
  const wantTxt = (s: 'open' | 'target' | 'stopped') => (s === 'open' ? '' : TXT[s]);
  async function load(p: Pick, k: number) {
    const tfMs = TF_MS[p.tf]; const sh = periodStart(tfMs) - REC[p.sym][p.tf][k][0]; cur = { sym: p.sym, tf: p.tf, last: k, sh }; curP = p; socks.length = 0;
    await page.evaluate(() => { const w = window as unknown as { __skew?: number; __vis?: string }; w.__skew = 0; w.__vis = 'visible'; try { sessionStorage.clear(); } catch { /* blank page */ } }).catch(() => {}); await gotoSignedIn(page, `/arena?coin=${p.coin}&tf=${p.tf}`); await page.waitForTimeout(8000);
    expect(await enabledStrategyIds(page), `${p.id} is not offered on ${p.coin} ${p.tf}`).toContain(p.id); await pickStrategy(page, p.id); await page.waitForTimeout(6000);
    const r = rowsOf(p.sym, p.tf)[k]; push(frame(p, +r[1], +r[2], +r[3], +r[4])); await page.waitForTimeout(1500);   // the stream starts: the running candle as served (also makes the page remember where its stream is, for the backfill after a sleep)
  }
  const sameBox = (cell: string, p: Pick, v: Awaited<ReturnType<typeof read>>) => {
    say(`${cell} CONTROL box`, v.n === 1 && v.anchor != null, `one box on the chart: ${v.n}`);
    const ratioPage = v.e != null && v.st != null && v.tg != null ? (v.tg - v.e) / (v.e - v.st) : NaN; const ratioCall = (p.call.target - p.call.entry) / (p.call.entry - p.call.stop);
    say(`${cell} CONTROL same call`, v.anchor != null && v.anchor - p.call.ts === cur!.sh && Math.abs(ratioPage - ratioCall) < 1e-6 * Math.abs(ratioCall), `box anchored on the signal candle, target:stop ratio page ${ratioPage} vs detector ${ratioCall}`);
  };
  const statusIs = async (cell: string, p: Pick, expected: 'open' | 'target' | 'stopped', waitMs = 12_000) => {
    let v = await read(); const t0 = Date.now(); while ((v.status ?? '') !== wantTxt(expected) && Date.now() - t0 < waitMs) { await page.waitForTimeout(1000); v = await read(); }
    sameBox(cell, p, v); say(`${cell} status`, (v.status ?? '') === wantTxt(expected), `${p.id} ${p.coin} ${p.tf}: page says ${JSON.stringify(v.status)}, the written rule says ${JSON.stringify(wantTxt(expected))} (waited up to ${waitMs / 1000} s)`); say(`${cell} grey`, (v.grey === true) === (expected !== 'open'), `greyed ${v.grey} when status ${expected}`);
  };
  try {
    for (const c of ['S1', 'S2', 'S3', 'S4']) { const p = want[c]; if (!p) continue;
      if (p.built) { const rows2 = REC[p.sym][p.tf].map((x) => [...x] as Row); const r1 = rows2[p.k]; const long = p.call.dir === 'long'; r1[2] = String(Math.max(+r1[2], long ? p.call.target : p.call.stop)); r1[3] = String(Math.min(+r1[3], long ? p.call.stop : p.call.target)); MUT[`${p.sym}|${p.tf}`] = rows2; console.log(`[A6] S4: the running candle is BUILT (high ${r1[2]}, low ${r1[3]}): it touches both the target ${p.call.target} and the stop ${p.call.stop}`); }
      await load(p, p.k); await statusIs(c, p, p.status, 3000); if (p.built) delete MUT[`${p.sym}|${p.tf}`]; }
    /* THE OTHER SIDE OF #3650: a call whose stop is within 0.30 % of its entry has NO box on the chart, and the call box says why */
    say('C0 CONTROL', closeOnes.length >= 1, `calls with a close stop exist in the recordings: ${closeOnes.length} chosen`);
    for (const [i, p] of closeOnes.entries()) { await load(p as unknown as Pick, p.k); await page.waitForTimeout(2500); const v = await read(); const sentence = await page.evaluate(() => (document.querySelector('[data-testid="strategy-call-no-box"]') as HTMLElement | null)?.innerText ?? ''); const verdict = await page.evaluate(() => !!document.querySelector('[data-testid="strategy-call-verdict"]'));
      say(`C${i + 1} close stop (${p.id} ${p.coin} ${p.tf}, stop ${(Math.abs(p.call.entry - p.call.stop) / p.call.entry * 100).toFixed(3)} % from the entry)`, v.n === 0 && /No trade box/i.test(sentence) && verdict, `boxes on the chart ${v.n} (want 0); call box sentence ${JSON.stringify(sentence)}; the Buy/Sell call still shown: ${verdict}`); await shot(`close-stop-${i + 1}`); }
    /* THE ALTERNATION RULE, THE CONTROL (owner 28 Dec): a call that repeats the direction of the one before it has NO box and says so */
    say('R0 CONTROL', !!repeatOne, 'a repeated-direction call exists in the recordings');
    if (repeatOne) { const q = repeatOne as unknown as Pick; await load(q, q.k); await page.waitForTimeout(2500); const v = await read(); const reason = await page.evaluate(() => (document.querySelector('[data-testid="strategy-call-reason"]') as HTMLElement | null)?.innerText ?? '');
      say(`R1 repeat (${q.id} ${q.coin} ${q.tf}): no box, the sentence`, v.n === 0 && /Same direction as the last signal, so it is not shown again\./.test(reason), `boxes on the chart ${v.n} (want 0); the call box reason ${JSON.stringify(reason.slice(0, 160))}`); }
    const p = want.S1;
    if (p) { const r = REC[p.sym][p.tf][p.k]; const o = +r[1], h = +r[2], l = +r[3], cl = +r[4]; const long = p.call.dir === 'long'; const tgt = p.call.target, stp = p.call.stop;
      const hitT = () => frame(p, o, long ? Math.max(h, tgt) : h, long ? l : Math.min(l, tgt), tgt), hitS = () => frame(p, o, long ? h : Math.max(h, stp), long ? Math.min(l, stp) : l, stp);
      await load(p, p.k); push(frame(p, o, h, l, cl)); await statusIs('L3 inside', p, 'open', 8000);
      await load(p, p.k); push(hitT()); await statusIs('L1 target', p, 'target');
      push(frame(p, o, long ? Math.max(h, tgt) : h, long ? l : Math.min(l, tgt), (o + cl) / 2)); await page.waitForTimeout(8000); await statusIs('L4 price came back', p, 'target', 2000);
      /* Z1: a hit is shown; sleep 3 periods; the page must hold what the detector gives on the 3 new candles */
      const tfMs = TF_MS[p.tf]; const sleep = async (cell: string, hit: boolean, events = true) => { const k2 = p.k + 3;
        /* what the exchange serves after the sleep: candle k as it FINALLY was. A hit that came over the stream is in that candle's final high / low, so the served candle k carries it (the first run served the unhit recording and the page, rightly, saw no hit) */
        if (hit) { const rows2 = REC[p.sym][p.tf].map((x) => [...x] as Row); const r1 = rows2[p.k]; if (long) r1[2] = String(Math.max(+r1[2], tgt)); else r1[3] = String(Math.min(+r1[3], tgt)); MUT[`${p.sym}|${p.tf}`] = rows2; } const sh2 = periodStart(tfMs) + 3 * tfMs - REC[p.sym][p.tf][k2][0]; const exp0 = callAt(p.id, p.coin, p.sym, p.tf, k2); const exp = exp0 && (await shownAt(p.id, p.coin, p.sym, p.tf, k2, exp0)) ? exp0 : null;   /* a repeat of the same direction after the sleep is no call either */
        if (events) { await page.evaluate(() => { const w = window as unknown as { __vis: string }; w.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500); } cur = { sym: p.sym, tf: p.tf, last: k2, sh: sh2 };
        await page.evaluate(([ms, ev]) => { const w = window as unknown as { __skew: number; __vis: string }; w.__skew += ms as number; w.__vis = 'visible'; if (ev) document.dispatchEvent(new Event('visibilitychange')); }, [3 * tfMs, events] as const);
        for (let i = 0; i < 45; i++) { const s0 = await snap(page); if (s0?.candles.at(-1)?.timestamp === REC[p.sym][p.tf][k2][0] + sh2) break; await page.waitForTimeout(1000); } await page.waitForTimeout(2500);   /* the watchdog looks every 10 s, then reconnects: wait for the candle, up to 45 s */
        const v = await read(); const lastBar = v.lastBar?.timestamp ?? null; say(`${cell} CONTROL candles arrived`, lastBar === REC[p.sym][p.tf][k2][0] + sh2, `the page's newest candle is the 3rd one of the sleep (${lastBar} vs ${REC[p.sym][p.tf][k2][0] + sh2})`);
        const rowsNow = rowsOf(p.sym, p.tf);
        if (!exp) say(`${cell} no stale box`, v.n === 0 && !(v.status ?? ''), `the detector gives no call on the new candles; the page has ${v.n} box(es), status ${JSON.stringify(v.status)}`);
        else { say(`${cell} box`, v.n === 1 && v.anchor != null, `the detector gives a call on the new candles; boxes on the page: ${v.n}`); say(`${cell} status`, (v.status ?? '') === wantTxt(statusOf(exp, rowsNow, k2)), `page says ${JSON.stringify(v.status)}, the written rule on the candles served says ${JSON.stringify(wantTxt(statusOf(exp, rowsNow, k2)))}`); }
        /* ONE COMPARISON (PM 26 Dec): the same candles loaded FRESH on the same page object. A box here that a fresh load does not show is a stale box after sleep (a fault); the same box on a fresh load means the last call's box stays by design */
        const slug = cell.replace(/[^a-z0-9]+/gi, '-').toLowerCase(); await shot(`a6-${slug}-slept`);
        await load(p, k2); const f = await read(); await shot(`a6-${slug}-fresh`);
        console.log(`[A6] ${cell} COMPARE: after sleep ${v.n} box(es), status ${JSON.stringify(v.status)}, anchor ${v.anchor}; fresh load of the same candles ${f.n} box(es), status ${JSON.stringify(f.status)}, anchor ${f.anchor}`);
        say(`${cell} same as a fresh load`, f.n === v.n && (f.status ?? '') === (v.status ?? ''), `after sleep ${v.n} box(es) ${JSON.stringify(v.status)}; fresh load ${f.n} box(es) ${JSON.stringify(f.status)}`);
        delete MUT[`${p.sym}|${p.tf}`]; };
      await sleep('Z1 after a hit', true);
      await load(p, p.k); await statusIs('Z2 CONTROL open before sleep', p, 'open', 3000); await sleep('Z2 after sleep from open', false);
      /* Z5: a short tab switch sends no candle request (the wake rule calls back only when a timer is overdue) */
      { await load(p, p.k); const seen: string[] = []; const onReq = (rq: import('@playwright/test').Request) => { if (/\/api\/market\/(klines|kline-batch)|\/klines\?/.test(rq.url())) seen.push(new URL(rq.url()).pathname + new URL(rq.url()).search.slice(0, 60)); }; page.on('request', onReq);
        await page.evaluate(() => { const w = window as unknown as { __vis: string }; w.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(5000);
        await page.evaluate(() => { const w = window as unknown as { __vis: string }; w.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(8000); page.off('request', onReq);
        say('Z5 short tab switch sends no candle request', seen.length === 0, `candle requests after the tab came back: ${seen.length} ${JSON.stringify(seen.slice(0, 3))}`); await statusIs('Z5 the box is unchanged', p, 'open', 2000); }
      await load(p, p.k); await statusIs('Z3 CONTROL open before sleep', p, 'open', 3000); await sleep('Z3 sleep with the tab left visible', false, false);
      await load(p, p.k); push(hitS()); await statusIs('L2 stop', p, 'stopped');
      await load(p, p.k); push(frame(p, o, Math.max(h, long ? tgt : stp), Math.min(l, long ? stp : tgt), cl)); await statusIs('L5 both', p, 'stopped');
      /* Z4: THE DEFAULT BUY/SELL MARKS (no strategy picked) after the same sleep. Times are normalised to the RECORDED candle time (the page is re-timed). */
      const tfm = TF_MS[p.tf]; const rowsE = REC[p.sym][p.tf];
      const marks = async (sh: number) => { const s = (await snap(page))!; return s.overlays.filter((x) => x.name === 'emaSignal').map((x) => `${(x.extendData as { dir?: string } | undefined)?.dir ?? '?'}:${(x.points?.[0]?.timestamp ?? 0) - sh}`).sort((a, b) => Number(a.split(':')[1]) - Number(b.split(':')[1])); };
      const loadPlain = async (k: number) => { await clearSavedStrategyOfA(); const sh = periodStart(tfm) - rowsE[k][0]; cur = { sym: p.sym, tf: p.tf, last: k, sh }; curP = p; socks.length = 0;
        await page.evaluate(() => { const w = window as unknown as { __skew?: number; __vis?: string }; w.__skew = 0; w.__vis = 'visible'; try { sessionStorage.clear(); } catch { /* blank page */ } }).catch(() => {}); await gotoSignedIn(page, `/arena?coin=${p.coin}&tf=${p.tf}`); await page.waitForTimeout(12_000);
        const rr = rowsE[k]; push(frame(p, +rr[1], +rr[2], +rr[3], +rr[4])); await page.waitForTimeout(1500); return sh; };
      const shEnd = await loadPlain(rowsE.length - 1); const mEnd = await marks(shEnd);
      const lastTs = mEnd.map((m) => Number(m.split(':')[1])).filter((x) => rowsE.some((rw) => rw[0] === x)).sort((a, b) => a - b).at(-1); const idx = lastTs == null ? -1 : rowsE.findIndex((rw) => rw[0] === lastTs);
      say('Z4 CONTROL a default mark exists to move', idx >= 60 && idx + 2 <= rowsE.length - 1, `default marks on the newest series: ${JSON.stringify(mEnd.slice(-3))}; newest mark on candle index ${idx}`);
      if (idx >= 60 && idx + 2 <= rowsE.length - 1) { const k0 = idx - 1, k2 = idx + 2; const sh0 = await loadPlain(k0); const m0 = await marks(sh0);
        say('Z4 CONTROL the mark is not there yet', !m0.some((m) => Number(m.split(':')[1]) === lastTs), `marks before the sleep: ${JSON.stringify(m0.slice(-3))}`);
        await page.evaluate(() => { const w = window as unknown as { __vis: string }; w.__vis = 'hidden'; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(1500);
        const sh2 = periodStart(tfm) + 3 * tfm - rowsE[k2][0]; cur = { sym: p.sym, tf: p.tf, last: k2, sh: sh2 };
        await page.evaluate((ms) => { const w = window as unknown as { __skew: number; __vis: string }; w.__skew += ms; w.__vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); }, 3 * tfm);
        for (let i = 0; i < 45; i++) { const s0 = await snap(page); if (s0?.candles.at(-1)?.timestamp === rowsE[k2][0] + sh2) break; await page.waitForTimeout(1000); } await page.waitForTimeout(2500);
        const slept = await marks(sh2); await shot('a6-z4-slept'); const shF = await loadPlain(k2); const fresh = await marks(shF); await shot('a6-z4-fresh');
        const onlySlept = slept.filter((m) => !fresh.includes(m)), onlyFresh = fresh.filter((m) => !slept.includes(m));
        console.log(`[A6] Z4 COMPARE: ${slept.length} marks after sleep, ${fresh.length} on a fresh load of the same candles; only on the slept page ${JSON.stringify(onlySlept)}; only on the fresh load ${JSON.stringify(onlyFresh)}; the mark that should arrive is on candle time ${lastTs}`);
        say('Z4 CONTROL a fresh load shows the new mark', fresh.some((m) => Number(m.split(':')[1]) === lastTs), `fresh marks ${JSON.stringify(fresh.slice(-3))}`);
        say('Z4 default marks after sleep = a fresh load', onlySlept.length === 0 && onlyFresh.length === 0, `only on the slept page ${JSON.stringify(onlySlept)}; only on the fresh load ${JSON.stringify(onlyFresh)}`); } }
  } finally { await ctx.close().catch(() => {}); }
  expect(bad, 'the box status differs from the written rule').toEqual([]);
});
