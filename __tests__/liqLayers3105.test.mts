/* QA: PR #3105, owner bug: the Arena liquidation layer follows the timeframe. These run the real pure functions the chart calls.
 * WHAT THIS CANNOT PROVE: the drawn chart (see QA's runner pictures on the PR), or the database function against real rows. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { liqProfile, buildLiqLevels, placeLiqLabels, LIQ_REALIZED_LINES, LIQ_ESTIMATED_PER_SIDE } from '../lib/liqLayers.ts';

test('P1. the look-back and the price range grow with the timeframe', () => {
  const got = ['15m', '1h', '4h', '1d', '1w', '1M'].map((tf) => { const p = liqProfile(tf); return [tf, p.days, p.maxDist]; });
  assert.deepEqual(got, [['15m', 1, 0.05], ['1h', 1, 0.05], ['4h', 3, 0.10], ['1d', 7, 0.25], ['1w', 7, 0.50], ['1M', 7, 0.50]]);
});

const c = (price: number, total: number) => ({ coin: 'btc', price, total, longUsd: total, shortUsd: 0 });
const market = { price: 100, oi: 1e9, longRatio: 0.5, shortRatio: 0.5 };

test('P2. far levels are cut BEFORE the heaviest are taken, so a heavy far cluster cannot push out a near one', () => {
  const far = Array.from({ length: LIQ_REALIZED_LINES }, (_, i) => c(200 + i, 1e9));
  const out = buildLiqLevels([...far, c(101, 5)], 'btc', market, liqProfile('15m')).filter((l) => l.kind === 'realized');
  assert.deepEqual(out.map((l) => l.price), [101]);
});

test('P3. estimated levels: at most two a side, inside the range; none when the long/short split was not measured', () => {
  const p = liqProfile('1d');
  const est = buildLiqLevels([], 'btc', market, p).filter((l) => l.kind === 'estimated');
  assert.ok(est.length > 0, 'CONTROL: no estimate with a measured split');
  for (const side of ['long', 'short']) assert.ok(est.filter((l) => l.side === side).length <= LIQ_ESTIMATED_PER_SIDE, side);
  for (const l of est) assert.ok(Math.abs(l.price - 100) / 100 <= p.maxDist + 1e-9, `outside the range: ${l.price}`);
  const unknown = buildLiqLevels([], 'btc', { price: 100, oi: 1e9, longRatio: null, shortRatio: null }, p);
  assert.deepEqual(unknown, [], 'an unknown split was drawn as if it were known');
});

const lv = (y: number, kind: 'realized' | 'estimated', usd = 1, side: 'long' | 'short' = 'long') => ({ y, kind, side, usd });

test('P4. close levels of ONE kind merge and add their dollars; the two kinds never merge', () => {
  const out = placeLiqLabels([lv(100, 'realized', 1), lv(105, 'realized', 3), lv(103, 'estimated', 7)]);
  assert.deepEqual(out.map((p) => [p.kind, p.usd, p.count]).sort(), [['estimated', 7, 1], ['realized', 4, 2]]);
  assert.equal(out.find((p) => p.kind === 'realized')!.y, 103.75, 'the merged line is not at the dollar-weighted place');
});

test('P5. no two tags are closer than a tag height, also against labels other layers drew', () => {
  const levels = [lv(200, 'realized'), lv(201, 'estimated'), lv(215, 'realized'), lv(216, 'estimated'), lv(230, 'realized')];
  const obstacles = [198, 212];
  const ys = placeLiqLabels(levels, obstacles).map((p) => p.labelY);
  const all = [...ys, ...obstacles];
  for (let i = 0; i < ys.length; i++) for (let j = 0; j < all.length; j++) if (i !== j) assert.ok(Math.abs(ys[i] - all[j]) >= 14, `${ys[i]} on top of ${all[j]}`);
});
