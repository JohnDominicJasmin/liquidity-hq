/* QA: PR #3298, owner item 145 "no overlapping labels". The realized liquidation tags on the Arena chart keep the order of their lines, move only as far as
 * the tag spacing needs, and at most three realized levels per side are drawn. These run the real pure functions the chart calls (lib/liqLayers.ts).
 * WHAT THIS CANNOT PROVE: the drawn chart (see QA's pictures on the PR), or that the chart passes real pixel positions to placeLiqLabels. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { liqProfile, buildLiqLevels, placeLiqLabels, LIQ_REALIZED_PER_SIDE } from '../lib/liqLayers.ts';

const STEP = 14;   // placeLiqLabels' default tag spacing in px
const lv = (y: number, usd = 1, side: 'long' | 'short' = 'short') => ({ y, kind: 'realized' as const, side, usd });
const sortedBy = <T,>(xs: T[], key: (x: T) => number) => [...xs].sort((a, b) => key(a) - key(b));

test('T1. a crowded column of tags is spread: consecutive labelY differ by at least the step', () => {
  /* 6 lines 13 px apart: far enough not to merge (12), too close to print (14). */
  const out = placeLiqLabels(Array.from({ length: 6 }, (_, i) => lv(300 + i * 13, 1 + i)));
  assert.equal(out.length, 6, 'CONTROL: the lines merged, so the spacing below is about nothing');
  for (let i = 1; i < out.length; i++) assert.ok(out[i].labelY - out[i - 1].labelY >= STEP - 1e-9, `tags ${i - 1} and ${i} are ${(out[i].labelY - out[i - 1].labelY).toFixed(2)} px apart, under the ${STEP} px step`);
});

test('T2. the tags keep the order of their lines, whatever order the lines arrive in', () => {
  const ys = [420, 300, 313, 372, 326, 359, 339];
  const out = placeLiqLabels(ys.map((y, i) => lv(y, 1 + i)));
  const byLine = sortedBy(out, (p) => p.y);
  for (let i = 1; i < byLine.length; i++) assert.ok(byLine[i].labelY > byLine[i - 1].labelY, `line ${byLine[i].y} printed above line ${byLine[i - 1].y}`);
  assert.deepEqual(out.map((p) => p.y), sortedBy(out, (p) => p.y).map((p) => p.y), 'the result is not returned in line order');
});

test('T3. a tag moves only as far as the spacing needs: spaced lines stay put, a crowded column is centred on its lines', () => {
  const spaced = placeLiqLabels([lv(100), lv(160), lv(220)]);
  assert.deepEqual(spaced.map((p) => p.labelY - p.y), [-3, -3, -3], 'spaced tags moved off their own lines');
  const ys = Array.from({ length: 5 }, (_, i) => 400 + i * 13);
  const crowd = placeLiqLabels(ys.map((y) => lv(y)));
  const shift = crowd.reduce((s, p) => s + (p.labelY - p.y), 0) / crowd.length;
  assert.ok(Math.abs(shift - -3) < 0.01, `the column drifted ${(shift + 3).toFixed(2)} px as a whole: it should spread both ways around its lines`);
  const top = crowd[0], bottom = crowd[crowd.length - 1];
  assert.ok(top.labelY < top.y - 3 + 1e-9 && bottom.labelY > bottom.y - 3 - 1e-9, 'the column did not open outwards from its middle');
});

test('T4. a tag never lands within a step of another layer\'s tag', () => {
  const out = placeLiqLabels([lv(200), lv(260)], [197, 250]);
  for (const p of out) for (const o of [197, 250]) assert.ok(Math.abs(p.labelY - o) >= STEP - 1e-9, `tag at ${p.labelY} sits on the other layer's tag at ${o}`);
});

/* ── at most three realized levels per side, the nearest to the price ── */
const cl = (price: number, longUsd: number, shortUsd: number) => ({ coin: 'btc', price, total: longUsd + shortUsd, longUsd, shortUsd });
const market = { price: 100, oi: 1e9, longRatio: 0.5, shortRatio: 0.5 };
const realized = (xs: ReturnType<typeof buildLiqLevels>) => xs.filter((l) => l.kind === 'realized');

test('T5. at most three realized levels per side, and they are the ones nearest the price', () => {
  assert.equal(LIQ_REALIZED_PER_SIDE, 3, 'the per-side cap is not three');
  /* A heavy cluster FAR from the price must not outrank a light near one: the nearest three win. Four clusters a side, eight in all, so the chart's own
     top-eight-by-weight pre-cut keeps every one of them and only the per-side nearest-three rule decides. The far ones are the heaviest on purpose. */
  const longs = [99, 98, 97, 96].map((p, i) => cl(p, 1e6 * (i + 1), 0));
  const shorts = [101, 102, 103, 104].map((p, i) => cl(p, 0, 1e6 * (i + 1)));
  const out = realized(buildLiqLevels([...longs, ...shorts], 'btc', market, liqProfile('4h')));
  const bySide = (s: string) => out.filter((l) => l.side === s);
  assert.ok(bySide('long').length <= 3 && bySide('short').length <= 3, `per side: ${bySide('long').length} long, ${bySide('short').length} short`);
  assert.deepEqual(sortedBy(bySide('long'), (l) => l.price).map((l) => l.price), [97, 98, 99], 'the long side is not the three nearest to the price');
  assert.deepEqual(sortedBy(bySide('short'), (l) => l.price).map((l) => l.price), [101, 102, 103], 'the short side is not the three nearest to the price');
});

test('T6. CONTROL: with fewer than the cap on a side, every level is kept (the cap does not eat the small case)', () => {
  const out = realized(buildLiqLevels([cl(99, 5e6, 0), cl(98, 4e6, 0), cl(101, 0, 3e6)], 'btc', market, liqProfile('4h')));
  assert.equal(out.length, 3);
  assert.equal(out.filter((l) => l.side === 'long').length, 2);
  assert.equal(out.filter((l) => l.side === 'short').length, 1);
});

test('T7. the cap holds for a level (mixed) bucket too, and with an unknown price the heaviest three are kept', () => {
  const level = [1, 2, 3, 4, 5].map((i) => cl(100 + i * 0.2, 1e6 * i, 1e6 * i));   // long = short: a level bucket
  const mixed = realized(buildLiqLevels(level, 'btc', market, liqProfile('4h'))).filter((l) => l.side === 'mixed');
  assert.equal(mixed.length, 3, `the level side kept ${mixed.length}`);
  const noPrice = realized(buildLiqLevels([1, 2, 3, 4, 5].map((i) => cl(100 - i * 0.1, 1e6 * i, 0)), 'btc', null, liqProfile('4h')));
  assert.deepEqual(sortedBy(noPrice, (l) => -l.usd).map((l) => l.usd), [5e6, 4e6, 3e6], 'with no price the three heaviest were not kept');
});
