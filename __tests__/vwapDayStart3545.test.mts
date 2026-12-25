/* QA: #3545 + the candle set (PM 2026-12-24): VWAP reclaim at 1m reads back to 00:00 UTC and WAITS when the day's start is unknown. The REAL ribbonCandles reader, dayWindow, historyEnds and the REAL gated vwap_reclaim run with the exchanges stood in
 * (fetch): a store of 1-minute candles (a smooth price, a changing volume) that answers Binance futures (1500 a call), Bybit (1000 a call, and a start / end window) and OKX (300 a call); the clock is moved by hand. The oracle for the line is computed in the test from
 * the day's candles (volume-weighted typical price), never through the strategy.
 *   V1  12:00, 16:39, 16:40, 16:41, 20:00 and 23:59 UTC (Binance answers): the call's line starts at 00:00 and its last point equals the oracle
 *   V2  the same through Bybit alone (two pages): at 08:00 and 16:39 ONE request; at 16:41, 20:00 and 23:59 the second request is byte for byte the same (start 00:00 UTC, limit 500, a fixed end); the merged run has no hole and no double and the line equals the oracle
 *   V3  a missing minute between the two parts gives WAIT and no line; a second page that fails gives WAIT and no line (the first 1000 stand)
 *   V4a a coin listed today (no older candles, the reader says so): the line starts at its first candle   V4b the same candles WITHOUT that information: WAIT and no line
 *   V5  a stock with the market closed keeps the last session's line (the R4 case of #1263)
 *   V6  the chart's reader and the server's reader share one window: both call the same three helpers with the same arguments
 *   V7  just after 00:00: only the new day's candles   V8  5m, 15m and 1h are unchanged (the window stays 1000, the line equals the oracle)
 *   P1  the pure parts: candlesWanted, historyEnds, dayWindow, needsDayWindow, mergeDayWindow
 *   H1  A HELD SET OF 498 OR 299 CANDLES IS NOT "NO OLDER HISTORY": after a refused long read (498) or with only OKX answering (299), the set does not say its history ended, and VWAP at 1m waits instead of starting in the middle of the day
 * WHAT THIS CANNOT PROVE: the real venues (their limits, their candles), or the browser's own reader (V6 pins what it calls, not a run: it fetches through the app's proxy). */
import test, { after, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

process.env.NEXT_PUBLIC_APP_ENV = 'dev';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://stand-in.invalid';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon_stand_in_key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service_stand_in_key';
register('data:text/javascript,' + encodeURIComponent(`
  export async function resolve(specifier, context, next) {
    if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,export function captureException(){};export function captureMessage(){}', shortCircuit: true };
    return next(specifier, context);
  }`));

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const MIN = 60_000, DAY = 86_400_000;
const DAY0 = Date.UTC(2026, 11, 24, 0, 0, 0);                         // the day under test
const AT = (h: number, m: number) => DAY0 + h * 3_600_000 + m * MIN + 30_000;   // a moment 30 s into the minute: the forming candle is the minute of `AT`

/* ── the store of 1-minute candles and the three stood-in exchanges ── */
const w = { holes: new Set<number>(), listedAt: 0, binance: 'ok' as 'ok' | 'empty' | 'longEmpty', bybit: 'ok' as 'ok' | 'empty' | 'longEmpty' | 'windowFails', okx: 'ok' as 'ok' | 'empty', now: AT(23, 59), calls: [] as Array<{ host: string; url: string; limit: number; start: number | null }> };
const px = (i: number) => 100 + 5 * Math.sin(i / 300) + (i % 11) * 0.01;
const bar = (t: number) => { const i = Math.round((t - DAY0 + 3 * DAY) / MIN); const c = px(i); return { time: t, open: px(i - 1), high: c + 0.3, low: c - 0.3, close: c, volume: 10 + (i % 7) }; };
/** every minute the venue has, oldest first, up to and including the forming minute of `w.now` */
function universe(tf = MIN): Array<ReturnType<typeof bar>> {
  const bucket = Math.floor(w.now / tf) * tf; const out: Array<ReturnType<typeof bar>> = [];
  for (let t = Math.max(DAY0 - 2 * DAY, w.listedAt || 0); t <= bucket; t += tf) if (!w.holes.has(t)) out.push(bar(t));
  return out;
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const req = input instanceof Request ? input : new Request(String(input), init);
  const url = new URL(req.url);
  const limit = Number(url.searchParams.get('limit') ?? 0);
  const startQ = url.searchParams.get('start'), endQ = url.searchParams.get('end');
  if (url.host === 'fapi.binance.com') {
    w.calls.push({ host: url.host, url: req.url, limit, start: null });
    if (w.binance === 'empty' || (w.binance === 'longEmpty' && limit >= 1000)) return json(200, []);
    return json(200, universe().slice(-Math.min(limit, 1500)).map((c) => [c.time, c.open, c.high, c.low, c.close, c.volume]));
  }
  if (url.host === 'api.bybit.com') {
    w.calls.push({ host: url.host, url: req.url, limit, start: startQ ? Number(startQ) : null });
    if (w.bybit === 'empty' || (w.bybit === 'longEmpty' && limit >= 1000)) return json(200, { result: { list: [] } });
    if (startQ && w.bybit === 'windowFails') return json(500, { retMsg: 'down' });
    let rows = universe();
    if (startQ) rows = rows.filter((c) => c.time >= Number(startQ) && c.time <= Number(endQ));
    rows = rows.slice(-Math.min(limit, 1000));
    return json(200, { result: { list: [...rows].reverse().map((c) => [String(c.time), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '1']) } });
  }
  if (url.host === 'www.okx.com') {
    w.calls.push({ host: url.host, url: req.url, limit, start: null });
    if (w.okx === 'empty') return json(200, { code: '0', data: [] });
    const rows = universe().filter((c) => c.time < Math.floor(w.now / MIN) * MIN).slice(-Math.min(limit, 300));
    return json(200, { code: '0', data: [...rows].reverse().map((c) => [String(c.time), String(c.open), String(c.high), String(c.low), String(c.close), String(c.volume), '1', '1', '1']) });
  }
  if (url.host === 'stand-in.invalid') return req.method === 'GET' ? json(200, []) : new Response(null, { status: 204 });
  throw new Error(`a request left for ${url.host}`);
}) as typeof fetch;

