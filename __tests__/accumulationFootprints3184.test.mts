/* QA: #3184 (SC3), the accumulation tracker lists a coin only with real footprints. The REAL scoreCoin is sliced from components/AccumulationTracker.tsx (our own checked-in source, never input) and run; no network.
 *   T1  the PR's worked example: BTC change 0.4%, funding +0.008%, whale share 56%, no CVD / OI / taker: scores 50 with ONE footprint (not listed); add taker buys 58% and it has two (listed)
 *   T2  the baseline is NOT a footprint: flat price, calm funding and a 52-55% whale share (52-54% scores but is not counted) give zero footprints
 *   T3  each footprint counts once: buying outpaces selling (bullish CVD), taker 55%+, OI strong/weak up, shorts paying (mild or heavy negative funding), whales 55%+, volume 1.3x+; and each neighbour just below does not count
 *   T4  the listing rule is score 45+ AND footprints 2+ (the filter line and both constants pinned), and the inputs count is by DATA that arrived (7 inputs, CVD/OI trend signals not part of it)
 * Each cell pairs the value that counts with the one beside it that must not. WHAT IT CANNOT PROVE: the rendered list. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { fundingBandOf } from '../lib/fundingBands.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/AccumulationTracker.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const a = SRC.indexOf('function scoreCoin('); assert.ok(a > 0, 'CONTROL: scoreCoin not found');
const fn = SRC.slice(a, SRC.indexOf('\n}\n', a) + 3);
type Row = { score: number; footprints: number; reasons: string[]; inputsPresent: number; inputsTotal: number } | null;
/* #3657 (CVD is one rule): the sliced scoreCoin asks cvdSourceExists(coin). It is given here the rule as the PR states it, written out, NOT the app's function: only a coin with a Binance symbol can have a CVD, so exactly pepe, bonk and xau have none. T5 holds the app's own function to the same rule. */
const NO_CVD = ['pepe', 'bonk', 'xau'];
const cvdSourceExistsRule = (id: string) => !NO_CVD.includes(id);
const score = new Function('fundingBandOf', 'cvdSourceExists', `return (${stripTypeScriptTypes(fn)});`)(fundingBandOf, cvdSourceExistsRule) as (id: string, d: Record<string, unknown> | undefined) => Row;
const row = (d: Record<string, unknown>) => score('btc', { price: 100, change: 0.4, ...d });

test('T1. the worked example: one footprint is not listed, a second makes it listed', () => {
  const one = row({ fundingRate: 0.00008, bnWhaleLongRatio: 0.56 })!;
  assert.equal(one.score, 50, 'CONTROL: the scored example is 50'); assert.equal(one.footprints, 1);
  const two = row({ fundingRate: 0.00008, bnWhaleLongRatio: 0.56, takerBuyRatio: 0.58 })!;
  assert.equal(two.footprints, 2); assert.ok(two.score >= 45);
});

test('T2. the baseline (flat price, calm funding, a 52-55% whale share) is not a footprint', () => {
  const base = row({ fundingRate: 0.00008, bnWhaleLongRatio: 0.53 })!;
  assert.equal(base.footprints, 0, 'a normal whale skew or calm funding was counted as a footprint');
  assert.equal(row({ fundingRate: 0.00008, bnWhaleLongRatio: 0.549 })!.footprints, 0, '54.9% whales is still baseline');
  assert.equal(row({ fundingRate: 0.00008, bnWhaleLongRatio: 0.55 })!.footprints, 1, '55% whales is the first that counts');
  assert.equal(row({})!.footprints, 0); assert.equal(row({ change: 2.5 })!.footprints, 0);
});

test('T3. each footprint counts once, and the value just below it does not', () => {
  const f = (d: Record<string, unknown>) => row(d)!.footprints;
  assert.equal(f({ cvdDivergence: 'bullish' }), 1); assert.equal(f({ cvdDivergence: 'bearish' }), 0, 'a bearish CVD read is not buying');
  assert.equal(f({ takerBuyRatio: 0.55 }), 1); assert.equal(f({ takerBuyRatio: 0.549 }), 0); assert.equal(f({ takerBuyRatio: 0.61 }), 1, 'taker 60%+ counts once, not twice');
  assert.equal(f({ oiTrend: 'strong_up' }), 1); assert.equal(f({ oiTrend: 'weak_up' }), 1); assert.equal(f({ oiTrend: 'weak_down' }), 0);
  assert.equal(f({ fundingRate: -0.00006 }), 1, 'below -0.005% shorts pay'); assert.equal(f({ fundingRate: -0.0003 }), 1); assert.equal(f({ fundingRate: -0.00004 }), 0, '-0.004% is neutral (calm), not a footprint'); assert.equal(f({ fundingRate: 0.0003 }), 0, 'longs paying is not accumulation');
  assert.equal(f({ volRatio: 1.3 }), 1); assert.equal(f({ volRatio: 1.29 }), 0);
  assert.equal(f({ cvdDivergence: 'bullish', takerBuyRatio: 0.6, oiTrend: 'strong_up', fundingRate: -0.0003, bnWhaleLongRatio: 0.6, volRatio: 2 }), 6, 'all six together');
});

test('T4. listing needs score 45+ AND two footprints; the inputs count is by data that arrived', () => {
  assert.ok(/const MIN_SCORE = 45;/.test(SRC) && /const MIN_FOOTPRINTS = 2;/.test(SRC), 'the listing constants changed');
  assert.ok(SRC.includes('r.score >= MIN_SCORE && r.footprints >= MIN_FOOTPRINTS'), 'the listing filter no longer needs both');
  const full = row({ cvd: 5, takerBuyRatio: 0.5, oi: 1000, fundingRate: 0.0001, bnWhaleLongRatio: 0.5, volRatio: 1 })!;
  assert.equal(full.inputsTotal, 7); assert.equal(full.inputsPresent, 7, 'every input arrived, with no divergence and no OI trend: the row must not read partial');
  assert.equal(row({})!.inputsPresent, 1, 'only the price change arrived');
});

test('T5. a coin with no CVD source leaves CVD out of the input count (not counted missing); a Binance coin whose read is unknown still counts it missing; the app\'s cvdSourceExists is the written rule', async () => {
  const { cvdSourceExists } = await import('../lib/cvdRule.ts');
  const { COINS } = await import('../lib/coins.ts'); const registered = COINS as unknown as string[];
  assert.ok(registered.length > 40 && NO_CVD.every((id) => registered.includes(id)), 'CONTROL: the registry holds the coins of the rule');
  for (const id of registered) assert.equal(cvdSourceExists(id), cvdSourceExistsRule(id), `cvdSourceExists(${id}) is not the written rule (false for exactly pepe, bonk and xau, true for every other coin of the registry)`);
  const all = { change: 0.4, cvd: 5, takerBuyRatio: 0.5, oi: 1000, fundingRate: 0.0001, bnWhaleLongRatio: 0.5, volRatio: 1 };
  for (const id of NO_CVD) { const r = score(id, { price: 100, ...all })!; assert.equal(r.inputsTotal, 6, `${id}: CVD is not one of its inputs`); assert.equal(r.inputsPresent, 6, `${id}: every input it has arrived, so the row is not partial`); }
  const b = score('btc', { price: 100, ...all })!; assert.equal(b.inputsTotal, 7);
  const unknown = score('btc', { price: 100, ...all, cvd: undefined })!; assert.equal(unknown.inputsTotal, 7, 'a Binance coin keeps CVD among its inputs'); assert.equal(unknown.inputsPresent, 6, 'its CVD was not read: that is MISSING, the row is partial');
});
