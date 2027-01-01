import { stopTooClose } from '../../lib/strategies/shared';
let tooClose = 0;
import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn, pickStrategy, enabledStrategyIds, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { findStrategy } from '../../lib/strategies/index.ts';
import { candlesWanted } from '../../lib/strategies/types.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming } from '../../lib/candles.ts';
import { withWatchedDrawing, PAST_MARKS_CANDLES } from '../../lib/strategies/chartDrawings.ts';
import { shownResult, ALTERNATE_LOOKBACK } from '../../lib/strategyAlternate.ts';
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 1_800_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

type Row = [number, string, string, string, string, string, number];
const COINS: Array<[string, string]> = [['btc', 'BTCUSDT'], ['eth', 'ETHUSDT'], ['sol', 'SOLUSDT']];
const TFS = ['1h', '4h', '15m'];
const REC: Record<string, Record<string, Row[]>> = {};
for (const [, sym] of COINS) { REC[sym] = {}; for (const iv of TFS) REC[sym][iv] = JSON.parse(readFileSync(`qa/fixtures/btc-klines-2026-12-25/${sym.toLowerCase()}-${iv}.json`, 'utf8')) as Row[]; }
const IV: Record<string, string> = { '60': '1h', '240': '4h', '15': '15m', '1h': '1h', '4h': '4h', '15m': '15m' };
const MUT: Record<string, Row[]> = {};
const rowsOf = (sym: string, tf: string): Row[] => MUT[`${sym}|${tf}`] ?? REC[sym][tf];
const cands = (rows: Row[]) => rows.map((r) => ({ time: r[0], open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const shiftRows = (rows: Row[], sh: number): Row[] => rows.map((r) => [r[0] + sh, r[1], r[2], r[3], r[4], r[5], r[6]] as Row);
const periodStart = (tfMs: number) => Math.floor(Date.now() / tfMs) * tfMs;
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

/* ARENA GATE ROW A6, THE THREE THINGS THE BOX ON #1413 ASKS (PM, 1 Jan 2027): a normal candle close with the page open, a dropped connection, and the price strip. The same recorded candles, re-timed so the chosen candle runs now, and the same oracle as arena-gate-a6 (the detector's call through the app's own alternation walk).
 *   N1 A NORMAL CANDLE CLOSE, page open, no sleep: the page's clock is put 10 s before the boundary; at the boundary the stream sends the running candle with x:true and the first frame of the next candle; within 20 s the chart holds the new candle and the call box, the box on the chart and the live mark are those of the new closed candles (detector + shownResult), with no reload and no "loading" in between
 *   D1 THE CONNECTION DROPPED: the sockets are closed from the server side and the klines answer 503 while the page's clock runs two candles on, tab visible; then everything comes back: the missed candles are on the chart without a gap, and the box and the marks equal a fresh load of the same candles; while it is down the chart's feed dot is not "live"
 *   P1 THE STRIP: the strip's price follows the newest frame and equals the chart's last close, in N1 and in D1 (the change is printed: it is the 24 h change of the ticker feed, not a candle figure)
 * Prints "[A6b] ..." lines. Dispatch-only. */
type Ov = { name: string; points?: Array<{ timestamp: number; value: number }>; extendData?: { status?: string; grey?: boolean; dir?: string; past?: boolean; forming?: boolean } };
type Snap = { strategy: string | null; candles: Array<{ timestamp: number; close: number }>; overlays: Ov[] };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null)) as Promise<Snap | null>;
const SYM = 'BTCUSDT', COIN = 'btc', TF = '1h', ID = 'ema_stack', TFMS = TF_MS[TF];
const num = (t: string) => Number(t.replace(/[^0-9.\-]/g, ''));
const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.6, Math.abs(b) * 2e-5);