const { getClosedCandles, clearCandleCache } = await import('../lib/ribbonCandles.ts');
const { _resetExchangeGuard, _setExchangeBreakerStore } = await import('../lib/exchangeGuard.ts');
const { STRATEGIES } = await import('../lib/strategies/index.ts');
const { candlesWanted, historyEnds } = await import('../lib/strategies/types.ts');
const { dayWindow, needsDayWindow, mergeDayWindow, DAY_WINDOW_CANDLES } = await import('../lib/dayWindow.ts');
const vwapDef = STRATEGIES.find((s) => s.id === 'vwap_reclaim')!;

beforeEach(() => { w.holes = new Set(); w.listedAt = 0; w.binance = 'ok'; w.bybit = 'ok'; w.okx = 'ok'; w.calls = []; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null); });
after(() => mock.timers.reset());

type Line = { ts: number; price: number };
const lineOf = (r: { overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } }): Line[] => r.overlay?.lines.find((l) => l.labelKey === 'STRAT_OV_VWAP')?.points ?? [];
/** the oracle: volume-weighted typical price from `from`, over the day's candles the venue really has, as the strategy defines it */
function oracle(fromMs: number, closedUntil: number): Line[] {
  let pv = 0, vol = 0; const out: Line[] = [];
  for (const c of universe().filter((x) => x.time >= fromMs && x.time < closedUntil)) { pv += ((c.high + c.low + c.close) / 3) * c.volume; vol += c.volume; out.push({ ts: c.time, price: pv / vol }); }
  return out;
}
/** what a reader does: ask for the wanted window, run the strategy with what the set says about its history */
async function readAndDetect(now: number, coin = 'btc', tfMs = MIN, tf: '1m' | '5m' | '15m' | '1h' = '1m', historyFlag?: boolean) {
  mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now }); w.now = now;
  const wanted = candlesWanted(vwapDef, tfMs, now);
  const set = await getClosedCandles({ coin, tf, limit: wanted, nowMs: now });
  assert.ok(set, `no set at ${new Date(now).toISOString()}`);
  const result = vwapDef.detect(set!.candles, { coin, tf, tfMs, ...(historyFlag === undefined ? { historyComplete: set!.historyEnded } : historyFlag ? { historyComplete: true } : {}) }) as unknown as { verdict: string; overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } };
  return { set: set!, result, wanted };
}
const closedUntil = (now: number) => Math.floor(now / MIN) * MIN;
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return AT(h, m); };

