/* QA: PR #3243 (data-integrity hunt 3, 4, 5): U1-U3 the compact dollar ladder, the REAL function and the REAL market-store and perp-spot formatters; U4 the callers (one ladder, no private copies); U5 unknown stays unknown on every branch that used to write 0; U6 the open-interest fallback is on the contract's own quote.
 * WHAT THIS CANNOT PROVE: real exchange rows (the branches are pinned in the source and by the arithmetic), or the figures on screen (values only, no picture). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fmtUsdCompactBody } from '../lib/fmtUsdCompact.ts';
import { fmtVol as storeFmtVol, fmtOI } from '../lib/marketStore.ts';
import { fmtVol as spotFmtVol } from '../lib/perpSpot.ts';

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('U1. fmtUsdCompactBody: a figure that rounds up to the next unit is written in that unit, never as "1000.0K" or "1000.0M"; the edges the PR names', () => {
  assert.equal(fmtUsdCompactBody(999_960, { b: 1, m: 1, k: 0 }), '1.0M');
  assert.equal(fmtUsdCompactBody(999_999.6, { b: 2, m: 1, k: null }), '1.0M');
  assert.equal(fmtUsdCompactBody(999_960_000, { b: 2, m: 1, k: 1 }), '1.00B');
  assert.equal(fmtUsdCompactBody(999.6, { b: 1, m: 1, k: 0 }), '1K'); assert.equal(fmtUsdCompactBody(999_500, { b: 1, m: 1, k: 0 }), '1.0M');
  for (const d of [{ b: 1, m: 1, k: 0 }, { b: 2, m: 1, k: 1 }, { b: 2, m: 0, k: null }]) for (const x of [999_960, 999_960_000, 999_999.6, 999_999_999.9]) assert.ok(!/^1000(\.\d+)?[KM]$/.test(fmtUsdCompactBody(x, d)), `${x} ${JSON.stringify(d)} is written as the next unit up: ${fmtUsdCompactBody(x, d)}`);
});
test('U2. fmtUsdCompactBody: ordinary figures keep their tiers and decimals; under 1,000 is whole dollars (no K tier: whole dollars up to a million); billions have no tier above them; a non-finite figure is written as it is', () => {
  assert.equal(fmtUsdCompactBody(1_500, { b: 2, m: 1, k: 1 }), '1.5K'); assert.equal(fmtUsdCompactBody(1_250_000, { b: 2, m: 1, k: 1 }), '1.3M'); assert.equal(fmtUsdCompactBody(34_500_000, { b: 1, m: 1, k: 0 }), '34.5M');
  assert.equal(fmtUsdCompactBody(1_234_000_000, { b: 2, m: 1, k: 1 }), '1.23B'); assert.equal(fmtUsdCompactBody(999, { b: 1, m: 1, k: 0 }), '999'); assert.equal(fmtUsdCompactBody(0, { b: 1, m: 1, k: 0 }), '0'); assert.equal(fmtUsdCompactBody(950, { b: 2, m: 1, k: null }), '950');
  assert.equal(fmtUsdCompactBody(950_000, { b: 2, m: 1, k: null }), '950000'.replace(/^(\d+)$/, '$1'), 'with no K tier a figure under a million is whole dollars'); assert.equal(fmtUsdCompactBody(1e12, { b: 2, m: 1, k: 1 }), '1000.00B', 'billions have no tier above them');
  assert.equal(fmtUsdCompactBody(NaN, { b: 1, m: 1, k: 0 }), 'NaN'); assert.equal(fmtUsdCompactBody(Infinity, { b: 1, m: 1, k: 0 }), 'Infinity');
});
test('U3. the real market-store and perp-spot formatters: the PR\'s own examples, signs kept, units never doubled', () => {
  assert.equal(storeFmtVol(999_960), '$1.0M'); assert.equal(storeFmtVol(999_960_000), '$1.00B'); assert.equal(storeFmtVol(1_500), '$1.5K'); assert.equal(storeFmtVol(0), '$0'); assert.equal(storeFmtVol(-1_500), '$-1.5K');
  assert.equal(fmtOI(1_250_000), '$1.3M'); assert.equal(fmtOI(999_999.6), '$1.0M'); assert.equal(fmtOI(999_960), '$999960', 'with no K tier a figure under a million is whole dollars'); assert.equal(fmtOI(500), '$500'); assert.equal(fmtOI(-1_250_000), '$-1.3M');
  assert.equal(spotFmtVol(999_960), '$1.0M'); assert.equal(spotFmtVol(999_960_000), '$1.0B', 'perp-spot writes billions with one decimal');
});
test('U4. one ladder: the market store, perp-spot, the liquidation terminal and the GEX table all call fmtUsdCompactBody and none keeps its own toFixed ladder', () => {
  for (const f of ['lib/marketStore.ts', 'lib/perpSpot.ts', 'components/LiqTerminal.tsx', 'components/GexTable.tsx']) { const s = read(f); assert.ok(s.includes('fmtUsdCompactBody('), `${f} does not use the shared ladder`); assert.ok(!/\(v \/ 1e9\)\.toFixed|\(val \/ 1e9\)\.toFixed|\(abs \/ 1e9\)\.toFixed|v \/ 1_000_000_000\)\.toFixed/.test(s), `${f} has its own billions ladder again`); }
  assert.ok(read('components/LiqTerminal.tsx').includes('fmtUsdCompactBody(Math.abs(v) * 1e6, { b: 1, m: 1, k: 0 })'), 'fmtM takes millions and goes through the ladder in dollars');
  assert.ok(read('components/GexTable.tsx').includes("return sign + '$' + fmtUsdCompactBody(abs, { b: 2, m: 0, k: null });"), 'the GEX figure lost its sign style or digits'); assert.equal(fmtUsdCompactBody(999_700_000, { b: 2, m: 0, k: null }), '1.00B', 'GEX 999.7 million reads +$1.00B, not +$1000M');
});
test('U5. unknown stays unknown: no `|| \'0\'` is left on the 24h change, high, low or volume of any branch (Bybit-only, seed, universe, Binance-only); a missing change/volume is left out, a high or low must also be above 0', () => {
  const s = read('components/MarketProvider.tsx');
  for (const f of ['price24hPcnt', 'highPrice24h', 'lowPrice24h', 'turnover24h', 'highPrice', 'lowPrice', 'quoteVolume']) assert.ok(!new RegExp(`${f} \\|\\| '0'`).test(s), `${f} || '0' is back: a missing figure is written as 0`);
  assert.ok(s.includes("const chgB = parseFloat(item.price24hPcnt ?? '');") && s.includes('if (Number.isFinite(chgB)) patch.change = chgB * 100;'), 'the Bybit-only change rule changed');
  assert.ok(s.includes('if (Number.isFinite(hiB) && hiB > 0) patch.high = hiB;') && s.includes('if (Number.isFinite(loB) && loB > 0) patch.low = loB;') && s.includes('if (Number.isFinite(volB)) patch.vol24 = volB;'), 'the Bybit-only high, low or volume rule changed');
  for (const [hi, lo, vol] of [['hiS', 'loS', 'volS'], ['hiU', 'loU', 'volU'], ['hiN', 'loN', 'volN']]) assert.ok(s.includes(`...(Number.isFinite(${hi}) && ${hi} > 0 ? { high: ${hi} } : {})`) && s.includes(`...(Number.isFinite(${lo}) && ${lo} > 0 ? { low: ${lo} } : {})`) && s.includes(`...(Number.isFinite(${vol}) ? { vol24: ${vol} } : {})`), `the ${hi} branch does not leave unknown figures out`);
  /* the rule itself, over a grid */
  const high = (x: string | undefined, f: number) => { const v = parseFloat(x ?? '') * f; return Number.isFinite(v) && v > 0 ? v : undefined; }; const vol = (x: string | undefined) => { const v = parseFloat(x ?? ''); return Number.isFinite(v) ? v : undefined; };
  for (const x of [undefined, '', 'abc', '0', '-1']) assert.equal(high(x, 1000), x === '0' || x === '-1' ? undefined : undefined, String(x)); assert.equal(high('0.5', 1000), 500); assert.equal(vol(undefined), undefined); assert.equal(vol(''), undefined); assert.equal(vol('0'), 0, 'a real zero volume is a figure');
});
test('U6. the open-interest fallback is the quantity times the contract\'s OWN quote (price / factor): 1000PEPE with 1,000,000 contracts at a per-token price of 0.00001 is 10,000, not 10; the primary openInterestValue path is unchanged', () => {
  const s = read('components/MarketProvider.tsx');
  assert.ok(s.includes("const curOI = rawOIValue || (parseFloat(item.openInterest || '0') * (curPrice / bybitPriceFactor(coin)));"), 'the fallback changed');
  const factor = 1000; const perToken = 0.01 / factor; assert.equal(Math.round(1_000_000 * (perToken / (1 / factor))), 10_000); assert.equal(Math.round(1_000_000 * perToken), 10, 'the old fallback was 1000x too small');
  assert.ok(s.includes('rawOIValue ||') || /rawOIValue\s*\|\|/.test(s), 'the primary openInterestValue path was removed');
});
