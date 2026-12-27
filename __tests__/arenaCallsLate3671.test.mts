/* QA, #3671 rows 239 and 240 (Arena: skip late calls; no call with its stop on its entry). Pure cells; nothing is sent, nothing is fetched. Every candle is hand-built and every expected answer is worked out here from the rule's words, never read back from the code.
 *   L1  a slow climb whose 12-candle move is well under 3 ATR but whose 50-candle run is 5 ATR, closing in the top tenth: late (and isChased says so); the Sell on the same candles is not late
 *   L2  a pullback out of the top tenth: not late
 *   L3  history: the 50 candles need the ATR of the candle before them (index 14 or later): at 64 candles late, at 63 not
 *   L4  the Sell mirror: a long fall closing in the bottom tenth, and its pullback
 *   L5  the boundaries: exactly 4 ATR is late, a hair under is not; exactly in the outer tenth is late, a hair outside is not (Buy and Sell)
 *   L6  only the signal candle and earlier candles are read: changing or cutting everything after never changes the answer
 *   L7  the ATR is the one BEFORE the 50 candles, so a run cannot inflate its own yardstick (a control shows the in-window ATR would have said "not late")
 *   L8  an infinite limit turns the rule off with the 12-candle rule; with a limit it is chased; every registry strategy answers a late call as the same wait (marker off, trade levels off)
 *   G1  (row 240) a Buy whose stop equals (or is past) its entry is a wait with stopAtEntry and the reason key STRAT_WAIT_STOP_AT_ENTRY, marker and trade levels off; one tick below is a call; the Sell mirrors it; the entry is params.entry or else the signal candle's close; the stop is params.stop or else params.inv
 *   G2  the order: a chased call stays "chased" (its own reason) even when its stop is also on the entry; no stop in the params is no stop-at-entry
 * NOT here (needs the live page): the call box words, the marks on the chart: browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isLateMove, isChased, chaseMoveAtr, LATE_WINDOW, LATE_OUTER, LATE_RUN_ATR } from '../lib/chaseGuard.ts';
import { chaseChecked, withChaseGuard } from '../lib/strategies/chaseGate.ts';
import { STRATEGIES } from '../lib/strategies/index.ts';
import type { OHLCV } from '../lib/strategyCore.ts';
import type { StrategyDef, StrategyResult } from '../lib/strategies/types.ts';

const T0 = 1_700_000_000_000, TF = 3_600_000;
const bar = (i: number, open: number, high: number, low: number, close: number): OHLCV => ({ time: T0 + i * TF, open, high, low, close, volume: 1 });
/** n flat candles: every true range is exactly 2, so ATR(14) is exactly 2 */
const flat = (n: number): OHLCV[] => Array.from({ length: n }, (_, i) => bar(i, 100, 101, 99, 100));
/** a slow climb (or fall) of `step` per candle after `nFlat` flat candles: each candle's range is 2, so the ATR stays exactly 2 */
function climb(nFlat: number, n: number, step: number): OHLCV[] {
  const out = flat(nFlat);
  for (let k = 1; k <= n; k++) { const close = 100 + step * k; out.push(bar(nFlat + k - 1, close - step, close + 1, close - 1, close)); }
  return out;
}
const WILDER = (c: OHLCV[], at: number): number => {
  const tr = (i: number) => (i === 0 ? c[0].high - c[0].low : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)));
  let a = 0; for (let i = 0; i < 14; i++) a += tr(i); a /= 14; for (let i = 14; i <= at; i++) a = (a * 13 + tr(i)) / 14; return a;
};

test('L0. the numbers of the rule: 50 candles, the outer tenth, 4 ATR (a change to any of them is a decision, not a refactor)', () => {
  assert.equal(LATE_WINDOW, 50); assert.equal(LATE_OUTER, 0.1); assert.equal(LATE_RUN_ATR, 4);
});

test('L1. a slow climb closing at the top of a 5 ATR run is late; its 12-candle move is under 3 ATR; the Sell on the same candles is not late', () => {
  const c = climb(30, 50, 0.2); const i = c.length - 1;     // closes 100.2 ... 110, ATR exactly 2 before the window
  assert.equal(WILDER(c, 29), 2, 'the ATR before the window');
  assert.equal(isLateMove(c, i, 'long'), true, 'the Buy at the top of the climb is late');
  const m = chaseMoveAtr(c, i, 'long'); assert.ok(m != null && m < 3, `the 12-candle rule alone does not skip it (${m} ATR): this is exactly what the new rule is for`);
  assert.equal(isChased(c, i, 'long', 3), true, 'isChased now says chased'); assert.equal(isLateMove(c, i, 'short'), false, 'a Sell at the top of a climb is not late');
  assert.equal(isChased(c, i, 'short', 3), false);
});

