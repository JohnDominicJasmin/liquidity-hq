/* QA, PM 28 Dec: the label-gap cell counts an overlap from 2 px of height (overlapProblems(items, 2)); the default rule (more than 1 px) is unchanged for every other caller.
 * The numbers are the ones seen in the runs: 1.3 px (Entry box touching the S/R tag, accepted), and the faults the cell was written for: 7.0 px (a line name under "Wrong if"), 8.0 px (an S/R tag under Stop), 6.5 px.
 *   O1  1.3 px high: not counted at 2, counted by the default rule
 *   O2  exactly 2.0: counted; 1.9: not counted
 *   O3  7.0, 8.0 and 6.5 px: counted at 2 (so the old faults still turn the cell red)
 *   O4  an overlap that is only 1 px wide is never counted (the old width rule stays) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { overlapProblems, type Drawn } from '../qa/e2e/_labelOverlap.ts';

const box = (text: string, x0: number, y0: number, w: number, h: number): Drawn => ({ text, x0, y0, x1: x0 + w, y1: y0 + h } as Drawn);
/* two plain texts (not tags), the second one starting `dy` px above the bottom of the first, same x range, so the overlap is w x dy */
const pair = (dy: number, w = 40): Drawn[] => [box('EMA 200', 100, 100, w, 10), box('Wrong if $9,600', 100, 110 - dy, w, 10)];

test('O1. 1.3 px of height: not counted at 2, counted by the default rule', () => {
  assert.deepEqual(overlapProblems(pair(1.3), 2), [], 'a 1.3 px overlap must not count at 2'); assert.equal(overlapProblems(pair(1.3)).length, 1, 'CONTROL: the default rule still counts it');
});
test('O2. the edge: 2.0 counts, 1.9 does not', () => { assert.equal(overlapProblems(pair(2.0), 2).length, 1); assert.deepEqual(overlapProblems(pair(1.9), 2), []); });
test('O3. the old faults (7.0, 8.0, 6.5 px) still count', () => { for (const dy of [7.0, 8.0, 6.5, 5]) assert.equal(overlapProblems(pair(dy), 2).length, 1, `${dy} px must count`); });
test('O4. an overlap one pixel wide is never counted', () => { assert.deepEqual(overlapProblems([box('EMA 200', 100, 100, 40, 10), box('Wrong if', 139, 102, 40, 10)], 2), []); });
