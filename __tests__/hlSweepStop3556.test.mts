/* QA: #3556: the sweep stops when the venue limits us, holds 15 minutes, waits 2/5/15 minutes with no snapshot. The probes and the stand-in venue are in _hlSweepStop.mts; the PLANTED-DEFECT run (13 mutations of lib/hlSweep.ts, each must turn the named part red) is qa/tools/mutate-hlSweepStop3556.mts and is run by hand, not by npm test.
 *   T1 every account answers 429: 20 account requests and the sweep ends (at most 24); a good answer between misses ends the run of misses
 *   T2 after the stop, with a snapshot: nothing for 15 minutes (14 min: none), then one sweep (16 min: exactly one); the old snapshot is served, not replaced
 *   T3 no snapshot: the waits are 2, 5, 15 minutes
 *   T4 a failing first request, or a failing census read, also holds 15 minutes */
import test from 'node:test';
import assert from 'node:assert/strict';
import { stopProblems, loadReal, unhandled } from './_hlSweepStop.mts';

test('T1. every account answers 429: about 20 requests and the sweep ends (A); a good answer between misses is not stopped (D)', async () => {
  const before = unhandled.length;
  assert.deepEqual(await stopProblems(loadReal, ['A', 'D']), []);
  assert.equal(unhandled.length, before, `a rejection was left unhandled: ${String(unhandled.slice(before)[0])}`);
});
test('T2. after the stop, with a snapshot, nothing starts for 15 minutes, then one sweep; the old snapshot is served and not replaced (B)', async () => {
  assert.deepEqual(await stopProblems(loadReal, ['B']), []);
});
test('T3. after the stop with no snapshot the waits are 2, 5, 15 minutes (C)', async () => {
  assert.deepEqual(await stopProblems(loadReal, ['C3']), []);
});
test('T4. a failing first request, or a failing census read, also holds 15 minutes (E)', async () => {
  assert.deepEqual(await stopProblems(loadReal, ['E-meta', 'E-census']), []);
});

