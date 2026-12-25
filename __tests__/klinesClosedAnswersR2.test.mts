import test, { after, afterEach, beforeEach, mock } from 'node:test';
import { register } from 'node:module';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';

/* R2 (Arena numbers): A closed=1 ANSWER OF BINANCE AND BYBIT NEVER CONTAINS THE FORMING BAR; A LOAD WHOSE LAST CANDLE IS NOT THE ONE THAT JUST CLOSED IS REPEATED.
 * The statement: a caller that asks for closed candles (closed=1: the Arena hooks, the strategies, the chart's structure) is handed closed candles only, from whichever venue answers, including the venue it falls back to; and when the venue has not
 * yet published the candle that has just closed (its newest bar is still the unfinished one), the answer is not kept for the rest of the period: the next read gets the candle once the venue has it.
 * WHAT RUNS: the REAL route handler (app/api/market/klines/route.ts) with real NextRequests, the network and the clock stood in (same pattern as klinesBybitRefusal2699.test.mts). THE VENUE: every 5 m candle has one final close; while it forms the venue
 * shows a lower one; the venue's newest bar is the one it calls forming. In "late" mode the venue has not rolled over yet: its newest bar is still the candle that closed a moment ago, shown at its partial value.
 *   R2a  Bybit closed=1 with a forming last bar: no bar of the answer is the forming one, and the answer ends on the candle that closed last   R2b  the same on Binance futures   R2c  the venue fallback (Binance refuses, Bybit answers) holds the same rule
 *   R2d  the venue is late at +4 s: no bar in the answer is at a partial value; once the venue has rolled over (+10 s) the next read returns the just-closed candle at its final value (the late answer was not kept)
 * A live read (no closed=1) is the control: it still carries the forming bar, so the stand-in really sends one. */
const sentryStub = 'export const captureException = (...a) => { (globalThis.__qaSentry ??= []).push(a); }; export default { captureException };';
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(specifier, context, next) { if (specifier === '@sentry/nextjs') return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(sentryStub)}), shortCircuit: true }; return next(specifier, context); }`));
const IV = 300_000; const B = (Math.floor(Date.UTC(2026, 11, 25, 12, 0, 0) / IV) + 1) * IV;      // a boundary
mock.timers.enable({ apis: ['Date'], now: B + 30_000 });
const setNow = (ms: number) => mock.timers.setTime(B + ms);
const finalOf = (t: number) => 100 + 3 * Math.sin(t / IV / 7);
const partial = (t: number, venueNow: number) => { const el = Math.min(Math.max(venueNow - t, 0), IV); return el >= IV ? finalOf(t) : finalOf(t) * (1 - 0.01 * (1 - el / IV)); };
const net = { mode: 'normal' as 'normal' | 'late', binanceDown: false, calls: [] as string[] };
/** the venue's list, newest bar last (oldest first), 12 bars. The venue's newest bar is the one it shows as forming. */
const venueBars = () => {
  const now = Date.now(); const newest = (net.mode === 'late' ? B - IV : Math.floor(now / IV) * IV);   // late: it has not rolled over, so the candle that closed is still its forming bar
  const el = net.mode === 'late' ? B - IV + 1_000 : now;   // at which moment of its own candle the venue shows that newest bar (late: just before it closed, i.e. partial)
  return Array.from({ length: 12 }, (_, i) => { const t = newest - (11 - i) * IV; const c = t === newest ? partial(t, el) : finalOf(t); return { t, c }; });
};
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : String(input)); await new Promise((r) => setImmediate(r)); net.calls.push(url.host);
  if (url.host === 'api.bybit.com') return Response.json({ retCode: 0, result: { list: venueBars().reverse().map(({ t, c }) => [String(t), String(c), String(c + 1), String(c - 1), String(c), '10', '1000']) } });
  if (url.host === 'fapi.binance.com') {
    if (net.binanceDown) return new Response('down', { status: 502 });
    return Response.json(venueBars().map(({ t, c }) => [t, String(c), String(c + 1), String(c - 1), String(c), '10', t + IV - 1, '1000', 5, '5', '500', '0']));
  }
  return new Response('[]', { status: 200 });
}) as typeof fetch;
const { GET } = await import('../app/api/market/klines/route.ts');
const { _resetApiHealthQueue } = await import('../lib/apiHealth.ts'); const { _resetExchangeGuard } = await import('../lib/exchangeGuard.ts');
let ip = 0; const call = async (qs: string) => { const r = await GET(new NextRequest(`https://qa.invalid/api/market/klines?${qs}`, { headers: { 'cf-connecting-ip': `198.51.100.${(ip++ % 250) + 1}-${ip}` } })); let body: unknown = null; try { body = await r.json(); } catch { /* not json */ } return { status: r.status, body }; };
afterEach(() => { _resetApiHealthQueue(); _resetExchangeGuard(); net.mode = 'normal'; net.binanceDown = false; net.calls = []; }); after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
const standIn = globalThis.fetch; beforeEach(() => { assert.equal(globalThis.fetch, standIn, 'the fetch stand-in is not installed: this run would reach the real network'); });
/** the bars of an answer, whichever shape it has: [{open time, close}] */
const bars = (b: unknown): Array<{ t: number; c: number }> => {
  const list = (b as { result?: { list?: string[][] } })?.result?.list; if (Array.isArray(list)) return list.map((r) => ({ t: +r[0], c: +r[4] })).sort((a, z) => a.t - z.t);
  return (Array.isArray(b) ? (b as Array<Array<string | number>>) : []).map((r) => ({ t: +r[0], c: +r[4] })).sort((a, z) => a.t - z.t);
};
const Q = (source: string, sym: string, closed = true) => `source=${source}&symbol=${sym}&interval=${source === 'bybit' ? '5' : '5m'}&limit=300${closed ? '&closed=1' : ''}`;
const forming = (rows: Array<{ t: number }>) => rows.filter((r) => r.t + IV > Date.now());