test('L2. a pullback out of the top tenth is not late', () => {
  const c = climb(30, 50, 0.2); c[c.length - 1] = bar(79, 108, 108.3, 106.5, 107);   // closes 3 points under the high of the run, well outside the top tenth
  assert.equal(isLateMove(c, 79, 'long'), false);
  const d = climb(30, 50, 0.2).slice(0, 70); assert.equal(isLateMove(d, 69, 'long'), true, 'a candle on the way up is late too (the same rule at every candle)'); d[69] = bar(69, 105, 105.2, 103, 104);
  assert.equal(isLateMove(d, 69, 'long'), false, 'closing back down out of the tenth: not late');
});

test('L3. history: the ATR is taken at the candle before the 50, so index 64 is the first that can be late, and fewer than 64 candles never are', () => {
  const c65 = climb(15, 50, 0.2); assert.equal(c65.length, 65);
  assert.equal(isLateMove(c65, 64, 'long'), true, '65 candles: the ATR of candle 14 exists');
  const c64 = c65.slice(0, 64); assert.equal(isLateMove(c64, 63, 'long'), false, '64 candles: the candle before the window is index 13, no ATR(14) yet: the call is kept');
  for (const n of [1, 10, 20, 40, 63]) assert.equal(isLateMove(c65.slice(0, n), n - 1, 'long'), false, `${n} candles`);
  assert.equal(isLateMove(c65, 99, 'long'), false, 'an index past the data is not late'); assert.equal(isLateMove(c65, -1, 'long'), false);
});

test('L4. the Sell mirror: a long fall closing in the bottom tenth is late; the pullback is not; a Buy on it is not', () => {
  const c = climb(30, 50, -0.2); const i = c.length - 1;
  assert.equal(isLateMove(c, i, 'short'), true); assert.equal(isLateMove(c, i, 'long'), false); assert.equal(isChased(c, i, 'short', 3), true);
  const m = chaseMoveAtr(c, i, 'short'); assert.ok(m != null && m < 3, `12-candle rule alone: ${m}`);
  c[i] = bar(79, 92, 93.5, 91.9, 93); assert.equal(isLateMove(c, i, 'short'), false, 'closing back up out of the bottom tenth');
});

test('L5. the boundaries, Buy and Sell: exactly 4 ATR is late, a hair under is not; exactly in the outer tenth is late, a hair outside is not', () => {
  /* 69 flat candles (high 101, low 99, ATR 2) and a signal candle 69; the window's low is 99 */
  const buy = (close: number, high = close) => { const c = flat(70); c[69] = bar(69, 105, high, 105, close); return c; };
  assert.equal(isLateMove(buy(107), 69, 'long'), true, 'range 8, (107-99)/2 = exactly 4 ATR, close at the top');
  assert.equal(isLateMove(buy(106.99), 69, 'long'), false, 'a hair under 4 ATR');
  assert.equal(isLateMove(buy(108.95, 110), 69, 'long'), true, 'close inside the top tenth of a range of 11 (threshold 108.9)');
  assert.equal(isLateMove(buy(108.85, 110), 69, 'long'), false, 'a hair outside the top tenth');
  const sell = (close: number, low = close) => { const c = flat(70); c[69] = bar(69, 95, 95, low, close); return c; };
  assert.equal(isLateMove(sell(93), 69, 'short'), true, 'range 8, (101-93)/2 = exactly 4 ATR'); assert.equal(isLateMove(sell(93.01), 69, 'short'), false, 'a hair under 4 ATR');
  assert.equal(isLateMove(sell(91.05, 90), 69, 'short'), true, 'inside the bottom tenth of a range of 11 (threshold 91.1)'); assert.equal(isLateMove(sell(91.15, 90), 69, 'short'), false, 'a hair outside');
  assert.equal(isLateMove(flat(70), 69, 'long'), false, 'a flat series is never late'); assert.equal(isLateMove(flat(70), 69, 'short'), false);
});

