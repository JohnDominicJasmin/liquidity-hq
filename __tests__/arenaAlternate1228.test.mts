/* BUY AND SELL ALTERNATE (QA, 28 Dec; from PM's words): "a signal is shown when the previous raw signal of that strategy, coin and timeframe had the other direction, or when there was none in the last 500 candles"; "the same answer for the same candle whatever number of candles the chart loaded"; "in the loaded range only the first raw signal can be undecided, and it is drawn; from there marks alternate"; the box says which signal stands and since when, and leaves the time out when the run started more than 500 candles ago.
 * A FAKE STRATEGY gives the raw signals exactly where each case says (raw = what the strategy would show without alternation), so the cases do not depend on any real detector. The test calls the alternation's own functions (the page, the fire log and the AI read use the same ones). Candle distances 499 and 501 are asserted; exactly 500 is not (the words do not settle whether the candle 500 back is "in the last 500"). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isShown, lastShown, alternateMarks, repeatedAsWait, type RawSignal } from '../lib/strategyAlternate.ts';

const T0 = 1_760_000_000_000, TF = 900_000;
const candles = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ time: T0 + (from + i) * TF, open: 100, high: 101, low: 99, close: 100, volume: 1 }));
const at = (i: number) => T0 + i * TF;
/** a strategy that answers a raw signal exactly on the candles listed (absolute index -> direction) */
function fake(signals: Record<number, 'long' | 'short'>) {
  return { id: 'fake', minCandles: 30, detect: (c: ReadonlyArray<{ time: number }>) => { const t = c[c.length - 1].time, i = Math.round((t - T0) / TF), d = signals[i]; return d ? { verdict: d === 'long' ? 'buy' : 'sell', signalTimestamp: t, signalDir: d, params: {} } : { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {} }; } } as never;
}
const opts = { window: 300, ctxAt: () => ({ coin: 'btc', tf: '15m', tfMs: TF }) as never };
const raw = (i: number, dir: 'long' | 'short'): RawSignal => ({ ts: at(i), dir });

test('Sell, Sell, Buy shows Sell and Buy; the second Sell is not shown', async () => {
  const def = fake({ 100: 'short', 150: 'short', 200: 'long' }), c = candles(260);
  assert.equal(await isShown(def, c, raw(100, 'short'), opts), true, 'the first signal (none before it) is shown');
  assert.equal(await isShown(def, c, raw(150, 'short'), opts), false, 'a Sell after a Sell is not shown');
  assert.equal(await isShown(def, c, raw(200, 'long'), opts), true, 'a Buy after a Sell is shown');
});

test('what stands now, and since when: the first raw signal of the current run of that direction', async () => {
  const def = fake({ 100: 'short', 150: 'short', 200: 'long' });
  assert.deepEqual(await lastShown(def, candles(161), opts), { dir: 'short', ts: at(100) }, 'two Sells in a row: the Sell stands since the FIRST of them');
  assert.deepEqual(await lastShown(def, candles(260), opts), { dir: 'long', ts: at(200) });
  assert.equal(await lastShown(def, candles(90), opts), null, 'no raw signal yet: nothing stands');
});

test('the same answer whether 300 or 1,000 candles are loaded', async () => {
  const sig = { 100: 'short', 150: 'short', 200: 'long' } as const;
  const small = candles(300), big = candles(1000);   // the same candles from the same start; more of them
  for (const n of [300, 1000]) { const c = n === 300 ? small : big; const def = fake(sig);
    assert.equal(await isShown(def, c, raw(150, 'short'), opts), false, `${n} candles: the repeat`);
    assert.equal(await isShown(def, c, raw(200, 'long'), opts), true, `${n} candles: the turn`);
    assert.deepEqual(await lastShown(def, c.slice(0, 161), opts), { dir: 'short', ts: at(100) }, `${n} candles: what stands`); }
  // the same signals seen from a chart that loaded only the last stretch (older candles absent): the same answers at the same candles
  const tail = candles(260 - 60, 60);   /* starts 40 candles before the first Sell, enough for the strategy to read */ const defTail = fake(sig);
  assert.equal(await isShown(defTail, tail, raw(150, 'short'), opts), false, 'a chart that starts later: the repeat is still a repeat');
  assert.equal(await isShown(defTail, tail, raw(200, 'long'), opts), true);
});

test('no other raw signal in the last 500 candles: the signal is shown; just inside 500 it is a repeat', async () => {
  const def499 = fake({ 100: 'short', 599: 'short' }), c499 = candles(620);
  assert.equal(await isShown(def499, c499, raw(599, 'short'), opts), false, 'the previous Sell is 499 candles back: a repeat');
  const def501 = fake({ 100: 'short', 601: 'short' }), c501 = candles(620);
  assert.equal(await isShown(def501, c501, raw(601, 'short'), opts), true, 'the previous Sell is 501 candles back: none in the last 500, so it is shown');
});