/** the chosen recorded candle: a call that is shown at k and a different answer one candle on (a call appears, goes, or changes) */
async function choose(mode: 'goes' | 'appears' | 'any' = 'any'): Promise<{ k: number; before: Call | null; after: Call | null }> {
  const rows = REC[SYM][TF]; const def = findStrategy(ID)!; const need = Math.max(def.minCandles, 50) + 1; let fallback: { k: number; before: Call | null; after: Call | null } | null = null;
  for (let k = rows.length - 3; k >= Math.max(need, rows.length - 160); k--) {
    const a = callAt(ID, COIN, SYM, TF, k), b = callAt(ID, COIN, SYM, TF, k + 1);
    const sa = a && !a.tooClose && (await shownAt(ID, COIN, SYM, TF, k, a)) ? a : null, sb = b && !b.tooClose && (await shownAt(ID, COIN, SYM, TF, k + 1, b)) ? b : null;
    const differ = (sa?.ts !== sb?.ts) || (sa?.dir !== sb?.dir); const fits = mode === 'goes' ? !!sa && !sb : mode === 'appears' ? !sa && !!sb : differ;
    if (fits) return { k, before: sa, after: sb };
    fallback ??= { k, before: sa, after: sb };
  }
  if (mode !== 'any') throw new Error(`CONTROL: no recorded candle where a shown call ${mode === 'goes' ? 'goes away' : 'appears'} at the close`);
  return fallback!;
}

