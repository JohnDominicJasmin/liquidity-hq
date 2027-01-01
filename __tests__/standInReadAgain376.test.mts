import test, { after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { mount, flush } from './_hooksRuntime.mts';

/* QA, #3804 (row 376), the browser half: THE PAGE READS THE FIRST VENUE AGAIN WHEN IT GOT A STAND-IN. The REAL hook (lib/useStrategySignal.ts) and the REAL fetchOHLCV / isStandInSet (lib/useEMAStrategy.ts) run in the small hooks runtime (__tests__/_hooksRuntime.mts) with a fake clock and a fake network.
 * The fake klines route answers BTC 1h in the route's own shape (12 fields); a closed Binance futures read it answers from Bybit carries the header X-Data-Source: bybit-fallback, and its candles are another price path (7 higher), so the detector can tell the venues apart.
 * WRITTEN RULES (PM / the PR's words): an answer with X-Data-Source: bybit-fallback is read again after 45 s, at most 3 times per candle; an answer without it is not; the call stays on screen during the re-reads (never loading, never empty) and changes once to the first venue's candles;
 * isStandInSet(fetchOHLCV result) is true for the route's bybit-fallback answer and for the page's own Bybit fallback, false for an answer of the first venue and for a coin whose first venue is Bybit.
 *   H1  a stand-in on every read: reads at the start, 45, 90 and 135 s, then the next at the candle close (about 3004 s), nothing in between; the call on screen the whole time
 *   H2  a stand-in first, the first venue at 45 s: the detector sees the stand-in's candles, then the first venue's, ONCE; no read after the 45 s one before the close; never loading, never empty
 *   H3  CONTROL: a first-venue answer is never read again before the close
 *   W12 the ribbon ("Let the read choose", useEMAStrategy) on 4h: a stand-in on the timeframe's set or the 1d set is read again at +45 s steps, 3 per candle, both sets counted once; the first venue at 45 s ends it; the signal is never LOADING
 *   H4  isStandInSet: true for the header, true for the page's own Bybit fallback, false for the first venue's answer, false for PEPE (Bybit first) */
const B = Date.UTC(2027, 0, 2, 8, 0, 0);   // a 1h boundary
const NO_A: readonly number[] = [], NO_S: readonly string[] = [], NO_O = {};   // STABLE arguments, like the page's: a new [] or {} at every render makes the hook's effect run again without end (it hung the run once)
const IV = 3_600_000, CLOSE = 3004;
const ctl = { standIn: (_s: number) => false, binanceDown: false, reads: [] as number[], reads1d: [] as number[], t0: 0 };
const IVS: Record<string, number> = { '1h': 3_600_000, '4h': 14_400_000, '1d': 86_400_000 };
const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json', ...headers } });
const price = (t: number, standIn: boolean, iv = IV) => 100 + ((t / iv) % 13) + (standIn ? 7 : 0);
const rows = (limit: number, standIn: boolean, iv = IV) => { const last = Math.floor(Date.now() / iv) * iv, n = Math.min(limit, 1500); return Array.from({ length: n }, (_, i) => { const t = last - (n - 1 - i) * iv; const p = price(t, standIn, iv); return [t, String(p), String(p + 2), String(p - 2), String(p + 1), '10', t + iv - 1, '1000', 5, '5', '500', '0']; }); };
mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: B + 600_000 });
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const u = new URL(String(input instanceof Request ? input.url : input), 'http://fake.local');
  if (u.pathname === '/api/market/klines') {
    const source = u.searchParams.get('source') ?? '', sym = u.searchParams.get('symbol') ?? '', interval = u.searchParams.get('interval') ?? '', limit = Number(u.searchParams.get('limit') ?? 300);
    if (source === 'binance-futures' && sym === 'BTCUSDT' && IVS[interval] && u.searchParams.get('closed') === '1') {
      const el = Math.round((Date.now() - ctl.t0) / 1000); (interval === '1d' ? ctl.reads1d : ctl.reads).push(el); const si = ctl.standIn(el);
      if (ctl.binanceDown) return json({ error: 'down' }, 502);
      return json(rows(limit, si, IVS[interval]), 200, si ? { 'X-Data-Source': 'bybit-fallback' } : {});
    }
    if (source === 'binance-futures' && ctl.binanceDown) return json({ error: 'down' }, 502);
    if (source === 'bybit') return json({ retCode: 0, result: { list: rows(limit, true).map((r) => [String(r[0]), r[1], r[2], r[3], r[4], r[5], '1000']).reverse() } });
    if (source === 'binance-futures') return json(rows(limit, false));
  }
  return json({}, 404);
}) as typeof fetch;
const standInNet = globalThis.fetch;
const { useStrategySignal } = await import('../lib/useStrategySignal.ts');
const emaMod = await import('../lib/useEMAStrategy.ts') as unknown as Record<string, unknown>;   // read by name: a build without isStandInSet (dev before row 376) must fail a case, not the typecheck
const fetchOHLCV = emaMod.fetchOHLCV as (coin: never, bn: string, by: string, limit: number) => Promise<unknown[]>;
const isStandInSet = ((emaMod.isStandInSet as ((c: unknown) => boolean) | undefined) ?? (() => { throw new Error('isStandInSet does not exist in lib/useEMAStrategy.ts'); }));
const { findStrategy } = await import('../lib/strategies/index.ts');
const { useEMAStrategy } = await import('../lib/useEMAStrategy.ts');
const { DEFAULT_FILTER_PARAMS } = await import('../lib/strategyCore.ts');