test('the time of "Last signal" is left out (null) when the run started more than 500 candles ago, and kept when it did not', async () => {
  const long = fake({ 100: 'short', 400: 'short', 700: 'short' });   // each Sell within 300 of the one before: one run that began 600 candles back
  assert.deepEqual(await lastShown(long, candles(751), opts), { dir: 'short', ts: null }, 'the run started 600 candles ago: no time rather than a wrong one');
  const near = fake({ 500: 'short', 700: 'short' });                  // the run began 250 candles back
  assert.deepEqual(await lastShown(near, candles(751), opts), { dir: 'short', ts: at(500) }, 'the run began inside 500: its first signal is the time');
});

test('past marks alternate; in the loaded range the first raw signal is always drawn', () => {
  const marks = [raw(5, 'short'), raw(4, 'short'), raw(3, 'long'), raw(2, 'short'), raw(1, 'short')];   // newest first
  assert.deepEqual(alternateMarks(marks).map((m) => `${m.dir}${(m.ts - T0) / TF}`), ['short4', 'long3', 'short1'], 'Sell, Sell, Buy, Sell, Sell becomes Sell, Buy, Sell');
  assert.deepEqual(alternateMarks([raw(2, 'short'), raw(1, 'short')]).map((m) => (m.ts - T0) / TF), [1], 'two Sells: only the first, which is always drawn');
  assert.deepEqual(alternateMarks([]), []);
});

test('a repeated signal reaches every reader as a wait with nothing drawn for it', () => {
  const r = repeatedAsWait({ verdict: 'sell', signalTimestamp: at(150), signalDir: 'short', params: { entry: 1, stop: 2 }, overlay: { levels: [{ price: 1, role: 'confirm', fromTs: at(150), labelKey: 'STRAT_OV_ENTRY' }, { price: 2, role: 'invalid', fromTs: at(150), labelKey: 'STRAT_OV_STOP' }], zones: [], lines: [], marker: { ts: at(150), dir: 'short' } } } as never);
  assert.equal(r.verdict, 'wait'); assert.equal(r.overlay?.marker ?? null, null, 'no marker'); assert.equal(r.overlay?.levels.some((l) => l.labelKey === 'STRAT_OV_ENTRY' || l.labelKey === 'STRAT_OV_STOP'), false, 'no entry or stop');
});

/* UNKNOWN IS NOT "NO SIGNAL" (PM, 28 Dec): a walk back that meets a candle it cannot read (the detector throws, CVD without its taker data, a BTC-relative strategy without BTC candles) must not keep that as "no signal". First read: the strategy cannot be read at the earlier Sell's candle; second read, with the same cache of worked-out answers: it can, and the second read must find that Sell (so the later Sell is a repeat). */
test('a candle that could not be read is not remembered as "no signal"', async () => {
  const signals: Record<number, 'long' | 'short'> = { 100: 'short', 150: 'short' }; let broken = true;
  const base = fake(signals) as unknown as { id: string; minCandles: number; detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => unknown };
  const def = { ...base, detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => { const i = Math.round((c[c.length - 1].time - T0) / TF); if (broken && i === 100) throw new Error('no taker data for this candle'); return base.detect(c, x); } } as never;
  const cache = new Map<number, RawSignal | null>(); const c = candles(260); const o = { ...opts, cache };
  await isShown(def, c, raw(150, 'short'), o);                                   // the first read: undecided (what it answers is for the Dev's design to say; it must not poison the cache)
  broken = false;
  assert.equal(await isShown(def, c, raw(150, 'short'), o), false, 'the second read, with the data there, finds the earlier Sell: the later Sell is a repeat');
});

/* THE WALK'S PROGRESS SURVIVES (PM, 28 Dec): a walk cut by time goes on where it stopped on the next run, it does not start again. Run 1 is cut after 40 cut-offs were read; run 2 (same strategy, same candles, the same options) must read only cut-offs that run 1 did not. */
test('a walk that was cut goes on where it stopped: no cut-off is read twice across the two runs', async () => {
  const reads = new Map<number, number>(); const base = fake({ 100: 'short', 250: 'short' }) as unknown as { id: string; minCandles: number; detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => unknown };
  const def = { ...base, id: 'fake-progress', detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => { const i = Math.round((c[c.length - 1].time - T0) / TF); reads.set(i, (reads.get(i) ?? 0) + 1); return base.detect(c, x); } } as never;
  const c = candles(400); let n = 0; const cut = { ...opts, isCancelled: () => n++ >= 40, sliceMs: 0 };
  await isShown(def, c, raw(250, 'short'), cut);                                  // cut by time after about 40 cut-offs
  const first = new Map(reads);
  await isShown(def, c, raw(250, 'short'), { ...opts, sliceMs: 0 });             // the next run
  const twice = [...reads.entries()].filter(([i, k]) => k > 1 && first.has(i));
  assert.equal(twice.length, 0, `the second run read ${twice.length} cut-offs again that the first run had already read`);
});