test('R2a. Bybit closed=1: no forming bar, and the answer ends on the candle that closed last', async () => {
  setNow(30_000);
  const live = await call(Q('bybit', 'BTCUSDT', false)); assert.equal(live.status, 200); assert.equal(forming(bars(live.body)).length, 1, 'CONTROL: a live read carries the forming bar (the stand-in really sends one)');
  const r = await call(Q('bybit', 'BTCUSDT')); assert.equal(r.status, 200);
  assert.deepEqual(forming(bars(r.body)).map((x) => new Date(x.t).toISOString()), [], 'a closed=1 answer carried the forming bar');
  assert.equal(bars(r.body).at(-1)?.t, B - IV, 'the answer must end on the candle that closed last');
});
test('R2b. Binance futures closed=1: no forming bar', async () => {
  setNow(30_000);
  const live = await call(Q('binance-futures', 'ETHUSDT', false)); assert.equal(live.status, 200); assert.equal(forming(bars(live.body)).length, 1, 'CONTROL: a live read carries the forming bar');
  const r = await call(Q('binance-futures', 'ETHUSDT')); assert.equal(r.status, 200);
  assert.deepEqual(forming(bars(r.body)).map((x) => new Date(x.t).toISOString()), [], 'a closed=1 answer carried the forming bar');
});
test('R2c. the venue fallback (Binance refuses, Bybit answers) holds the same rule', async () => {
  setNow(30_000); net.binanceDown = true;
  const r = await call(Q('binance-futures', 'SOLUSDT')); assert.equal(r.status, 200, `the fallback did not answer: ${r.status}`); assert.ok(net.calls.includes('api.bybit.com'), 'CONTROL: the answer came from the Bybit fallback');
  assert.deepEqual(forming(bars(r.body)).map((x) => new Date(x.t).toISOString()), [], 'the fallback answer carried the forming bar');
});
test('R2d. a venue that is late at +4 s: no partial bar is handed out, and the next read after it rolled over returns the just-closed candle at its final value', async () => {
  net.mode = 'late'; setNow(4_000);
  const early = await call(Q('bybit', 'XRPUSDT')); assert.equal(early.status, 200);
  const partialBars = bars(early.body).filter((x) => Math.abs(x.c - finalOf(x.t)) > 1e-9);
  assert.deepEqual(partialBars.map((x) => `${new Date(x.t).toISOString().slice(11, 19)} close ${x.c.toFixed(3)} (final ${finalOf(x.t).toFixed(3)})`), [], 'an unfinished candle was handed out as closed');
  net.mode = 'normal'; setNow(10_000);
  const later = await call(Q('bybit', 'XRPUSDT')); assert.equal(later.status, 200);
  const last = bars(later.body).at(-1); assert.equal(last?.t, B - IV, `the next read did not return the candle that just closed (it ends on ${last ? new Date(last.t).toISOString() : 'nothing'}): the late answer was kept`);
  assert.ok(Math.abs((last?.c ?? 0) - finalOf(B - IV)) < 1e-9, 'the just-closed candle is not at its final value');
});