type Seen = { at: number; loading: boolean; hasResult: boolean };
async function run(standIn: (s: number) => boolean, span: number) {
  ctl.standIn = standIn; ctl.reads = []; ctl.reads1d = []; ctl.binanceDown = false; ctl.t0 = Date.now(); mock.timers.setTime(B + 600_000); ctl.t0 = Date.now();
  const def = findStrategy('ema_stack')!; const orig = def.detect; const closes: Array<{ at: number; close: number }> = []; const newestClosed = Math.floor((B + 600_000) / IV) * IV - IV;
  (def as { detect: unknown }).detect = (closed: Array<{ close: number; time: number }>, cx: unknown) => { if (closed[closed.length - 1].time === newestClosed) closes.push({ at: Math.round((Date.now() - ctl.t0) / 1000), close: closed[closed.length - 1].close });   /* the walk back over older candles (the alternation rule) is not the call */ return (orig as (a: unknown, b: unknown) => unknown).call(def, closed, cx); };
  const h = mount(() => useStrategySignal('btc', '1h', 'ema_stack', NO_A, null)); const seen: Seen[] = [];
  try { for (let s = 0; s < span;) { const step = s < 140 || (s >= 2990 && s < 3250) ? 1 : 10; mock.timers.tick(step * 1000); s += step; await flush(); const c = h.current as { loading: boolean; result: unknown }; seen.push({ at: s, loading: c.loading, hasResult: !!c.result }); } }
  finally { h.unmount(); (def as { detect: unknown }).detect = orig; }
  return { reads: ctl.reads.slice(), closes, seen };
}
const near = (a: number, b: number, tol = 3) => Math.abs(a - b) <= tol;
const onScreen = (seen: Seen[], what: string) => { const first = seen.findIndex((s) => s.hasResult); assert.ok(first >= 0 && seen[first].at <= 6, `${what}: the call was not on screen within 6 s`); assert.deepEqual(seen.slice(first).filter((s) => s.loading || !s.hasResult).slice(0, 4).map((s) => `at ${s.at} s loading=${s.loading} result=${s.hasResult}`), [], `${what}: the call left the screen`); };