test('L6. no later data: changing or cutting every candle after the signal never changes the answer', () => {
  const c = climb(30, 50, 0.2); const longer = [...c, ...climb(0, 30, 0.2).map((x, k) => bar(80 + k, 90, 400 + k * 5, 1, 250 + k * 7))];
  for (const i of [60, 70, 75, 79]) for (const dir of ['long', 'short'] as const) {
    const base = isLateMove(c, i, dir); assert.equal(isLateMove(longer, i, dir), base, `index ${i} ${dir}: later candles changed the answer`); assert.equal(isLateMove(c.slice(0, i + 1), i, dir), base, `index ${i} ${dir}: cutting the data changed the answer`);
  }
});

test('L7. the ATR is the one taken BEFORE the 50 candles: a run cannot inflate its own yardstick (the control shows the in-window ATR would have said "not late")', () => {
  const c = flat(30); for (let k = 1; k <= 49; k++) { const close = 100 + 0.2 * k; c.push(bar(29 + k, close - 0.2, close + 2, close - 2, close)); } c.push(bar(79, 110.2, 112, 109, 112));
  const i = 79; assert.equal(WILDER(c, 29), 2); const inWindow = WILDER(c, i); assert.ok(inWindow > 3.4, `the candles of the window are wide (ATR over them ${inWindow})`);
  let lo = Infinity; for (let j = 30; j <= i; j++) lo = Math.min(lo, c[j].low);
  assert.ok((112 - lo) / inWindow < 4, 'CONTROL: with the in-window ATR the run would be under 4 ATR');
  assert.equal(isLateMove(c, i, 'long'), true, 'the rule uses the ATR before the window (2): (112 - 98.2) / 2 = 6.9 ATR');
});

test('L8. an infinite limit turns it off; with a limit it is chased; every strategy in the registry answers a late call as the same wait (marker off, trade levels off)', () => {
  const c = climb(30, 50, 0.2); const i = c.length - 1;
  assert.equal(isChased(c, i, 'long', Infinity), false, 'the old marks (limit Infinity) carry no late rule'); assert.equal(isChased(c, i, 'long', 3), true); assert.equal(isChased(c, i, 'long', 4), true, 'the late rule has its own fixed 4 ATR, whatever the strategy limit');
  const call = (id: string): StrategyResult => ({ verdict: 'buy', signalTimestamp: c[i].time, signalDir: 'long', params: { stop: 108, x: 1 }, overlay: { levels: [{ price: 110, role: 'confirm', fromTs: 0, labelKey: 'STRAT_OV_ENTRY' as never }, { price: 108, role: 'invalid', fromTs: 0, labelKey: 'STRAT_OV_STOP' as never }], zones: [], lines: [], marker: { ts: c[i].time, dir: 'long' } } as never });
  for (const s of STRATEGIES) {
    const r = chaseChecked({ id: s.id }, call(s.id), c); assert.equal(r.verdict, 'wait', `${s.id}: a late call becomes a wait`); assert.equal(r.params.chased, true, `${s.id}: with the existing chased reason`);
    assert.equal(r.overlay?.marker ?? null, null, `${s.id}: no marker`); assert.ok(!(r.overlay?.levels ?? []).some((l) => l.labelKey === 'STRAT_OV_ENTRY' || l.labelKey === 'STRAT_OV_STOP'), `${s.id}: no trade levels`);
    assert.equal(r.signalTimestamp, null); assert.equal(r.signalDir, null);
  }
});

/* ───────────── row 240: no call with its stop on its entry ───────────── */
const call = (dir: 'long' | 'short', i: number, params: Record<string, number | boolean>): StrategyResult => ({ verdict: dir === 'long' ? 'buy' : 'sell', signalTimestamp: T0 + i * TF, signalDir: dir, params, overlay: { levels: [{ price: 100, role: 'confirm', fromTs: 0, labelKey: 'STRAT_OV_ENTRY' as never }, { price: 98, role: 'invalid', fromTs: 0, labelKey: 'STRAT_OV_STOP' as never }, { price: 104, role: 'confirm', fromTs: 0, labelKey: 'STRAT_OV_TARGET' as never }, { price: 95, role: 'watch', fromTs: 0, labelKey: 'STRAT_OV_CHANNEL_BOTTOM' as never }], zones: [], lines: [], marker: { ts: T0 + i * TF, dir } } as never });

