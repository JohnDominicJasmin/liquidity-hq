/* QA, row 109 (P9): LIQUIDATION CLUSTERS SIT AT THE PRICE WHERE THEY HAPPENED. WRITTEN RULE (commit 7717b0c22): under $1,000 the grouping step is at most 0.5% of the price; a cluster is drawn and listed at the dollar-weighted average price of its liquidations, not at the rounded step.
 *   C1 the step is at most 0.5% of the price at $0.0000037, $0.104, $1.02, $99, $950 (and the old 10% step is gone)
 *   C2 one event at each of $0.104, $1.02, $99, $950 lands within 0.5% of its own price (exactly at it)
 *   C3 two events in one bucket: the cluster price is their dollar-weighted average, between the two
 *   C4 AT $1,000 AND ABOVE the 0.5% rule does not apply (step $20 up to $9,999 = 2.0% at $1,000, then $200 = 2.0% at $10,000, 0.29% at $69,000): recorded as it is; the cluster price is still the weighted price of its events
 * The REAL bucketSz and bucketWindowRows run. WHAT IT CANNOT PROVE: the live feed's own clusters in components/LiqFeed.tsx (a browser read), or the drawn line. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bucketSz } from '../lib/liqClusters.ts';
import { bucketWindowRows } from '../lib/liqLayers.ts';

const ev = (price: number, usd = 1000, side = 'LONG') => ({ side, usd, price, ts: 1 });
test('C1. under $1,000 the step is at most 0.5% of the price', () => {
  for (const p of [0.0000037, 0.0021, 0.104, 1.02, 7, 99, 150, 950, 999]) assert.ok(bucketSz(p) / p <= 0.005 + 1e-9, `$${p}: step ${bucketSz(p)} is ${(100 * bucketSz(p) / p).toFixed(2)}% of the price`);
  assert.ok(bucketSz(1) > 0, 'CONTROL: a step exists');
  const OLD = (p: number) => (p >= 100 ? 2 : p >= 10 ? 0.5 : p >= 1 ? 0.1 : p >= 0.1 ? 0.01 : 0); assert.ok(OLD(1.02) / 1.02 > 0.05, 'CONTROL: the old tier at $1.02 was about 10% of the price, so this check can fail');
});
test('C2. one event at each price lands within 0.5% of that price', () => {
  for (const p of [0.104, 1.02, 99, 950, 0.0000037]) { const b = bucketWindowRows([ev(p)], 'x'); assert.equal(b.length, 1); assert.ok(Math.abs(b[0].price - p) / p <= 0.005, `$${p}: cluster drawn at ${b[0].price}`); }
});
test('C3. two events in one bucket: the cluster price is their dollar-weighted average', () => {
  const b = bucketWindowRows([ev(1.021, 3000), ev(1.022, 1000)], 'x'); assert.equal(b.length, 1, 'the two events should share a bucket'); const want = (1.021 * 3000 + 1.022 * 1000) / 4000;
  assert.ok(Math.abs(b[0].price - want) < 1e-9, `${b[0].price} vs ${want}`);
});
test('C4. $1,000 and above: the step is 20 (then 200) and the cluster is still placed at the weighted price of its events', () => {
  assert.equal(bucketSz(1000), 20); assert.equal(bucketSz(9999), 20); assert.equal(bucketSz(10000), 200); assert.equal(bucketSz(69000), 200);
  console.log(`[P9] step as share of price: $1,000 ${(100 * 20 / 1000).toFixed(2)}%, $9,999 ${(100 * 20 / 9999).toFixed(2)}%, $10,000 ${(100 * 200 / 10000).toFixed(2)}%, $69,000 ${(100 * 200 / 69000).toFixed(2)}% (the 0.5% rule is for under $1,000 only)`);
  const b = bucketWindowRows([ev(1003, 1000), ev(1008, 1000)], 'x'); assert.equal(b.length, 1); assert.ok(Math.abs(b[0].price - 1005.5) < 1e-9, `weighted price ${b[0].price}`);
});
