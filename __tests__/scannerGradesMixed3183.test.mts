/* QA: #3183 (SC2), the PR's worked examples for the grade, as pure checks on the real computeCoinHealth. No network.
 *   G1  THE DEFECT: funding +0.05%, long share 65%, RSI 25, OI strong_down, bullish CVD (signals point BOTH ways) is capped at 77, grade B, label "Signals point both ways", mixed true; it was A 89 "Strong setup"
 *   G2  the same coin with every signal bearish (RSI 75, bearish CVD) is aligned: A 89, mixed false
 *   G3  the cap is exactly one under the A line: no mixed coin ever scores above 77 or grades A, over a grid of RSI x OI trend x CVD
 *   G4  a mixed coin below B (score under 60) keeps its own label (the "both ways" line is for B or better only)
 *   G5  a coin with signals in ONE direction only is never mixed (control for the cap: it must not fire on aligned or single signals)
 * Each cell pairs the capped case with its aligned twin so a cap that fires always or never fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCoinHealth } from '../lib/marketStore.ts';

const H = (c: Record<string, unknown>) => computeCoinHealth({ price: 100, ...c } as never) as { score: number; grade: string; label: string; labelKey: string; mixed: boolean; hasData: boolean };
const BASE = { fundingRate: 0.0005, longRatio: 0.65, shortRatio: 0.1, volumeRatio: 2.1 };

test('G1. THE DEFECT: signals pointing both ways are capped at 77, graded B, and say so', () => {
  const r = H({ ...BASE, rsi14: 25, oiTrend: 'strong_down', cvdDivergence: 'bullish' });
  assert.equal(r.mixed, true); assert.equal(r.score, 77, 'the cap is one under the A line'); assert.equal(r.grade, 'B', 'a mixed read graded A');
  assert.equal(r.label, 'Signals point both ways'); assert.equal(r.labelKey, 'COIN_HEALTH_MIXED');
});

test('G2. the same coin with every signal bearish is aligned: A 89, not mixed', () => {
  const r = H({ ...BASE, rsi14: 75, oiTrend: 'strong_down', cvdDivergence: 'bearish' });
  assert.equal(r.mixed, false, 'aligned bearish signals were called mixed'); assert.equal(r.grade, 'A'); assert.equal(r.score, 89);
  assert.notEqual(r.label, 'Signals point both ways');
});

test('G3. over a grid of RSI x OI trend x CVD, a mixed coin never scores above 77 and never grades A', () => {
  let mixedSeen = 0, alignedA = 0;
  for (const rsi14 of [20, 25, 38, 50, 62, 75, 85]) for (const oiTrend of [undefined, 'strong_up', 'weak_up', 'weak_down', 'strong_down']) for (const cvdDivergence of [undefined, 'bullish', 'bearish']) {
    const r = H({ ...BASE, rsi14, oiTrend, cvdDivergence });
    if (r.mixed) { mixedSeen++; assert.ok(r.score <= 77, `mixed but scored ${r.score}: rsi ${rsi14} oi ${oiTrend} cvd ${cvdDivergence}`); assert.notEqual(r.grade, 'A', `mixed but graded A: rsi ${rsi14} oi ${oiTrend} cvd ${cvdDivergence}`); }
    else if (r.grade === 'A') alignedA++;
  }
  assert.ok(mixedSeen > 10, 'CONTROL: the grid held almost no mixed coins, so the cap was not exercised'); assert.ok(alignedA > 0, 'CONTROL: the cap swallowed every A: it fires on aligned coins too');
});

test('G4. a mixed coin whose score is under 60 keeps its own label', () => {
  const weak = H({ fundingRate: 0, longRatio: 0.5, shortRatio: 0.5, rsi14: 38, oiTrend: 'weak_down' });   // RSI bullish, OI bearish, little else
  assert.equal(weak.mixed, true, 'CONTROL: the fixture must be mixed'); assert.ok(weak.score < 60, `CONTROL: the fixture must score under 60 (got ${weak.score})`);
  assert.notEqual(weak.label, 'Signals point both ways', 'the both-ways line was shown on a coin graded below B');
});

test('G5. signals in one direction only are never mixed', () => {
  assert.equal(H({ ...BASE, rsi14: 75 }).mixed, false); assert.equal(H({ fundingRate: -0.0003, longRatio: 0.1, shortRatio: 0.65, rsi14: 25, oiTrend: 'strong_up', cvdDivergence: 'bullish' }).mixed, false, 'a squeeze-side coin with every signal bullish was called mixed');
  assert.equal(H({ price: 100 }).mixed, false, 'a price-only coin has no signals to disagree');
});
