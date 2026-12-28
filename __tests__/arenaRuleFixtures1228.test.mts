/* FIXTURE PROOFS for the new Arena signal rules (QA, 28 Dec): before any case is asked of the app, each hand-made case is run through the oracle written from the build order's words (qa/fixtures/arenaRules1228.ts):
 *   - a positive case gives the expected direction and the expected stop;
 *   - a negative case gives no signal, and gives one when the single condition it is built to break is switched off (so it fails for that reason only);
 *   - the mirrored case (Sell) says the mirrored thing.
 * Green now: these prove the cases, not the app. The app's answers are in arenaRules1228.test.mts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buyCases, cvdCases, mirrored, type Case } from '../qa/fixtures/arenaRulesCases1228.ts';
import { emaStackSignals, crossSignals, cvdSignals, lastOnly } from '../qa/fixtures/arenaRules1228.ts';

const answer = (c: Case, off: string[] = []) => { const n = c.candles.length; const s = c.rule === 'ema_stack' ? lastOnly(emaStackSignals(c.candles, off), n) : c.rule === 'ema_cross' ? lastOnly(crossSignals(c.candles, off), n) : lastOnly(cvdSignals(c.candles, off), n); return s ? { dir: s.dir, stop: s.stop } : null; };
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
for (const base of [...buyCases(), ...cvdCases()]) for (const c of [base, mirrored(base)]) test(`fixture ${c.id}: ${c.what}`, () => {
  const got = answer(c);
  if (c.expect) { assert.ok(got, `${c.id}: the oracle gives no signal`); assert.equal(got.dir, c.expect.dir, `${c.id}: direction`); assert.ok(near(got.stop, c.expect.stop), `${c.id}: stop ${got.stop} vs ${c.expect.stop}`); }
  else { assert.equal(got, null, `${c.id}: the oracle gives a signal where there should be none`); if (c.off) { const w = answer(c, c.off); assert.ok(w, `${c.id}: with "${c.off.join(', ')}" switched off the oracle must signal (the case must fail for that reason only)`); } }
});
