/* QA: PR #3253 (one squeeze engine; distribution and open interest; tiny taker samples). Expectations are HAND-DERIVED from the engine's stated bands (funding: +0.02% 22, +0.05% 40, below -0.005% 22, -0.03% 40; long/short
 * share 58% 22, 65% 40; taker buy share 38% 15 / 42% 8 for longs, 62% 15 / 58% 8 for shorts; volume bonus 5/12/20 at 1.2/1.5/2.0 only above 10 points), never computed with the code under test.
 *   Q1 the engine over a grid   Q2 the page's computeSqueezeScore returns the same numbers (parity, with its colour)   Q3 the alert job's squeezeOf, SLICED from the route source and run: parity with the engine, no alert on one input
 *   Q4 the job and settings wiring in source   Q5 distribution: weak_up scores 0, weak_down 8 "Positions unwinding", takerBasis 'trades' counted as missing   Q6 accumulation: the same taker rule (REAL scoreCoin, sliced)
 * WHAT THIS CANNOT PROVE: the alert job end to end (a cron with many fetches), the page on screen, or the snapshot cache read. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { squeezeEngine, SQUEEZE_ENGINE_MAX } from '../lib/squeezeEngine.ts';
import { computeSqueezeScore } from '../lib/marketStore.ts';
import { computeDistributionScore, type DistributionInputs } from '../lib/distribution.ts';
import { SQUEEZE_SCORE_MAX, clampThreshold } from '../lib/alertThresholdRanges.ts';
import { fundingBandOf } from '../lib/fundingBands.ts';

const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (source: string) => string }).stripTypeScriptTypes;
const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
type R = { score: number; dir: string; label: string };
const ls = (long: number) => ({ longRatio: long, shortRatio: Number((1 - long).toFixed(4)) });

/* [inputs, score, dir, label, signalsPresent] */
const GRID: Array<[string, Record<string, unknown>, number, string, string, number]> = [
  ['funding +0.03% (22) + 60% long share (22): Long-heavy 44', { fundingRate: 0.0003, ...ls(0.60) }, 44, 'LONG_LIQ', 'Long-heavy', 2],
  ['funding +0.03% alone: not enough data, score 0 (no alert)', { fundingRate: 0.0003 }, 0, 'NEUTRAL', 'Not enough data', 1],
  ['a 52% long share alone: not enough data', { ...ls(0.52) }, 0, 'NEUTRAL', 'Not enough data', 1],
  ['funding +0.06% (40) with no long/short read: one input, not enough data', { fundingRate: 0.0006 }, 0, 'NEUTRAL', 'Not enough data', 1],
  ['funding +0.06% (40) + a 50/50 share: two inputs but only one speaks: Balanced at 40', { fundingRate: 0.0006, ...ls(0.50) }, 40, 'NEUTRAL', 'Balanced', 2],
  ['funding -0.04% (40) + 66% short share (40): Short-heavy 80', { fundingRate: -0.0004, ...ls(0.34) }, 80, 'SHORT_SQ', 'Short-heavy', 2],
  ['funding +0.06% (40) + 66% long (40) + taker buys 35% (15) + volume 2.1x (+20): capped at 100', { fundingRate: 0.0006, ...ls(0.66), takerBuyRatio: 0.35, takerBasis: 'candles', volRatio: 2.1 }, 100, 'LONG_LIQ', 'Long-heavy', 3],
  ['22 + 8 is not a setup: funding +0.03% + taker buys 41% (8) is Balanced at 30', { fundingRate: 0.0003, takerBuyRatio: 0.41, takerBasis: 'candles' }, 30, 'NEUTRAL', 'Balanced', 2],
  ['the 500-trade taker sample is not read: funding +0.03% + a 30% taker share on basis "trades" is ONE input', { fundingRate: 0.0003, takerBuyRatio: 0.30, takerBasis: 'trades' }, 0, 'NEUTRAL', 'Not enough data', 1],
  ['the same taker share on candles is a second input: 22 + 15 = 37 < 40, Balanced', { fundingRate: 0.0003, takerBuyRatio: 0.30, takerBasis: 'candles' }, 37, 'NEUTRAL', 'Balanced', 2],
  ['the volume bonus is not a direction: volume 2.5x with nothing else is not enough data', { volRatio: 2.5 }, 0, 'NEUTRAL', 'Not enough data', 0],
  ['a bonus only lifts a score above 10: funding +0.01% (0) + a 50/50 share + volume 2x stays 0, Balanced', { fundingRate: 0.0001, ...ls(0.50), volRatio: 2 }, 0, 'NEUTRAL', 'Balanced', 2],
  ['edge: a 58% share is 22 and a 57.9% share is 0 (with funding +0.03%)', { fundingRate: 0.0003, ...ls(0.58) }, 44, 'LONG_LIQ', 'Long-heavy', 2],
  ['edge: a 57.9% share adds nothing, so funding +0.03% + 57.9% is Balanced at 22', { fundingRate: 0.0003, ...ls(0.579) }, 22, 'NEUTRAL', 'Balanced', 2],
];

