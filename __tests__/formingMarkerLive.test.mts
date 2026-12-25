/* QA, the hollow ("forming") mark's input: liveCandleFor in lib/formingMarker.ts (PM, 25 Dec: no unit test named it). From its own header, written here as cells:
 *   F1  it takes ONLY the one bar after the last closed candle: the chart holds the rule's last closed candle and exactly one bar after it
 *   F2  null for another coin (prices far apart), for another timeframe (the bar before the last is not the closed set's last candle), for a stale set (the chart's newest closed bar is older than the rule's last candle), for two bars after the closed candle, and for a chart with fewer than two bars or a closed set with no candle
 *   F3  the right unit on a 1000x coin: the chart prices a 1000x contract in another unit; the bar is scaled by the power of ten that matches the shared candle (open, high, low and close), and the volume is carried over as it came (0 when missing)
 *   F4  the unit is judged on the shared candle only to 2 percent: a close that differs more is "another coin" even at the right power of ten
 * The expected values are written by hand from that description, not taken from the function. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveCandleFor } from '../lib/formingMarker.ts';   // the thing under test

const HOUR = 3_600_000, T = 1_900_000_000_000;
const closed = (n: number, close = 100) => Array.from({ length: n }, (_, i) => ({ time: T + i * HOUR, open: close, high: close + 1, low: close - 1, close, volume: 5 }));
const bar = (i: number, o: number, h: number, l: number, c: number, volume?: number) => ({ timestamp: T + i * HOUR, open: o, high: h, low: l, close: c, ...(volume === undefined ? {} : { volume }) });

test('F1. the ONE bar after the last closed candle is taken, as a candle at its own time', () => {
  const cs = closed(50); const last = 49;
  const live = liveCandleFor(cs, [bar(last - 1, 100, 101, 99, 100), bar(last, 100, 101, 99, 100), bar(last + 1, 100, 103, 98, 102, 7)]);
  assert.ok(live, 'the live bar was not taken'); assert.equal(live!.time, T + (last + 1) * HOUR); assert.deepEqual([live!.open, live!.high, live!.low, live!.close, live!.volume], [100, 103, 98, 102, 7]);
});
test('F2. nothing for another coin, another timeframe, a stale set, two bars after the closed candle, too few bars, or no closed candle', () => {
  const cs = closed(50); const last = 49; const good = [bar(last, 100, 101, 99, 100), bar(last + 1, 100, 102, 99, 101)];
  assert.ok(liveCandleFor(cs, good), 'CONTROL: the good set must give a candle');
  assert.equal(liveCandleFor(cs, [bar(last, 3000, 3010, 2990, 3000), bar(last + 1, 3000, 3020, 2990, 3005)]), null, 'another coin (a price thirty times higher)');
  assert.equal(liveCandleFor(cs, [{ ...bar(last, 100, 101, 99, 100), timestamp: T + last * HOUR + 15 * 60_000 }, { ...bar(last + 1, 100, 102, 99, 101), timestamp: T + last * HOUR + 30 * 60_000 }]), null, 'another timeframe (the shared bar is not the closed set\'s last candle)');
  assert.equal(liveCandleFor(cs, [bar(last - 2, 100, 101, 99, 100), bar(last - 1, 100, 101, 99, 100)]), null, 'a stale set (the chart ends before the rule\'s last closed candle)');
  assert.equal(liveCandleFor(cs, [bar(last, 100, 101, 99, 100), bar(last + 1, 100, 102, 99, 101), bar(last + 2, 101, 103, 100, 102)]), null, 'two bars after the closed candle');
  assert.equal(liveCandleFor(cs, [bar(last, 100, 101, 99, 100)]), null, 'fewer than two bars'); assert.equal(liveCandleFor(cs, []), null, 'no bars'); assert.equal(liveCandleFor([], good), null, 'no closed candle');
});
test('F3. a 1000x contract: the bar is scaled to the rule\'s unit (all four prices), the volume is carried over; a bar without volume gives 0', () => {
  const rule = closed(50, 1.2345);   // the rule's candles in contract units
  const chartShared = bar(49, 0.0012345, 0.0012445, 0.0012245, 0.0012345), chartLive = bar(50, 0.0012345, 0.0012545, 0.0012145, 0.0012445, 9);
  const live = liveCandleFor(rule, [chartShared, chartLive]); assert.ok(live, 'a 1000x contract gave no candle');
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  assert.ok(near(live!.open, 1.2345) && near(live!.high, 1.2545) && near(live!.low, 1.2145) && near(live!.close, 1.2445), `scaled prices wrong: ${JSON.stringify(live)}`); assert.equal(live!.volume, 9, 'the volume must come with the candle');
  assert.equal(liveCandleFor(rule, [chartShared, { ...chartLive, volume: undefined }])!.volume, 0, 'a bar with no volume must give 0, not NaN');
  const down = closed(50, 0.0012345), up = [bar(49, 1.2345, 1.2445, 1.2245, 1.2345), bar(50, 1.2345, 1.2545, 1.2145, 1.2445)];   // the other direction: the chart in the bigger unit
  const live2 = liveCandleFor(down, up); assert.ok(live2 && near(live2.close, 0.0012445), 'the reverse unit (chart 1000 times the rule) is scaled down');
});
test('F4. the shared candle must agree to 2 percent after the unit: 1.5 percent is the same coin, 3 percent is another', () => {
  const cs = closed(50); const last = 49;
  assert.ok(liveCandleFor(cs, [bar(last, 100, 102, 99, 101.5), bar(last + 1, 101.5, 102, 100, 101)]), '1.5 percent apart must still be accepted');
  assert.equal(liveCandleFor(cs, [bar(last, 100, 104, 99, 103), bar(last + 1, 103, 104, 102, 103)]), null, '3 percent apart must be refused');
});
