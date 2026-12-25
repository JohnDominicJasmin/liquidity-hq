/* QA TOOL, run by hand: the planted defects of #3556's stop and hold. Each mutation of lib/hlSweep.ts must turn the named part of the probe red; the unmodified file passes (hlSweepStop3556.test.mts).
 *   node --import ./qa/alias-register.mjs qa/tools/mutate-hlSweepStop3556.mts */
import { writeFileSync, rmSync } from 'node:fs';
import assert from 'node:assert/strict';
import { stopProblems, loadFile, read } from '../../__tests__/_hlSweepStop.mts';

const sweep = read('lib/hlSweep.ts'); const made: string[] = [];
const mutate = (from: string, to: string, name: string) => { const o = sweep.replace(from, () => to); assert.notEqual(o, sweep, `mutation did not apply: ${name}`); return o; };
const STOP = 'if (failsInARow >= STOP_AFTER_FAILS) { holdAfterMiss(); return; }';
const muts: Array<[string, string, string, string[]]> = [
  ['no stop at all', STOP, '/* no stop */', ['A']],
  ['stop after 8 misses', 'const STOP_AFTER_FAILS = 20;', 'const STOP_AFTER_FAILS = 8;', ['A']],
  ['stop after 40 misses', 'const STOP_AFTER_FAILS = 20;', 'const STOP_AFTER_FAILS = 40;', ['A']],
  ['the stop sets no hold', STOP, 'if (failsInARow >= STOP_AFTER_FAILS) { return; }', ['B']],
  ['the hold is 5 minutes', 'const HOLD_MS = 15 * 60 * 1000;', 'const HOLD_MS = 5 * 60 * 1000;', ['B']],
  ['the hold is 30 minutes', 'const HOLD_MS = 15 * 60 * 1000;', 'const HOLD_MS = 30 * 60 * 1000;', ['B']],
  ['the stop drops the old snapshot', STOP, 'if (failsInARow >= STOP_AFTER_FAILS) { holdAfterMiss(); snap = null; return; }', ['B']],
  ['with a snapshot the wait is the short ladder', 'if (!snap) { wait', 'if (true) { wait', ['B']],
  ['a good answer does not end the run of misses', 'failsInARow = ok === okBefore ? failsInARow + batch.length : 0;', 'failsInARow = ok === okBefore ? failsInARow + batch.length : failsInARow;', ['D']],
  ['no wait ladder (15 at once)', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [HOLD_MS, HOLD_MS, HOLD_MS];', ['C1']],
  ['ladder starts at 1 minute', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [1 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', ['C1']],
  ['ladder second step is 3 minutes', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 5 * 60 * 1000, HOLD_MS];', 'const EMPTY_HOLDS_MS = [2 * 60 * 1000, 3 * 60 * 1000, HOLD_MS];', ['C2']],
  ['a failing first request or census read sets no hold', 'sweep().catch(() => { holdAfterMiss(); /* the next try waits */ })', 'sweep().catch(() => { /* the next try waits */ })', ['E-meta', 'E-census']],
];
let failed = 0;
try {
  for (const [name, from, to, parts] of muts) {
    const file = `lib/.mut-stop-${made.length}.ts`; made.push(file); writeFileSync(new URL(`../../${file}`, import.meta.url), mutate(from, to, name));
    const bad = await stopProblems(() => loadFile(file), parts);
    console.log(`${bad.length ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name} (${parts.join(',')})${bad.length ? ': ' + bad[0].slice(0, 110) : ''}`);
    if (!bad.length) failed++;
  }
} finally { for (const f of made) rmSync(new URL(`../../${f}`, import.meta.url), { force: true }); }
console.log(failed ? `${failed} planted defect(s) NOT caught` : `all ${muts.length} planted defects caught`);
process.exit(failed ? 1 : 0);