test('V1. 12:00, 16:39, 16:40, 16:41, 20:00 and 23:59 UTC: the line starts at 00:00 UTC and its last point is the oracle', async () => {
  for (const t of ['12:00', '16:39', '16:40', '16:41', '20:00', '23:59']) {
    clearCandleCache(); w.calls = [];
    const { set, result } = await readAndDetect(clock(t));
    const line = lineOf(result), want = oracle(DAY0, closedUntil(clock(t)));
    assert.ok(line.length > 0, `${t}: no VWAP line`);
    assert.equal(line[0].ts, DAY0, `${t}: the line does not start at 00:00 UTC`);
    assert.equal(line.length, want.length, `${t}: ${line.length} points, the oracle has ${want.length}`);
    assert.ok(Math.abs(line[line.length - 1].price - want[want.length - 1].price) < 1e-9, `${t}: the last point ${line[line.length - 1].price} is not the oracle ${want[want.length - 1].price}`);
    assert.equal(set.historyEnded, false, `${t}: the set says its history ended`);
    const ts = set.candles.map((c) => c.time); assert.ok(ts.every((x, i) => i === 0 || x - ts[i - 1] === MIN), `${t}: a hole or a double in the candles`);
  }
});

test('V2. through Bybit alone: one request at 08:00 and 16:39; from 16:41 the second request is the same all evening; no hole, no double, the line is the oracle', async () => {
  w.binance = 'empty';
  const seconds: string[] = [];
  for (const t of ['08:00', '16:39', '16:41', '20:00', '23:59']) {
    clearCandleCache(); w.calls = []; w.binance = 'empty';
    const { set, result } = await readAndDetect(clock(t));
    const bybit = w.calls.filter((c) => c.host === 'api.bybit.com');
    if (t === '08:00' || t === '16:39') assert.equal(bybit.length, 1, `${t}: a second Bybit call was made although the first page reaches 00:00`);
    else { assert.equal(bybit.length, 2, `${t}: expected the newest page and ONE window`); const second = bybit[1]; seconds.push(second.url); assert.equal(second.limit, DAY_WINDOW_CANDLES); assert.equal(second.start, DAY0, `${t}: the window does not start at 00:00 UTC`); assert.match(second.url, new RegExp(`end=${DAY0 + DAY_WINDOW_CANDLES * MIN - 1}\\b`), `${t}: the window's end moves`); }
    const ts = set.candles.map((c) => c.time); if (t === '08:00' || t === '16:39') assert.ok(ts[0] <= DAY0, `${t}: the newest page does not reach 00:00`); else assert.equal(ts[0], DAY0, `${t}: the merged run does not start at 00:00 UTC`); assert.ok(ts.every((x, i) => i === 0 || x - ts[i - 1] === MIN), `${t}: a hole or a double`);
    const line = lineOf(result), want = oracle(DAY0, closedUntil(clock(t)));
    assert.equal(line.length, want.length); assert.ok(Math.abs(line[line.length - 1].price - want[want.length - 1].price) < 1e-9, `${t}: the line is not the oracle`);
  }
  assert.equal(seconds.length, 3); assert.equal(new Set(seconds).size, 1, `the second request differs between 16:41, 20:00 and 23:59: ${seconds.join(' | ')}`);
});

test('V3. a missing minute between the two parts is WAIT and no line; a second page that fails is WAIT and no line', async () => {
  w.binance = 'empty';
  w.holes = new Set([DAY0 + 7 * 3_600_000]);                                   // 07:00: inside the window, before the newest page starts at 07:19
  let r = await readAndDetect(AT(23, 59));
  assert.equal(r.result.verdict, 'wait'); assert.equal(lineOf(r.result).length, 0, 'a hole in the day was drawn over');
  assert.equal(r.set.historyEnded, false, 'a hole must not read as "no older history"');
  clearCandleCache(); w.holes = new Set(); w.calls = []; w.bybit = 'windowFails';
  r = await readAndDetect(AT(23, 59));
  assert.equal(r.set.candles.length, 1000 - 1, 'the first 1000 do not stand when the window fails (the forming candle is dropped)');
  assert.equal(r.result.verdict, 'wait'); assert.equal(lineOf(r.result).length, 0, 'a line was drawn from the middle of the day');
  assert.equal(r.set.historyEnded, false, 'a failed second page must not read as "no older history"');
});

test('V4. a coin listed today: the line starts at its first candle when the reader says there is no older history, and it WAITS without that information', async () => {
  const listed = DAY0 + 9 * 3_600_000 + 13 * MIN;
  w.listedAt = listed;
  const a = await readAndDetect(AT(16, 41));
  assert.equal(a.set.historyEnded, true, 'asked for 1,100, the venue gave 449: its history ended');
  const line = lineOf(a.result); assert.ok(line.length > 0, 'a coin listed today lost its line'); assert.equal(line[0].ts, listed, 'the line does not start at the first candle');
  const want = oracle(listed, closedUntil(AT(16, 41))); assert.ok(Math.abs(line[line.length - 1].price - want[want.length - 1].price) < 1e-9);
  /* the same candles, the reader says nothing: unknown is not a signal */
  const b = vwapDef.detect(a.set.candles, { coin: 'btc', tf: '1m', tfMs: MIN }) as unknown as { verdict: string; overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } };
  assert.equal(b.verdict, 'wait'); assert.equal(lineOf(b).length, 0, 'without the information a mid-day start was drawn');
});

