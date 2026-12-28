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

/* Signals sit at candle 600 and later so that the walk has more than 500 candles of history before the first one: the time of "Last signal" is given only when an opposite signal is found, or when 500 candles before the run's first signal were checked with none (PM, 28 Dec). */
const B = 820;
test('Sell, Sell, Buy shows Sell and Buy; the second Sell is not shown', async () => {
  const def = fake({ [B]: 'short', [B + 50]: 'short', [B + 100]: 'long' }), c = candles(B + 160);
  assert.equal(await isShown(def, c, raw(B, 'short'), opts), true, 'the first signal (none before it) is shown');
  assert.equal(await isShown(def, c, raw(B + 50, 'short'), opts), false, 'a Sell after a Sell is not shown');
  assert.equal(await isShown(def, c, raw(B + 100, 'long'), opts), true, 'a Buy after a Sell is shown');
});

test('what stands now, and since when: the first raw signal of the current run of that direction', async () => {
  const def = fake({ [B]: 'short', [B + 50]: 'short', [B + 100]: 'long' });
  assert.deepEqual(await lastShown(def, candles(B + 61), opts), { dir: 'short', ts: at(B) }, 'two Sells in a row: the Sell stands since the FIRST of them');
  assert.deepEqual(await lastShown(def, candles(B + 160), opts), { dir: 'long', ts: at(B + 100) });
  assert.equal(await lastShown(def, candles(B - 10), opts), null, 'no raw signal yet: nothing stands');
});

test('the same answer whether 600+ or 1,000 candles are loaded, and from a chart that starts later', async () => {
  const sig = { [B]: 'short', [B + 50]: 'short', [B + 100]: 'long' } as const;
  for (const n of [B + 160, 1000]) { const c = candles(n); const def = fake(sig);
    assert.equal(await isShown(def, c, raw(B + 50, 'short'), opts), false, `${n} candles: the repeat`);
    assert.equal(await isShown(def, c, raw(B + 100, 'long'), opts), true, `${n} candles: the turn`);
    assert.deepEqual(await lastShown(def, c.slice(0, B + 61), opts), { dir: 'short', ts: at(B) }, `${n} candles: what stands`); }
  const tail = candles(B + 160 - 60, 60); const defTail = fake(sig);   // a chart that starts 540 candles before the first Sell
  assert.equal(await isShown(defTail, tail, raw(B + 50, 'short'), opts), false, 'a chart that starts later: the repeat is still a repeat');
  assert.equal(await isShown(defTail, tail, raw(B + 100, 'long'), opts), true);
});

test('a previous signal 499 or 500 candles back makes it a repeat; 501 back it is shown', async () => {
  const c = candles(B + 700);
  for (const d of [499, 500]) assert.equal(await isShown(fake({ [B]: 'short', [B + d]: 'short' }), c, raw(B + d, 'short'), opts), false, `the previous Sell is ${d} candles back: it is in the last 500, a repeat`);
  assert.equal(await isShown(fake({ [B]: 'short', [B + 501]: 'short' }), c, raw(B + 501, 'short'), opts), true, '501 candles back: none in the last 500, so it is shown');
});

/* RE-ANCHORED 28 Dec (b47ac4e1b, PM's list): lastShown follows a run back through ALL the loaded candles, the same joining as the marks on the chart: a signal joins the run before it when the step between them is at most 500 candles (exactly 500 is a repeat), however long the run grows. The time is the run's first signal; it is still left out when the run reaches the start of the loaded candles (the run may have begun before them). */
test('"Last signal": the time of the run\'s first signal, followed back while each step is at most 500 candles; left out when the run reaches the start of the loaded candles', async () => {
  const near = fake({ [B]: 'short', [B + 200]: 'short' });
  assert.deepEqual(await lastShown(near, candles(B + 251), opts), { dir: 'short', ts: at(B) }, 'the run began 250 candles ago and 600 candles of history before it hold nothing: the time is given');
  const long = fake({ [B]: 'short', [B + 300]: 'short', [B + 600]: 'short' });
  assert.deepEqual(await lastShown(long, candles(B + 651), opts), { dir: 'short', ts: at(B) }, 'the run began 650 candles ago, every step is 300: it is ONE run and the time is its first signal');
  const edge = fake({ [B]: 'short', [B + 500]: 'short' });
  assert.deepEqual(await lastShown(edge, candles(B + 551), opts), { dir: 'short', ts: at(B) }, 'a step of exactly 500 candles is a repeat: one run');
  const apart = fake({ [B]: 'short', [B + 501]: 'short' });
  assert.deepEqual(await lastShown(apart, candles(B + 552), opts), { dir: 'short', ts: at(B + 501) }, 'a step of 501 candles is a new signal: the run began at the later one');
  /* THE OPPOSITE (PM): with the signals at 600 the window of 300 does not let the walk check 500 full candles before the run, so the data "ends" first and no time is right */
  const shallow = fake({ 600: 'short', 650: 'short' });
  assert.deepEqual(await lastShown(shallow, candles(711), opts), { dir: 'short', ts: null }, '600 candles of history, a window of 300: the walk cannot check a full 500 candles before the run: no time');
  const young = fake({ 300: 'short' });
  assert.deepEqual(await lastShown(young, candles(351), opts), { dir: 'short', ts: null }, 'the data ends 300 candles before the signal, so it is not decided whether the run began earlier: no time');
});