test('H1. a stand-in on every read: reads at 0, 45, 90 and 135 s, then the candle close and, the new candle being a stand-in too, its own three re-reads (the count starts again per candle); the call on screen the whole time', async () => {
  const r = await run(() => true, 3100);
  assert.equal(r.reads.length, 7, `reads at ${r.reads.join(', ')} s (expected the start, 45, 90, 135, the close and 45, 90 s after it)`);
  assert.ok(r.reads[0] <= 3 && near(r.reads[1] - r.reads[0], 45) && near(r.reads[2] - r.reads[1], 45) && near(r.reads[3] - r.reads[2], 45) && near(r.reads[4], CLOSE, 12) && near(r.reads[5] - r.reads[4], 45) && near(r.reads[6] - r.reads[5], 45), `read times ${r.reads.join(', ')}`);
  onScreen(r.seen, 'stand-in every read');
});
test('H2. a stand-in first, the first venue at 45 s: the detector sees the stand-in\'s candles, then the first venue\'s, once; never loading, never empty; no read until the close', async () => {
  const r = await run((s) => s < 20, 3100);
  assert.equal(r.reads.length, 3, `reads at ${r.reads.join(', ')} s (expected the start, 45 s and the close)`); assert.ok(near(r.reads[1] - r.reads[0], 45) && near(r.reads[2], CLOSE, 12), `read times ${r.reads.join(', ')}`);
  const lastOf = (t: number) => price(Math.floor((B + 600_000) / IV) * IV - IV, t === 1); const standCloses = new Set([lastOf(1) + 1]), firstCloses = new Set([lastOf(0) + 1]);
  const kinds = r.closes.filter((c) => c.at <= 3000).map((c) => (standCloses.has(c.close) ? 'stand-in' : firstCloses.has(c.close) ? 'first' : `other:${c.close}`));
  assert.ok(kinds.includes('stand-in') && kinds.includes('first'), `the detector saw ${[...new Set(kinds)].join(', ')}`); assert.ok(!kinds.some((k) => k.startsWith('other')), `candles of neither venue: ${[...new Set(kinds)].join(', ')}`);
  const switches = kinds.filter((k, i) => i > 0 && k !== kinds[i - 1]).length; assert.equal(switches, 1, `the candles changed ${switches} times: ${kinds.join(' > ')}`); assert.equal(kinds[0], 'stand-in', 'the first read was not the stand-in'); onScreen(r.seen, 'stand-in then first venue');
});
test('H3. CONTROL: an answer of the first venue is never read again before the close', async () => {
  const r = await run(() => false, 3100); assert.equal(r.reads.length, 2, `reads at ${r.reads.join(', ')} s (expected the start and the close)`); assert.ok(near(r.reads[1], CLOSE, 12), `second read at ${r.reads[1]} s`); onScreen(r.seen, 'first venue only');
});
test('H4. isStandInSet: true for the bybit-fallback header and for the page\'s own Bybit fallback; false for the first venue\'s answer and for a Bybit-first coin', async () => {
  assert.equal(globalThis.fetch, standInNet, 'the fetch stand-in is not installed');
  ctl.binanceDown = false; ctl.standIn = () => true; ctl.t0 = Date.now(); const viaHeader = await fetchOHLCV('btc' as never, '1h', '60', 300); assert.ok(viaHeader.length > 100); assert.equal(isStandInSet(viaHeader), true, 'the route\'s bybit-fallback answer is not marked');
  ctl.standIn = () => false; const first = await fetchOHLCV('btc' as never, '1h', '60', 300); assert.ok(first.length > 100); assert.equal(isStandInSet(first), false, 'the first venue\'s answer is marked as a stand-in');
  ctl.binanceDown = true; const own = await fetchOHLCV('btc' as never, '1h', '60', 300); assert.ok(own.length > 100, 'the page\'s own Bybit fallback gave nothing'); assert.equal(isStandInSet(own), true, 'the page\'s own Bybit fallback is not marked'); ctl.binanceDown = false;
  const pepe = await fetchOHLCV('pepe' as never, '1h', '60', 300); assert.ok(pepe.length > 100, 'no candles for the Bybit-first coin'); assert.equal(isStandInSet(pepe), false, 'a Bybit-first coin\'s answer is marked as a stand-in');
  assert.equal(isStandInSet(null), false); assert.equal(isStandInSet([]), false);
});