test('Q1. the engine over a grid: scores, directions, labels and the number of inputs present', () => {
  for (const [name, inp, score, dir, label, present] of GRID) {
    const r = squeezeEngine(inp as never) as R & { signalsPresent: number };
    assert.deepEqual([r.score, r.dir, r.label, r.signalsPresent], [score, dir, label, present], name);
  }
  assert.equal(SQUEEZE_ENGINE_MAX, 100);
});

test('Q2. the page\'s computeSqueezeScore returns the same numbers for the same inputs, plus its colour; no coin is "No data"', () => {
  for (const [name, inp, score, dir, label, present] of GRID) {
    const r = computeSqueezeScore(inp as never);
    assert.deepEqual([r.score, r.dir, r.label, r.signalsPresent], [score, dir, label, present], name);
    assert.equal(r.color, dir === 'LONG_LIQ' ? 'var(--red-soft)' : dir === 'SHORT_SQ' ? 'var(--green-soft)' : 'var(--txt-dim)', name);
    assert.equal(r.enough, present >= 2, name);
  }
  const none = computeSqueezeScore(undefined); assert.deepEqual([none.score, none.label, none.enough], [0, 'No data', false]);
});

/* the alert job's squeezeOf, cut out of the route source and run with the REAL engine */
const route = read('app/api/telegram/alert/route.ts');
const at = route.indexOf('function squeezeOf('); assert.ok(at > 0, 'CONTROL: squeezeOf not found in the alert route');
const fnSrc = route.slice(at, route.indexOf('\n}\n', at) + 3);
const squeezeOf = new Function('squeezeEngine', `return (${stripTypeScriptTypes(fnSrc)});`)(squeezeEngine) as (fr: number | null, long: number | null, extra: { takerBuyRatio: number | null; volRatio: number | null } | undefined) => { score: number; dir: string };

test('Q3. the alert job\'s helper gives the engine\'s score and direction for the same inputs; one weak input never alerts; funding 22 + long share 22 is Long-heavy 44; funding alone is no alert', () => {
  /* the job has funding, the long share and the snapshot's taker flow and volume (candle window) */
  for (const [name, inp, score, dir] of GRID) {
    const i = inp as { fundingRate?: number; longRatio?: number; takerBuyRatio?: number; takerBasis?: string; volRatio?: number };
    if (i.takerBasis === 'trades') continue;   // the job's snapshot is the candle window; it never hands over a trades sample
    const r = squeezeOf(i.fundingRate ?? null, i.longRatio ?? null, i.takerBuyRatio != null || i.volRatio != null ? { takerBuyRatio: i.takerBuyRatio ?? null, volRatio: i.volRatio ?? null } : undefined);
    assert.deepEqual([r.score, r.dir], [score, dir], name);
  }
  assert.deepEqual(squeezeOf(0.0003, 0.60, undefined), { score: 44, dir: 'LONG_LIQ' }, 'funding 22 + long share 22 = Long-heavy 44');
  assert.deepEqual(squeezeOf(0.0003, null, undefined), { score: 0, dir: 'NEUTRAL' }, 'funding alone is no alert');
  assert.deepEqual(squeezeOf(null, 0.52, undefined), { score: 0, dir: 'NEUTRAL' }, 'a weak long share alone is no alert');
  assert.deepEqual(squeezeOf(0.0006, null, undefined), { score: 0, dir: 'NEUTRAL' }, 'a strong funding alone (one input) is no alert');
  /* taker flow and volume lift a real setup: 22 + 22 + 15 = 59, + 20 volume = 79 */
  assert.deepEqual(squeezeOf(0.0003, 0.60, { takerBuyRatio: 0.30, volRatio: 2.1 }), { score: 79, dir: 'LONG_LIQ' });
  /* the short side comes from 1 - the long share */
  assert.deepEqual(squeezeOf(-0.0004, 0.34, undefined), { score: 80, dir: 'SHORT_SQ' });
});

