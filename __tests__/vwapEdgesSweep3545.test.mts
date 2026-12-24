/* QA: #3545 + the candle set, the EDGES OF THE UTC DAY for the 1m VWAP (written by Dev as a full sweep of 8,634 reads, 27 s; taken into the suite as a sample that runs in about two seconds, plus two checks the full sweep lacked).
 * Every read: the server's reader (getClosedCandles) and the Arena card's own path (cardRead) on the same stood-in exchanges, Binance path and Bybit-only path, at :00 / :30 / :59 seconds of: the first minutes of the day, 07:59-08:01, the 16:40 UTC edge (997-1004 minutes), the last minutes, and every 17th minute between.
 * SAME AS DEV'S SWEEP: the window starts at 00:00 UTC, a line is drawn, the card and the server answer the same.
 * ADDED: (1) the drawn line equals the ORACLE (volume-weighted typical price over the day's candles the venue really has, computed here, never through the strategy): the full sweep defined the oracle and never used it, so a line from a window that was
 * merged with a double or a hole would have passed; (2) the server's bars are one per minute, strictly increasing, no double and no hole from 00:00 to the last closed minute.
 * Mutation check: qa/tools/mutate-vwapEdges.mjs. The full 8,634-read sweep: set VWAP_EDGES_FULL=1. */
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

const { dropForming } = await import('../lib/candles.ts');
const clockAt = (min: number, sec: number) => DAY0 + min * MIN + sec * 1000;
/** the Arena card's path, as the Bybit-primary browser reader does it: the newest min(wanted, 1000) bars INCLUDING the forming one, plus the fixed day window when the start of the day is older, then the forming bar dropped and historyEnds on the closed count */
function cardRead(now: number, tfMs: number, tf: '1m') {
  w.now = now;
  const wanted = candlesWanted(vwapDef, tfMs, now);
  let list = universe().slice(-Math.min(wanted, 1000));
  if (wanted > 1000 && list.length > 0 && needsDayWindow(list[0].time, 1000, list.length, tfMs, now)) {
    const win = dayWindow(tfMs, now);
    const older = universe().filter((c) => c.time >= win.start && c.time <= win.end).slice(-win.limit);
    const merged = older.length ? mergeDayWindow(list, older, tfMs, now) : null;
    if (merged) list = merged;
  }
  const closed = dropForming(list, tfMs, now);
  const result = vwapDef.detect(closed, { coin: 'btc', tf, tfMs, historyComplete: historyEnds(closed.length, wanted) }) as unknown as { verdict: string; overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } };
  return { closed, result, wanted };
}
const EDGES = [1, 2, 3, 59, 60, 61, 479, 480, 481, 997, 998, 999, 1000, 1001, 1002, 1003, 1004, 1437, 1438, 1439];
const MINUTES = process.env.VWAP_EDGES_FULL === '1' ? Array.from({ length: 1439 }, (_, i) => i + 1) : [...new Set([...EDGES, ...Array.from({ length: 84 }, (_, i) => 5 + i * 17)])].filter((m) => m >= 1 && m < 1440).sort((a, b) => a - b);
test('SWEEP. the edges of the UTC day (every minute with VWAP_EDGES_FULL=1) at :00, :30 and :59 seconds, Binance path and Bybit-only path: the window starts at 00:00 UTC, a line is drawn, and the card and the server answer the same', async () => {
  const bad: string[] = []; let checked = 0;
  for (const venue of ['binance', 'bybit'] as const) {
    for (const min of MINUTES) for (const sec of [0, 30, 59]) {
      const now = clockAt(min, sec);
      mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now }); w.now = now;
      w.binance = venue === 'binance' ? 'ok' : 'empty'; w.bybit = 'ok'; clearCandleCache(); _resetExchangeGuard(); _setExchangeBreakerStore(null);
      const wanted = candlesWanted(vwapDef, MIN, now);
      const set = await getClosedCandles({ coin: 'btc', tf: '1m', limit: wanted, nowMs: now });
      const label = `${venue} ${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')} wanted ${wanted}`;
      if (!set) { bad.push(label + ' NO SET'); continue; }
      const sv = vwapDef.detect(set.candles, { coin: 'btc', tf: '1m', tfMs: MIN, historyComplete: set.historyEnded }) as unknown as { verdict: string; overlay?: { lines: Array<{ labelKey: string; points: Line[] }> } };
      const cd = cardRead(now, MIN, '1m');
      const sl = lineOf(sv), cl = lineOf(cd.result);
      checked++;
      const want = oracle(DAY0, closedUntil(now));
      const sameLine = (g: Line[]) => g.length === want.length && g.every((p, i) => p.ts === want[i].ts && Math.abs(p.price - want[i].price) < 1e-9);
      if (!sameLine(sl)) bad.push(`${label}: the server's line is not the oracle's (${sl.length} points, the oracle ${want.length})`);
      if (!sameLine(cl)) bad.push(`${label}: the card's line is not the oracle's (${cl.length} points, the oracle ${want.length})`);
      if (!set.candles.every((c, i) => i === 0 || c.time - set.candles[i - 1].time === MIN)) bad.push(`${label}: the server's bars are not one a minute (a double or a hole)`);
      if (set.candles[0].time > DAY0) bad.push(`${label}: the server window starts at ${new Date(set.candles[0].time).toISOString()} (after 00:00 UTC)`);
      if (cd.closed[0].time > DAY0) bad.push(`${label}: the card window starts at ${new Date(cd.closed[0].time).toISOString()} (after 00:00 UTC)`);
      if (sl.length === 0) bad.push(`${label}: the server draws no line (verdict ${sv.verdict})`);
      if (cl.length === 0) bad.push(`${label}: the card draws no line (verdict ${cd.result.verdict})`);
      if (JSON.stringify(sv) !== JSON.stringify(cd.result)) bad.push(`${label}: the card and the server answer differently (${cd.result.verdict} / ${sv.verdict}; closed bars ${cd.closed.length} / ${set.candles.length}; first bar ${cd.closed[0].time === set.candles[0].time ? 'same' : 'differs'})`);
    }
  }
  console.log(`SWEEP checked ${checked} reads, ${bad.length} problems`);
  for (const b of bad.slice(0, 25)) console.log('  ' + b);
  assert.equal(bad.length, 0);
});