/** the ribbon hook (useEMAStrategy) on 4h, mounted 10 minutes into the candle, ticked 1 s at a time for `span` seconds */
async function ribbon(standIn: (s: number) => boolean, span: number) {
  ctl.standIn = standIn; ctl.reads = []; ctl.reads1d = []; ctl.binanceDown = false; mock.timers.setTime(B + 600_000); ctl.t0 = Date.now();
  const h = mount(() => useEMAStrategy('btc', '4h', 0.0001, 0, DEFAULT_FILTER_PARAMS, NO_S, true, NO_O)); const seen: Array<{ at: number; verdict: string }> = [];
  try { for (let s = 0; s < span; s++) { mock.timers.tick(1000); await flush(); seen.push({ at: s + 1, verdict: String((h.current as { verdict?: string }).verdict) }); } } finally { h.unmount(); }
  return { reads: ctl.reads.slice(), reads1d: ctl.reads1d.slice(), seen };
}
const neverLoading = (seen: Array<{ at: number; verdict: string }>, what: string) => { const first = seen.findIndex((x) => x.verdict !== 'LOADING'); assert.ok(first >= 0 && seen[first].at <= 8, `${what}: the ribbon's signal was still loading after 8 s`); assert.deepEqual(seen.slice(first).filter((x) => x.verdict === 'LOADING' || x.verdict === 'undefined').slice(0, 3).map((x) => `at ${x.at} s: ${x.verdict}`), [], `${what}: the ribbon went back to loading`); };
test('W12a. the ribbon on 4h with a stand-in on every load: reads at 0, 45, 90 and 135 s, three re-reads per candle, the timeframe\'s set and the 1d set counted once, never loading', async () => {
  const r = await ribbon(() => true, 200);
  assert.equal(r.reads.length, 4, `the 4h set was read at ${r.reads.join(', ')} s (expected 0, 45, 90, 135)`); assert.ok(r.reads[0] <= 3 && near(r.reads[1] - r.reads[0], 45) && near(r.reads[2] - r.reads[1], 45) && near(r.reads[3] - r.reads[2], 45), `4h reads ${r.reads.join(', ')}`);
  assert.equal(r.reads1d.length, 4, `the 1d set was read at ${r.reads1d.join(', ')} s: both sets must be read by the same loads, once each`); neverLoading(r.seen, 'ribbon, stand-in every load');
});
test('W12b. the ribbon on 4h: the first venue refused once, healthy at 45 s: the marks are the first venue\'s from the 45 s load, not the next close; no further load; never loading', async () => {
  const r = await ribbon((s) => s < 20, 200);
  assert.equal(r.reads.length, 2, `the 4h set was read at ${r.reads.join(', ')} s (expected 0 and 45)`); assert.ok(r.reads[0] <= 3 && near(r.reads[1] - r.reads[0], 45), `4h reads ${r.reads.join(', ')}`); assert.equal(r.reads1d.length, 2, `1d reads ${r.reads1d.join(', ')}`); neverLoading(r.seen, 'ribbon, stand-in then first venue');
});
test('W12c. CONTROL: the ribbon on 4h with the first venue answering: one load, no re-read', async () => {
  const r = await ribbon(() => false, 200); assert.equal(r.reads.length, 1, `the 4h set was read at ${r.reads.join(', ')} s`); assert.equal(r.reads1d.length, 1); neverLoading(r.seen, 'ribbon, first venue');
});
after(() => { globalThis.fetch = realFetch; mock.timers.reset(); });