test('Q4. the job and the settings field: the old private score is gone, every squeeze site uses the helper, the snapshot read is bounded, the field offers 40 to 100', () => {
  const code = route.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/calcSqueezeScore/.test(code), 'the job still has its own calcSqueezeScore');
  assert.equal((code.match(/squeezeOf\(/g) ?? []).length, 3, 'the helper is defined once and used by the squeeze alerts and the daily summary');
  assert.ok(code.includes("takerBasis: 'candles',") && code.includes('shortRatio: longRatio != null ? 1 - longRatio : null,'), 'the helper changed what it hands the engine');
  assert.ok(code.includes('setTimeout(() => resolve(null), 8_000)') && code.includes('marketSnapshotData()'), 'the snapshot read is no longer bounded to 8 s');
  /* RE-ANCHORED (Dev, after PM's NP1): the snapshot read happens AFTER the unreadable-mutes stop, not in the first Promise.all, so a stopped run does no extra read and queues no early health report. */
  const stop = code.indexOf("skipped: 'prefs_unreadable'"), read = code.indexOf('const squeezeExtras = await fetchSqueezeExtras();'), th = code.indexOf('const thresholdsByUser = thresholdsRaw;');
  assert.ok(stop > 0 && th > stop && read > th, 'the extras must be read after the prefs_unreadable return (and after the thresholds are taken)');
  assert.equal((code.match(/await fetchSqueezeExtras\(\)/g) ?? []).length, 1, 'the extras are read exactly once'); assert.ok(!/Promise\.all\(\[[^\]]*fetchSqueezeExtras\(\)/.test(code), 'the snapshot read is back in the first Promise.all');
  assert.equal((code.match(/, squeezeExtras[,)]/g) ?? []).length, 2, 'the extras are not handed to both the daily summary and the squeeze alerts');   /* RE-ANCHORED 2 Jan 2027 (alert thresholds count push people): the squeeze call now ends with the audience, so the extras are followed by a comma there */
  assert.equal(SQUEEZE_SCORE_MAX, 100); assert.equal(SQUEEZE_SCORE_MAX, SQUEEZE_ENGINE_MAX, 'the field must offer exactly what the engine can reach');
  assert.deepEqual([clampThreshold('squeeze_threshold', 39), clampThreshold('squeeze_threshold', 40), clampThreshold('squeeze_threshold', 95), clampThreshold('squeeze_threshold', 100), clampThreshold('squeeze_threshold', 101)], [40, 40, 95, 100, 100]);
});

const D = (o: Partial<DistributionInputs> = {}): DistributionInputs => ({ change24hPct: 5, sellers12h: null, takerBuyRatio: null, oiTrend: null, whaleLongRatio: null, fundingRatePct: null, volRatio: null, priceBelowVwap: null, ...o });