test('G1. a Buy whose stop sits at or past its entry is a wait with its own reason; one tick below the entry is a call; the Sell mirrors it', () => {
  const c = flat(60);                                        // the signal candle 40 closes at 100
  for (const [dir, stopAt, stopOk] of [['long', 100, 99.99], ['short', 100, 100.01]] as const) {
    for (const [name, params] of [['params.stop', { stop: stopAt }], ['params.inv', { inv: stopAt }]] as const) {
      const r = chaseChecked({ id: 'ema_stack' }, call(dir, 40, params), c); assert.equal(r.verdict, 'wait', `${dir} ${name} equal to the entry`); assert.equal(r.params.stopAtEntry, true); assert.equal(r.params.chased, undefined, 'not a chased call');
      assert.equal(r.overlay?.marker ?? null, null, 'no marker'); assert.ok(!(r.overlay?.levels ?? []).some((l) => ['STRAT_OV_ENTRY', 'STRAT_OV_STOP', 'STRAT_OV_TARGET'].includes(l.labelKey as string)), 'no entry, stop or target line'); assert.deepEqual((r.overlay?.levels ?? []).map((l) => l.labelKey), ['STRAT_OV_CHANNEL_BOTTOM'], 'what was being watched stays');
      const ok = chaseChecked({ id: 'ema_stack' }, call(dir, 40, name === 'params.stop' ? { stop: stopOk } : { inv: stopOk }), c); assert.equal(ok.verdict, dir === 'long' ? 'buy' : 'sell', `${dir} ${name} one tick away is a call`); assert.equal(ok.params.stopAtEntry, undefined);
    }
    const past = chaseChecked({ id: 'ema_stack' }, call(dir, 40, { stop: dir === 'long' ? 101 : 99 }), c); assert.equal(past.verdict, 'wait', `${dir}: a stop PAST the entry is no trade either`); assert.equal(past.params.stopAtEntry, true);
  }
  /* the entry is params.entry when the strategy names one, else the signal candle's close */
  assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 40, { stop: 100, entry: 101 }), c).verdict, 'buy', 'the stated entry 101 is above the stop 100: a call'); assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 40, { stop: 101, entry: 101 }), c).verdict, 'wait');
  /* the key: through the registry's own wrapper */
  const def = withChaseGuard({ id: 'ema_stack', detect: () => call('long', 40, { stop: 100 }), reasonKeyFor: () => null } as unknown as StrategyDef); const r = def.detect(c, {} as never);
  assert.equal(r.verdict, 'wait'); assert.equal(def.reasonKeyFor?.(r), 'STRAT_WAIT_STOP_AT_ENTRY');
  for (const s of STRATEGIES) assert.equal(chaseChecked({ id: s.id }, call('long', 40, { stop: 100 }), c).params.stopAtEntry, true, `${s.id}: every strategy goes through the same gate`);
});

test('G2. the order and the edges: a chased call keeps its own reason; no stop in the params, or a signal candle not in the data, is not a stop at the entry', () => {
  const chased = flat(60); chased[35] = bar(35, 100, 101, 90, 100);                // a 5 ATR run into candle 40
  const r = chaseChecked({ id: 'ema_stack' }, call('long', 40, { stop: 100 }), chased); assert.equal(r.params.chased, true, 'chased first'); assert.equal(r.params.stopAtEntry, undefined);
  const def = withChaseGuard({ id: 'ema_stack', detect: () => call('long', 40, { stop: 100 }), reasonKeyFor: () => null } as unknown as StrategyDef); assert.equal(def.reasonKeyFor?.(def.detect(chased, {} as never)), 'STRAT_WAIT_CHASED');
  const c = flat(60); assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 40, { x: 1 }), c).verdict, 'buy', 'no stop given: nothing to compare'); assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 40, { stop: 'abc' } as never), c).verdict, 'buy', 'a stop that is not a number is not compared'); assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 40, { stop: Number.NaN }), c).verdict, 'buy');
  assert.equal(chaseChecked({ id: 'ema_stack' }, call('long', 90, { stop: 100 }), c).verdict, 'buy', 'a signal candle that is not among the candles: no entry to compare, the call stays');
  assert.equal(chaseChecked({ id: 'ema_stack' }, { verdict: 'wait', signalTimestamp: null, signalDir: null, params: { stop: 100 } } as StrategyResult, c).verdict, 'wait');
});