async function openPage(browser: Parameters<typeof signedInContext>[0]) {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ }
    const w = window as unknown as { __skew: number; __vis: string; __nav: number }; const m = /^skew=(-?\d+)/.exec(window.name); w.__skew = m ? Number(m[1]) : 0; w.__vis = 'visible'; w.__nav = 1;
    const realNow = Date.now.bind(Date); Date.now = () => realNow() + w.__skew;
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => w.__vis }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => w.__vis !== 'visible' });
  });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const ticker = { px: '' };   /* the strip's own feed: the <symbol>@ticker stream (components/MarketProvider.tsx), served with the price the test last sent; an empty price leaves the synthetic market's */
  await installSyntheticSocket(page, { priceOverride: (sym) => (sym === SYM && ticker.px ? ticker.px : undefined), everyMs: 500 });
  const st = { cur: null as { last: number; sh: number } | null, down: false, socks: [] as Array<{ send: (m: string) => void; close: () => void; closed: boolean }> };
  const frame = (k: number, sh: number, o: number, h: number, l: number, c: number, x = false) => { const rows = REC[SYM][TF]; const start = rows[k][0] + sh; return JSON.stringify({ e: 'kline', E: Date.now(), s: SYM, k: { t: start, T: start + TFMS - 1, s: SYM, i: TF, o: String(o), c: String(c), h: String(h), l: String(l), v: rows[k][5], n: 1, x } }); };
  const running = (k: number, sh: number) => { const r = REC[SYM][TF][k]; return frame(k, sh, +r[1], +r[2], +r[3], +r[4]); };
  await page.routeWebSocket(/@kline_/, (ws) => {
    if (st.down) { ws.close(); return; }
    const s = { send: (m: string) => { try { ws.send(m); } catch { /* gone */ } }, close: () => { try { ws.close(); } catch { /* gone */ } }, closed: false }; st.socks.push(s); ws.onClose(() => { s.closed = true; });
    if (st.cur) s.send(running(st.cur.last, st.cur.sh));   /* every new socket is answered at once with the running candle as served */
  });
  await page.route(/\/api\/market\/klines\?/, async (r) => {
    const q = new URL(r.request().url()).searchParams; if (/^(1|1m)$/.test(q.get('interval') ?? '') || st.down) return r.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    const iv = IV[q.get('interval') ?? '']; const symbol = q.get('symbol') ?? ''; if (!iv || symbol !== SYM || !st.cur) return r.fallback();
    const lastTime = REC[SYM][iv][st.cur.last][0]; const full = shiftRows(REC[SYM][iv].filter((x) => x[0] <= lastTime), st.cur.sh); const end = q.get('end') ? Number(q.get('end')) : Infinity; const slice = full.filter((x) => x[0] <= end).slice(-Number(q.get('limit') ?? 500));
    if (q.get('source') === 'bybit') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ retCode: 0, retMsg: 'OK', result: { category: 'linear', symbol, list: slice.slice().reverse().map((x) => [String(x[0]), x[1], x[2], x[3], x[4], x[5], '0']) }, retExtInfo: {}, time: Date.now() }) });
    else await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(slice) });
  });
  await page.route(/\/api\/(market\/kline-batch|coinbase-price|market\/price-backup|market\/agg-trades)/, (r) => r.abort());
  await page.route(/\/api\/price-alerts/, async (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ alerts: [] }) }) : r.fallback()));
  const push = (m: string) => { for (const s of st.socks) if (!s.closed) s.send(m); };
  /** load the page with the candle k running; `skewMs` puts the page's clock that far ahead from the very first script (window.name carries it over the navigation) */
  async function load(k: number, skewMs = 0) {
    const sh = periodStart(TFMS) - REC[SYM][TF][k][0]; st.cur = { last: k, sh }; st.socks.length = 0; st.down = false;
    await page.goto('about:blank'); await page.evaluate((n) => { window.name = n; try { sessionStorage.clear(); } catch { /* blank page */ } }, `skew=${skewMs}`);
    await gotoSignedIn(page, `/arena?coin=${COIN}&tf=${TF}`); await page.waitForTimeout(8000);
    expect(await enabledStrategyIds(page), `${ID} is not offered`).toContain(ID); await pickStrategy(page, ID); await page.waitForTimeout(5000); push(running(k, sh)); await page.waitForTimeout(1500); return sh;
  }
  const readBox = async () => { const s = (await snap(page))!; const box = s.overlays.filter((o) => o.name === 'positionBox' && o.extendData && 'status' in o.extendData); const marks = s.overlays.filter((o) => o.name === 'strategyMarker'); return { boxes: box.length, anchor: box[0]?.points?.[0]?.timestamp ?? null, live: marks.filter((m) => !m.extendData?.past && !m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`), all: marks.filter((m) => !m.extendData?.forming).map((m) => `${m.extendData?.dir}:${m.points?.[0]?.timestamp}`).sort(), last: s.candles.at(-1) ?? null, candles: s.candles.map((c) => c.timestamp) }; };
  const strip = async () => ({ price: await page.locator('.arena-head-price').first().innerText({ timeout: 4000 }).catch(() => ''), change: await page.locator('.arena-head-chg').first().innerText({ timeout: 4000 }).catch(() => '') });
  return { ctx, page, st, frame, running, push, load, readBox, strip, ticker };
}

for (const mode of ['goes', 'appears'] as const) test(`N1 + P1 (a call ${mode === 'goes' ? 'GOES AWAY' : 'APPEARS'} at the close). a normal candle close with the page open: the new candle, the call box, the box and the live mark are those of the new closed candles, no reload, no loading; the strip follows the newest frame`, async ({ browser }) => {
  const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A6b] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
  const pick = await choose(mode); console.log(`[A6b] N1 (${mode}) chosen candle index ${pick.k}: a shown call before the close ${!!pick.before}, after ${!!pick.after}`);
  const h = await openPage(browser); const { page, st } = h;
  try {
    /* the page's clock at 10 s before the boundary when the test is ready (about 35 s after the navigation); a start close to a boundary waits for the next window */
    while (Date.now() % TFMS < 45_000 || TFMS - (Date.now() % TFMS) < 150_000) await new Promise((r) => setTimeout(r, 5000));
    const boundary = periodStart(TFMS) + TFMS; const skew = (boundary - 45_000) - Date.now();
    const sh = await h.load(pick.k, skew); const r1 = REC[SYM][TF][pick.k + 1]; const rk = REC[SYM][TF][pick.k];
    const before = await h.readBox(); say('N1 CONTROL before the close', before.last?.timestamp === rk[0] + sh, `the chart's newest candle is the running one (${before.last?.timestamp} vs ${rk[0] + sh})`);
    for (let i = 0; i < 120; i++) { const now = await page.evaluate(() => Date.now()); if (now >= boundary - 400) break; await page.waitForTimeout(250); }
    /* THE CLOSE: the running candle's last frame (x true), the served series moves on by one candle, the first frame of the next candle */
    h.push(h.frame(pick.k, sh, +rk[1], +rk[2], +rk[3], +rk[4], true)); st.cur = { last: pick.k + 1, sh }; h.ticker.px = String(+r1[1]); h.push(h.frame(pick.k + 1, sh, +r1[1], +r1[1], +r1[1], +r1[1], false));
    const seen: string[] = []; let loadingSeen = 0; const t0 = Date.now(); let v = await h.readBox();
    while (Date.now() - t0 < 20_000) { loadingSeen += await page.locator('[data-testid="strategy-call-loading"]').count(); seen.push(String((await h.readBox()).last?.timestamp)); v = await h.readBox(); if (v.last?.timestamp === r1[0] + sh) break; await page.waitForTimeout(500); }
    await page.waitForTimeout(6000); v = await h.readBox(); const nav = await page.evaluate(() => (window as unknown as { __nav?: number }).__nav ?? 0);
    say('N1 new candle', v.last?.timestamp === r1[0] + sh, `the chart's newest candle after ${Math.round((Date.now() - t0) / 1000)} s is ${v.last?.timestamp}, expected ${r1[0] + sh}`);
    say('N1 no reload', nav === 1, 'the page was not reloaded (the marker of its first load is still there)'); say('N1 never loading', loadingSeen === 0, `the call box showed "loading" ${loadingSeen} time(s) between the close and the new candle`);
    const exp = pick.after; const verdict = await page.locator('[data-testid="strategy-call-verdict"]').first().getAttribute('data-verdict').catch(() => null); say('N1 the call box says it', verdict === (exp ? (exp.dir === 'long' ? 'buy' : 'sell') : 'wait'), `the call box verdict is ${JSON.stringify(verdict)}, the detector says ${exp ? exp.dir : 'wait'}`);
    say('N1 box', v.boxes === (exp ? 1 : 0) && (!exp || v.anchor === exp.ts + sh), `detector + alternation say ${exp ? 'a call on the signal candle ' + exp.ts : 'no call'}; the chart has ${v.boxes} box(es), anchored on ${v.anchor}`);
    say('N1 live mark', JSON.stringify(v.live) === JSON.stringify(exp ? [`${exp.dir}:${exp.ts + sh}`] : []), `expected ${JSON.stringify(exp ? [`${exp.dir}:${exp.ts + sh}`] : [])}, the chart has ${JSON.stringify(v.live)}`);
    let s1 = await h.strip(); for (let i = 0; i < 12 && !near(num(s1.price), +r1[1]); i++) { await page.waitForTimeout(500); s1 = await h.strip(); } const lastClose = (await snap(page))!.candles.at(-1)!.close;
    say('P1 strip in N1', near(num(s1.price), +r1[1]), `the strip shows "${s1.price}", the ticker's newest frame was ${r1[1]}; the chart's last close is ${lastClose} (the two may be two markets); change "${s1.change}" (printed)`); say('P1 chart in N1', near(lastClose, +r1[1]), `the chart's last close ${lastClose} follows the newest kline frame ${r1[1]}`);
  } finally { await h.ctx.close().catch(() => {}); }
  expect(bad, 'the close with the page open').toEqual([]);
});