test('past marks: kept when the raw mark before it has the other direction or is more than 500 candles older; the first is always drawn', () => {
  const m = (i: number, dir: 'long' | 'short') => raw(i, dir);
  assert.deepEqual(alternateMarks([m(5, 'short'), m(4, 'short'), m(3, 'long'), m(2, 'short'), m(1, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => `${x.dir}${(x.ts - T0) / TF}`), ['short4', 'long3', 'short1'], 'Sell, Sell, Buy, Sell, Sell becomes Sell, Buy, Sell');
  assert.deepEqual(alternateMarks([m(2, 'short'), m(1, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => (x.ts - T0) / TF), [1], 'two Sells close together: only the first, which is always drawn');
  assert.deepEqual(alternateMarks([m(700, 'short'), m(100, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => (x.ts - T0) / TF), [700, 100], 'two Sells with MORE than 500 candles between them: both are correct on the chart (the box and the log show the later one too)');
  assert.deepEqual(alternateMarks([m(599, 'short'), m(100, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => (x.ts - T0) / TF), [100], '499 candles between: a repeat');
  assert.deepEqual(alternateMarks([m(600, 'short'), m(100, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => (x.ts - T0) / TF), [100], 'exactly 500 between: a repeat (the 500th candle is in the last 500)');
  assert.deepEqual(alternateMarks([m(601, 'short'), m(100, 'short')], (ts: number) => Math.round((ts - T0) / TF)).map((x) => (x.ts - T0) / TF), [601, 100], '501 between: both are drawn');
  assert.deepEqual(alternateMarks([], (ts: number) => Math.round((ts - T0) / TF)), []);
});

test('a repeated signal reaches every reader as a wait with nothing drawn for it', () => {
  const r = repeatedAsWait({ verdict: 'sell', signalTimestamp: at(150), signalDir: 'short', params: { entry: 1, stop: 2 }, overlay: { levels: [{ price: 1, role: 'confirm', fromTs: at(150), labelKey: 'STRAT_OV_ENTRY' }, { price: 2, role: 'invalid', fromTs: at(150), labelKey: 'STRAT_OV_STOP' }], zones: [], lines: [], marker: { ts: at(150), dir: 'short' } } } as never);
  assert.equal(r.verdict, 'wait'); assert.equal(r.overlay?.marker ?? null, null, 'no marker'); assert.equal(r.overlay?.levels.some((l) => l.labelKey === 'STRAT_OV_ENTRY' || l.labelKey === 'STRAT_OV_STOP'), false, 'no entry or stop');
});

/* UNKNOWN IS NOT "NO SIGNAL" (PM, 28 Dec): a walk back that meets a candle it cannot read (the detector throws, CVD without its taker data, a BTC-relative strategy without BTC candles) must not keep that as "no signal". First read: the strategy cannot be read at the earlier Sell's candle; second read, with the same cache of worked-out answers: it can, and the second read must find that Sell (so the later Sell is a repeat). */
test('a candle that could not be read is not remembered as "no signal"', async () => {
  const signals: Record<number, 'long' | 'short'> = { 500: 'short', 550: 'short' }; let broken = true;   /* a later Sell at 150 is a repeat of the one at 100 */
  const base = fake(signals) as unknown as { id: string; minCandles: number; detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => unknown };
  const def = { ...base, detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => { const i = Math.round((c[c.length - 1].time - T0) / TF); if (broken && i === 500) throw new Error('no taker data for this candle'); return base.detect(c, x); } } as never;
  const cache = new Map<number, RawSignal | null>(); const c = candles(660); const o = { ...opts, cache };
  assert.equal(await isShown(def, c, raw(550, 'short'), o), true, 'the first read: the walk meets a candle it cannot read, which counts like the end of the data (PM): the signal is shown, not held back');
  broken = false;
  assert.equal(await isShown(def, c, raw(550, 'short'), o), false, 'the second read, with the data there, finds the earlier Sell: the later Sell is a repeat');
});

/* THE WALK'S PROGRESS SURVIVES (PM, 28 Dec): a walk cut by time goes on where it stopped on the next run, it does not start again. Run 1 is cut after 40 cut-offs were read; run 2 (same strategy, same candles, the same options) must read only cut-offs that run 1 did not. */
test('a walk that was cut goes on where it stopped: no cut-off is read twice across the two runs', async () => {
  const reads = new Map<number, number>(); const base = fake({ 700: 'short', 850: 'short' }) as unknown as { id: string; minCandles: number; detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => unknown };
  const def = { ...base, id: 'fake-progress', detect: (c: ReadonlyArray<{ time: number }>, x?: unknown) => { const i = Math.round((c[c.length - 1].time - T0) / TF); reads.set(i, (reads.get(i) ?? 0) + 1); return base.detect(c, x); } } as never;
  const kept = new Map<number, RawSignal | null>(); const c = candles(1000); let n = 0; const cut = { ...opts, cache: kept, isCancelled: () => n++ >= 40, sliceMs: 0 };
  await isShown(def, c, raw(850, 'short'), cut);                                  // cut by time after about 40 cut-offs
  const first = new Map(reads);
  await isShown(def, c, raw(850, 'short'), { ...opts, cache: kept, sliceMs: 0 });             // the next run
  const twice = [...reads.entries()].filter(([i, k]) => k > 1 && first.has(i));
  assert.equal(twice.length, 0, `the second run read ${twice.length} cut-offs again that the first run had already read`);
});