test('Q5. distribution: weak_up (open interest down with price up = short covering) scores nothing; weak_down scores 8 "Positions unwinding"; the strong trends score nothing; a "trades" taker sample counts as missing', () => {
  const up = computeDistributionScore(D({ oiTrend: 'weak_up' }))!; assert.equal(up.score, 0); assert.ok(!up.reasons.some((r) => /Longs exiting|unwinding/.test(r)), up.reasons.join('|'));
  const down = computeDistributionScore(D({ oiTrend: 'weak_down' }))!; assert.equal(down.score, 8); assert.deepEqual(down.reasons, ['Positions unwinding']);
  for (const t of ['strong_up', 'strong_down'] as const) assert.equal(computeDistributionScore(D({ oiTrend: t }))!.score, 0, t);
  /* the OI input is still "present" for weak_up (data arrived), and its reachable points are 8 */
  assert.equal(computeDistributionScore(D({ oiTrend: 'weak_up' }))!.inputsPresent, 2); assert.equal(computeDistributionScore(D({ oiTrend: 'weak_up' }))!.scoreableMax, 8);
  /* takerBasis 'trades': not scored, not counted, not in the reasons, the volume pair loses its taker half */
  const candles = computeDistributionScore(D({ takerBuyRatio: 0.30, takerBasis: 'candles', volRatio: 2 }))!;
  assert.equal(candles.score, 25, 'taker sells 15 + the volume pair 10'); assert.ok(candles.reasons.some((r) => /taker sells/.test(r)));
  const trades = computeDistributionScore(D({ takerBuyRatio: 0.30, takerBasis: 'trades', volRatio: 2 }))!;
  assert.equal(trades.score, 0, 'a seconds-long sample scores nothing'); assert.ok(!trades.reasons.some((r) => /taker|Vol/.test(r)), trades.reasons.join('|'));
  assert.equal(trades.inputsPresent, candles.inputsPresent - 1, 'inputsPresent must be one lower'); assert.equal(trades.scoreableMax, candles.scoreableMax - 25, 'taker 15 + the volume pair 10 are unreachable');
  /* a missing basis is the candle window (older callers) */
  assert.equal(computeDistributionScore(D({ takerBuyRatio: 0.30 }))!.score, 15);
});

test('Q6. accumulation (the REAL scoreCoin, sliced): a taker share on basis "trades" is not a footprint, not a reason and not an input; on candles it is', () => {
  const SRC = read('components/AccumulationTracker.tsx');
  const a = SRC.indexOf('function scoreCoin('); assert.ok(a > 0, 'CONTROL: scoreCoin not found');
  const fn = SRC.slice(a, SRC.indexOf('\n}\n', a) + 3);
  /* #3657 (CVD is one rule): the sliced scoreCoin asks cvdSourceExists(coin); it is given the rule as the PR states it, written out (only a coin with a Binance symbol has a CVD: pepe, bonk and xau have none), not the app's function. */
  const cvdSourceExists = (id: string) => !['pepe', 'bonk', 'xau'].includes(id);
  const score = new Function('fundingBandOf', 'cvdSourceExists', `return (${stripTypeScriptTypes(fn)});`)(fundingBandOf, cvdSourceExists) as (id: string, d: Record<string, unknown> | undefined) => { score: number; footprints: number; reasons: string[]; inputsPresent: number } | null;
  const base = { price: 100, change: 0.4, takerBuyRatio: 0.62 };
  const candles = score('btc', { ...base, takerBasis: 'candles' })!; const trades = score('btc', { ...base, takerBasis: 'trades' })!; const none = score('btc', { ...base, takerBuyRatio: undefined })!;
  assert.equal(candles.footprints, 1); assert.ok(candles.reasons.some((r) => /taker buys/.test(r)));
  assert.equal(trades.footprints, 0); assert.ok(!trades.reasons.some((r) => /taker/.test(r)), trades.reasons.join('|'));
  assert.equal(trades.score, none.score, 'a "trades" sample must score exactly like no taker reading'); assert.equal(trades.inputsPresent, none.inputsPresent); assert.equal(candles.inputsPresent, trades.inputsPresent + 1);
});