test('D1 + P1. the connection dropped: the feed dot is not live while it is down; after it, the missed candles are on the chart without a gap and box and marks equal a fresh load; the strip equals the chart', async ({ browser }) => {
  const bad: string[] = []; const say = (c: string, ok: boolean, what: string) => { console.log(`[A6b] ${c}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${c}: ${what}`); };
  const pick = await choose(); const k = pick.k; const k2 = k + 2; const h = await openPage(browser); const { page, st } = h;
  try {
    const sh = await h.load(k); const dot = () => page.locator('.klc-ws-dot').first().evaluate((e) => ({ live: e.classList.contains('live'), err: e.classList.contains('err'), label: e.getAttribute('aria-label') ?? '' })).catch(() => ({ live: false, err: false, label: 'none' }));
    const d0 = await dot(); say('D1 CONTROL dot before the drop', d0.live, `the feed dot is live before the drop (${d0.label})`);
    /* THE DROP: every socket closed from the server side, the klines refused, the page's clock two candles on, the tab visible */
    st.down = true; for (const s of st.socks) s.close(); await page.evaluate((ms) => { (window as unknown as { __skew: number }).__skew += ms; }, 2 * TFMS);
    const liveWhileDown: string[] = []; for (let i = 0; i < 8; i++) { await page.waitForTimeout(1500); const d = await dot(); if (i >= 2 && d.live) liveWhileDown.push(`at ${i * 1.5 + 1.5} s ${d.label}`); }
    say('D1 down is not live', liveWhileDown.length === 0, `the feed dot said live while the connection was down: ${JSON.stringify(liveWhileDown)}`);
    /* EVERYTHING BACK: the series moves on two candles, the sockets are accepted again */
    st.cur = { last: k2, sh }; st.down = false; st.socks.length = 0; let v = await h.readBox(); const want = REC[SYM][TF][k2][0] + sh; const t0 = Date.now();
    while (Date.now() - t0 < 60_000) { v = await h.readBox(); if (v.last?.timestamp === want) break; await page.waitForTimeout(1000); }
    await page.waitForTimeout(4000); v = await h.readBox();
    say('D1 candles back', v.last?.timestamp === want, `the chart's newest candle ${v.last?.timestamp} after ${Math.round((Date.now() - t0) / 1000)} s, expected ${want}`);
    const tail = v.candles.slice(-6); const gaps = tail.filter((t, i) => i > 0 && t - tail[i - 1] !== TFMS); say('D1 no gap', gaps.length === 0 && tail.includes(REC[SYM][TF][k + 1][0] + sh), `the last six candles are ${tail.length} consecutive, the missed candle ${REC[SYM][TF][k + 1][0] + sh} is there: gaps ${gaps.length}`);
    const back = REC[SYM][TF][k2]; h.ticker.px = String(+back[4]); h.push(h.frame(k2, sh, +back[1], +back[2], +back[3], +back[4], false)); let s1 = await h.strip(); for (let i = 0; i < 12 && !near(num(s1.price), +back[4]); i++) { await page.waitForTimeout(500); s1 = await h.strip(); } const lastClose = (await snap(page))!.candles.at(-1)!.close;
    say('P1 strip in D1', near(num(s1.price), +back[4]), `the strip shows "${s1.price}", the ticker's newest frame was ${back[4]}; the chart's last close ${lastClose}; change "${s1.change}" (printed)`); say('P1 chart in D1', near(lastClose, +back[4]), `the chart's last close ${lastClose} follows the newest kline frame ${back[4]}`);
    const dEnd = await dot(); say('D1 live again', dEnd.live, `the feed dot after the return: ${dEnd.label}`);
    v = await h.readBox(); const shFresh = await h.load(k2); const f = await h.readBox();   /* ONE COMPARISON: the same candles loaded FRESH on the same page object; every time is taken back to the recorded candle's own (the page's shift differs by the two candles of the drop) */
    const norm = (a: string[], shift: number) => a.map((x) => { const [d, t] = x.split(':'); return `${d}:${Number(t) - shift}`; }).sort();
    const nv = norm(v.all, sh), nf = norm(f.all, shFresh); const firstDiff = nv.find((x, i) => x !== nf[i]) ?? nf.find((x, i) => x !== nv[i]) ?? 'none';
    say('D1 same as a fresh load', f.boxes === v.boxes && (f.anchor == null ? null : f.anchor - shFresh) === (v.anchor == null ? null : v.anchor - sh) && JSON.stringify(nv) === JSON.stringify(nf), `after the drop ${v.boxes} box(es) anchored ${v.anchor == null ? null : v.anchor - sh}, ${nv.length} marks; fresh load ${f.boxes} box(es) anchored ${f.anchor == null ? null : f.anchor - shFresh}, ${nf.length} marks; first difference: ${firstDiff}`);
  } finally { await h.ctx.close().catch(() => {}); }
  expect(bad, 'the dropped connection').toEqual([]);
});
