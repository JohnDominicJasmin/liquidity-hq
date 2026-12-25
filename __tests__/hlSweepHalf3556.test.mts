/* QA: the Hyperliquid sweep after a run with under half good answers (owner's list 2026-12-25; the rules of #3556 stay). The probes and the stand-in venue are in _hlSweepStop.mts (halfProblems).
 *   U1 with a snapshot: an under-half sweep leaves the snapshot, and nothing starts for 15 minutes (2 and 14 minutes: none, 16: one)
 *   U2 with no snapshot: the first wait after an under-half sweep is 2 minutes
 *   R1 the half rule ceil(n/2) at n = 24, 25, 5, 2, 1: at least half replaces, one under does not */
import test from 'node:test';
import assert from 'node:assert/strict';
import { halfProblems, loadReal, unhandled } from './_hlSweepStop.mts';

test('U1. an under-half sweep does not replace the held snapshot and starts the 15 minute hold', async () => {
  const before = unhandled.length;
  assert.deepEqual(await halfProblems(loadReal, ['U-snap']), []);
  assert.equal(unhandled.length, before, `a rejection was left unhandled: ${String(unhandled.slice(before)[0])}`);
});
test('U2. with no snapshot an under-half sweep starts the 2 minute wait', async () => { assert.deepEqual(await halfProblems(loadReal, ['U-empty']), []); });
test('R1. at least ceil(n/2) good answers replace the snapshot, one fewer does not', async () => { assert.deepEqual(await halfProblems(loadReal, ['R']), []); });
