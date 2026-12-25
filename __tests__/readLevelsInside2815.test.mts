/* QA: PR #2815 (#1651 owner item 27), the AI read's levels stay inside the chart. The REAL candleRange / levelsInside run; the route's use of them is read from its source.
 *   W1 the range is the lowest low and highest high of the CLOSED candles; the forming candle does not widen it; no candles, no range
 *   W2 a level below the low or above the high is dropped, the edges are kept, order and other fields untouched; with no range nothing is dropped
 *   W3 the route drops them from the answer after every other check, records which, and leaves an unread range (failed fetch) alone */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { candleRange, levelsInside, readLevels } from '../lib/readLevels.ts';
import { arenaPriceUnit } from '../lib/coins.ts';
import { EMA_SIGNAL_TFS } from '../lib/ribbonCandles.ts';
import { TF_MS } from '../lib/candles.ts';
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;

const H = 3_600_000, T0 = Date.UTC(2026, 0, 1);
const c = (i: number, low: number, high: number) => ({ time: T0 + i * H, open: low, high, low, close: high, volume: 1 });
const NOW = T0 + 3 * H + H / 2;   // candles 0..2 are closed, 3 is forming

test('W1. the range is from closed candles only', () => {
  const candles = [c(0, 95, 105), c(1, 90, 100), c(2, 99, 110), c(3, 10, 900)];
  assert.deepEqual(candleRange(candles, H, NOW), { low: 90, high: 110 });
  assert.equal(candleRange([], H, NOW), null); assert.equal(candleRange([c(3, 10, 900)], H, NOW), null, 'only a forming candle');
  assert.equal(candleRange(candles, 0, NOW), null);
  assert.deepEqual(candleRange([c(0, 0, 105), c(1, NaN, 500), c(2, 99, 101)], H, NOW), { low: 99, high: 101 }, 'a zero or unreadable bar is not part of the range');
});

test('W2. outside is dropped, the edges are kept, no range drops nothing', () => {
  const levels = [89.99, 90, 100, 110, 110.01, 5000].map((price, i) => ({ price, label: `L${i}`, type: 'support' }));
  assert.deepEqual(levelsInside(levels, { low: 90, high: 110 }), levels.slice(1, 4));
  assert.deepEqual(levelsInside(levels, null), levels); assert.notEqual(levelsInside(levels, null), levels, 'a copy, not the caller\'s array');
  assert.deepEqual(levelsInside([{ price: NaN }], { low: 90, high: 110 }), []);
});

test('W3. the route filters the answer after its other checks and says what it dropped', async () => {
  const s = readFileSync(new URL('../app/api/grok/route.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  /* RE-ANCHORED for #3587 (T3): the levels and the range are judged in the price the chart and the model's read are in (a 1000x contract's own price), not per token. The stretch is CUT OUT of the route and run: fetchRibbonCandles answers per-token candles (what the
     exchange helper gives), the rest is the real code. A name the stretch uses that is not injected here stops the cell with CONTROL re-point. */
  const a = s.indexOf('let levels: ReturnType<typeof readLevels> = null;'), z = s.indexOf('catch { levels = null; range = null; }', a); assert.ok(a > 0 && z > a, 'CONTROL re-point: the levels stretch was not found');
  const run = new Function(`${stripTypeScriptTypes(`async function _t(coin, tf, EMA_SIGNAL_TFS, TF_MS, fetchRibbonCandles, readLevels, candleRange, arenaPriceUnit, Date) {${s.slice(a, z)}catch { levels = null; range = null; }\n  }\nreturn { levels, range };}`)}\nreturn _t;`)() as (...v: unknown[]) => Promise<{ levels: { close: number; above: number | null; below: number | null } | null; range: { low: number; high: number } | null }>;
  const perToken = (px: number) => async () => Array.from({ length: 400 }, (_, i) => { const t = Math.floor(Date.now() / H) * H - (400 - i) * H; const c = px * (1 + 0.02 * Math.sin(i / 9)); return { time: t, open: c, high: c * 1.004, low: c * 0.996, close: c, volume: 10 }; });
  const go = async (coin: string, px: number | 'throws') => { try { return await run(coin, '1h', EMA_SIGNAL_TFS, TF_MS, px === 'throws' ? async () => { throw new Error('down'); } : perToken(px), readLevels, candleRange, arenaPriceUnit, Date); } catch (e) { if (e instanceof ReferenceError) assert.fail(`CONTROL re-point: ${e.message}`); throw e; } };
  for (const [coin, tokenPx] of [['btc', 71_000], ['pepe', 0.0000038], ['sats', 0.000042]] as const) {
    const unit = arenaPriceUnit(coin); const r = await go(coin, tokenPx);
    const chartLast = tokenPx * unit * (1 + 0.02 * Math.sin(398 / 9));            // the last closed candle in the chart's price
    assert.ok(r.range && r.levels, `${coin}: the levels stretch gave nothing`);
    assert.ok(Math.abs(r.levels!.close - chartLast) / chartLast < 0.05, `${coin}: the last close the levels are judged on is ${r.levels!.close}, the chart's price is about ${chartLast.toPrecision(5)}`);
    assert.equal(levelsInside([{ price: chartLast * 0.99 }, { price: chartLast * 1.01 }], r.range).length, 2, `${coin}: a read's own levels 1 % either side of the chart's close were dropped as outside the range ${r.range!.low.toPrecision(5)} to ${r.range!.high.toPrecision(5)}`);
    for (const v of [r.levels!.above, r.levels!.below]) assert.ok(v == null || (v >= r.range!.low && v <= r.range!.high), `${coin}: a fixed level (${v}) lies outside the chart's range`);
  }
  const failed = await go('pepe', 'throws'); assert.deepEqual([failed.levels, failed.range], [null, null], 'a failed fetch must leave levels and range unread');
  const at = s.indexOf('const inside = levelsInside(result.levels ?? [], range);');
  assert.ok(at > s.lastIndexOf('if (restated)') && at < s.indexOf('return NextResponse.json({ result, usage });'), 'the filter is not between the checks and the answer');
  assert.match(s.slice(at), /if \(inside\.length !== \(result\.levels \?\? \[\]\)\.length\) \{\s*\(result\.checks \?\?= \[\]\)\.push\(`level dropped: outside the candles' range \(\$\{[\s\S]{0,200}result\.levels = inside;/);
});
