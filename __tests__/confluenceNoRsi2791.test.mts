/* QA: PR #2791 (#1185), the Confluence Score's multi-timeframe RSI row drops out when all three RSI values are missing (Dev's list on the PR).
 * WHY IT MATTERS (the real scorer, lib/confluence.ts computeConfluence): every directional factor adds its weight to the denominator even when it votes neutral, so a neutral RSI row built from three nulls pulls the score toward 0 by 20 points of denominator. The cells:
 *   R1 the dilution is real: the same bullish factors score higher WITHOUT a neutral 20-point row than with it (the defect the guard removes)
 *   R2 multiTfRsiFactor(null, null, null) is neutral (so the guard in the component, not the function, is what keeps it out of the score)
 *   R3 the component builds the row only when at least one of the three RSI values is not null, one or two landed timeframes still vote (source read: the guard expression precedes the call and covers all three)
 *   R4 aligned means it (row 241): at least two timeframes agree and none is against, else neutral; each timeframe votes above 57 bull / below 43 bear; weight 20
 * The component is a React render; there is no renderer here, so R3 reads its source, the same way heldWhileStale2783 checks its wiring. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { computeConfluence, multiTfRsiFactor, type ConfluenceFactorInput } from '../lib/confluence.ts';

const bull = (label: string, weight: number): ConfluenceFactorInput => ({ kind: 'directional', label, dir: 'bull', weight });
const BASE: ConfluenceFactorInput[] = [bull('EMA', 30), bull('Order flow', 20)];

test('R1 a neutral 20 point RSI row dilutes the score toward 0, so a row with no data must not be in the list', () => {
  const without = computeConfluence(BASE).score; const withNeutral = computeConfluence([...BASE, { kind: 'directional', label: 'RSI', dir: 'neutral', weight: 20 }]).score;
  assert.equal(without, 100, 'two bullish factors are not 100'); assert.ok(withNeutral < without, `a neutral row did not dilute: ${withNeutral} vs ${without}`); assert.equal(withNeutral, Math.round((50 / 70) * 100));
});

test('R2 multiTfRsiFactor with three nulls is neutral at weight 20 (the guard in the component is what removes it)', () => {
  const f = multiTfRsiFactor(null, null, null); assert.equal(f.dir, 'neutral'); assert.equal(f.weight, 20);
});

/* RE-ANCHORED 28 Dec (row 241, PM 2026-12-28): "aligned means it": the factor votes only when AT LEAST TWO timeframes agree and NONE is against; one timeframe alone, or two against one, is neutral; always weight 20. A timeframe's own vote: above 57 bull, below 43 bear, 43 to 57 (both ends included) none; a missing value none. The table below is written from that sentence. */
test('R4 aligned means it: at least two timeframes agree and none is against; otherwise neutral; always weight 20', () => {
  const rows: Array<[[number | null, number | null, number | null], 'bull' | 'bear' | 'neutral']> = [
    [[70, 62, null], 'bull'], [[70, null, 80], 'bull'], [[null, 62, 80], 'bull'], [[70, 62, 80], 'bull'], [[70, 62, 50], 'bull'],     // two or three agree, none against
    [[30, 20, null], 'bear'], [[30, null, 20], 'bear'], [[30, 20, 50], 'bear'], [[30, 20, 10], 'bear'],
    [[70, null, null], 'neutral'], [[null, 62, null], 'neutral'], [[null, null, 80], 'neutral'], [[30, null, null], 'neutral'],     // one alone is not alignment (the old rule called these bull / bear)
    [[70, 62, 30], 'neutral'], [[30, 20, 70], 'neutral'], [[70, 30, null], 'neutral'],                                               // two against one, or one each way
    [[50, 50, 50], 'neutral'], [[57, 57, 57], 'neutral'], [[43, 43, 43], 'neutral'], [[57.01, 57.01, null], 'bull'], [[42.99, 42.99, null], 'bear'],   // 57 and 43 vote nothing, just beyond them votes
    [[null, null, null], 'neutral'],
  ];
  for (const [args, dir] of rows) { const f = multiTfRsiFactor(...args); assert.equal(f.weight, 20, `${JSON.stringify(args)}: weight`); assert.equal(f.dir, dir, `${JSON.stringify(args)}`); }
});

test('R3 the component builds the RSI row only when at least one of the three values is not null', () => {
  const src = readFileSync(new URL('../components/ConfluenceScore.tsx', import.meta.url), 'utf8');
  const m = /d\.rsi14 == null && d\.rsi1h == null && d\.rsi4h == null \? \[\] : \[multiTfRsiFactor\(d\.rsi14, d\.rsi1h, d\.rsi4h\)\]/.exec(src);
  assert.ok(m, 'the all-null guard before multiTfRsiFactor is not in ConfluenceScore.tsx');
  assert.equal((src.match(/multiTfRsiFactor\(/g) ?? []).length, 1, 'multiTfRsiFactor is called from more than one place: another path can still add a neutral row');
});