test('V5. a stock with the market closed keeps the last session line (R4 of #1263)', () => {
  /* a tokenized stock's perpetual trades 24/7: the 1,000 candles run overnight into Thursday 03:00 UTC, after the cash session (14:30 to 21:00 UTC on Wednesday) */
  const end = Date.UTC(2026, 11, 24, 3, 0, 0);
  const cs = []; for (let t = end - 1000 * MIN; t < end; t += MIN) cs.push(bar(t));
  const r = vwapDef.detect(cs, { coin: 'aapl', tf: '1m', tfMs: MIN }) as unknown as { verdict: string; params: Record<string, unknown>; overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } };
  assert.equal(r.verdict, 'wait'); assert.equal(r.params.marketClosed, true);
  const line = lineOf(r); assert.ok(line.length >= 2, 'the closed market lost its last-session line');
  assert.equal(line[0].ts, Date.UTC(2026, 11, 23, 14, 30, 0), 'the line does not start at the cash session open (14:30 UTC)');
});

test('V6. the chart reader and the server reader share one window: the same helpers with the same arguments', () => {
  const chart = read('lib/useEMAStrategy.ts'), server = read('lib/ribbonCandles.ts');
  for (const [name, src] of [['chart', chart], ['server', server]] as const) {
    assert.ok(src.includes("import { dayWindow, mergeDayWindow, needsDayWindow } from './dayWindow.ts';"), `${name}: not the shared window helpers`);
    assert.ok(/needsDayWindow\(\+list\[0\]\[0\], BYBIT_PAGE, list\.length, tfMs, Date\.now\(\)\)/.test(src), `${name}: the second page is not decided by needsDayWindow(first open, page, length, tf, now)`);
    assert.ok(/mergeDayWindow\(\s*list\.map\(k => \(\{ time: \+k\[0\], k \}\)\), oldRows\.map\(k => \(\{ time: \+k\[0\], k \}\)\), tfMs, Date\.now\(\)/.test(src), `${name}: not merged by mergeDayWindow`);
    assert.ok(/const BYBIT_PAGE = 1000;/.test(src), `${name}: the page size`);
  }
  assert.ok(chart.includes('start: String(w.start), end: String(w.end)') && /extraParams: \{ closed: '1', start: String\(w\.start\), end: String\(w\.end\) \}/.test(chart), 'the chart does not ask for the same fixed window');
  assert.ok(server.includes('limit=${w.limit}&start=${w.start}&end=${w.end}'), 'the server does not ask for the same fixed window');
  for (const f of ['lib/useStrategySignal.ts', 'lib/arenaStrategyServer.ts', 'app/api/strategies/track/route.ts']) assert.ok(read(f).includes('candlesWanted('), `${f} does not ask for the wanted window`);
});

test('V7. just after 00:00 UTC only the new day counts; V8. 5m, 15m and 1h are unchanged', async () => {
  const now = DAY0 + 3 * MIN + 30_000;                                         // 00:03:30: closed candles 00:00, 00:01, 00:02
  const a = await readAndDetect(now);
  assert.equal(a.set.candles[a.set.candles.length - 1].time, DAY0 + 2 * MIN);
  /* RE-ANCHORED for #3573 9f45f710c: the window ASKED for keeps its 1000 minimum, and a read of N gives N - 1 closed bars (the forming bar is not counted), so the set holds at least wanted - 1 */
  assert.ok(a.wanted >= 1000, `the window asked for is shorter than the 1000 minimum (${a.wanted})`);
  assert.equal(a.set.candles.length, a.wanted - 1, `a read of ${a.wanted} gives ${a.wanted - 1} closed bars, the forming bar is not counted (got ${a.set.candles.length})`);
  const line = lineOf(a.result); assert.ok(line.length === 0 || line[0].ts === DAY0, 'the line of the new day starts before 00:00 UTC (yesterday is in it)');
  if (line.length) assert.equal(line.length, 3, 'only the 3 candles of the new day belong to its line');
  for (const [tf, tfMs] of [['5m', 5 * MIN], ['15m', 15 * MIN], ['1h', 60 * MIN]] as const) {
    assert.equal(candlesWanted(vwapDef, tfMs, AT(23, 59)), 1000, `${tf}: the window must stay 1000`);
  }
});

test('P1. the pure parts: candlesWanted, historyEnds, dayWindow, needsDayWindow, mergeDayWindow', () => {
  for (const t of ['00:05', '12:00', '16:39', '16:41', '23:59']) { const n = candlesWanted(vwapDef, MIN, clock(t)); assert.ok(n >= 1000 && n <= 1500 && n % 100 === 0, `${t}: ${n} is not a round 1000 to 1500`); }
  assert.ok(candlesWanted(vwapDef, MIN, clock('23:59')) >= 1442, 'the window at 23:59 does not reach 00:00');
  assert.equal(candlesWanted(vwapDef, MIN, clock('16:41')), candlesWanted(vwapDef, MIN, clock('16:50')), 'the wanted size changes every minute: a cache keyed by it would grow');
  assert.equal(historyEnds(1000, 1100), false); assert.equal(historyEnds(999, 1100), false); assert.equal(historyEnds(400, 1100), true); assert.equal(historyEnds(997, 1000), true); assert.equal(historyEnds(299, 300), false);
  const a = dayWindow(MIN, clock('16:41')), b = dayWindow(MIN, clock('20:00')), c = dayWindow(MIN, clock('23:59'));
  assert.deepEqual([a, b], [b, c]); assert.deepEqual(a, { start: DAY0, end: DAY0 + 500 * MIN - 1, limit: 500 });
  assert.notEqual(dayWindow(MIN, clock('23:59') + MIN * 5).start, dayWindow(MIN, DAY0 - MIN).start, 'the window of the next day starts a day later');
  const first = (h: number, m: number) => AT(h, m) - 1000 * MIN;                 // the open of the oldest of the newest 1000
  assert.equal(needsDayWindow(first(16, 39), 1000, 1000, MIN, AT(16, 39)), false, '16:39: the newest 1000 still reach 00:00'); assert.equal(needsDayWindow(first(8, 0), 1000, 1000, MIN, AT(8, 0)), false);
  assert.equal(needsDayWindow(first(16, 41), 1000, 1000, MIN, AT(16, 41)), true); assert.equal(needsDayWindow(first(23, 59), 1000, 1000, MIN, AT(23, 59)), true);
  assert.equal(needsDayWindow(first(23, 59), 1000, 999, MIN, AT(23, 59)), false, 'a short page is the end of the venue\'s history');
  const part = (from: number, to: number) => { const o = []; for (let t = from; t <= to; t += MIN) o.push({ time: t }); return o; };
  const merged = mergeDayWindow(part(DAY0 + 420 * MIN, DAY0 + 1438 * MIN), part(DAY0, DAY0 + 499 * MIN), MIN, AT(23, 59));
  assert.ok(merged && merged.length === 1439 && merged[0].time === DAY0, 'the two parts did not join into 00:00 to 23:58 without a double');
  assert.equal(mergeDayWindow(part(DAY0 + 420 * MIN, DAY0 + 1438 * MIN), part(DAY0, DAY0 + 300 * MIN), MIN, AT(23, 59)), null, 'a hole between the parts must give null');
});

test('H1. a held set of 498 or 299 candles is NOT "no older history": VWAP at 1m waits, it does not start in the middle of the day', async () => {
  /* 498: Binance holds the base set, the long read is refused by Binance and Bybit */
  const now = AT(23, 59); mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now }); w.now = now;
  await getClosedCandles({ coin: 'btc', tf: '1m', limit: 300, nowMs: now });
  w.binance = 'longEmpty'; w.bybit = 'longEmpty';
  const held = await readAndDetect(now);
  assert.equal(held.set.candles.length, 498, `the held set is ${held.set.candles.length} candles`);
  assert.equal(held.set.historyEnded, false, 'a held set of 498 was read as "no older history"');
  assert.equal(held.result.verdict, 'wait'); assert.equal(lineOf(held.result).length, 0, 'a line was drawn from the middle of the day on a held set');
  /* 299: only OKX answers */
  clearCandleCache(); _resetExchangeGuard(); w.binance = 'empty'; w.bybit = 'empty'; w.okx = 'ok'; w.calls = [];
  const okx = await readAndDetect(now);
  assert.equal(okx.set.venue, 'okx'); assert.ok(okx.set.candles.length >= 299 && okx.set.candles.length <= 300, `OKX gave ${okx.set.candles.length}`);
  assert.equal(okx.set.historyEnded, false, 'an OKX set of 299 (its maximum is 300) was read as "no older history"');
  assert.equal(okx.result.verdict, 'wait'); assert.equal(lineOf(okx.result).length, 0, 'a line was drawn from the middle of the day on an OKX set');
});
