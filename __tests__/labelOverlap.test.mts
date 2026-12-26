/* QA, check O of the matrix (qa/e2e/_labelOverlap.ts). Written rule (PM, 26 Dec): a price tag whose box paints over the text of another tag is a fault, whatever the order; labels must not overlap; no exception list.
 *   T1 the pair measured in the 4h cells (R $71,109 above S $69,884, text boxes 11 px apart, tag boxes 13 px high): the lower tag's box crosses the upper text? by the measured numbers  T2 two tags far apart are clear
 *   T3 PLANTED: an R tag put on an S tag (same place) is flagged  T4 two tags with the SAME text at different heights are both kept and judged  T5 plain labels: glyph against glyph  T6 the same drawing twice is not a pair */
import test from 'node:test';
import assert from 'node:assert/strict';
import { overlapProblems, type Drawn } from '../qa/e2e/_labelOverlap.ts';

const tag = (text: string, y0: number, h = 9): Drawn => ({ text, x0: 809, x1: 847, y0, y1: y0 + h });
test('T1. tags on a 9 px pitch (tag box 13 px high crosses the next text by 2 px) are flagged; on an 11 px pitch the box only touches the next text and is not', () => {
  assert.equal(overlapProblems([tag('R $71,109', 27), tag('S $69,884', 36)]).length, 1, '9 px pitch');
  assert.deepEqual(overlapProblems([tag('R $71,109', 27), tag('S $69,884', 38)]), [], '11 px pitch: touching, not covering');
});
test('T2. tags 20 px apart are clear', () => assert.deepEqual(overlapProblems([tag('R $72,263', 16), tag('S $67,960', 40)]), []));
test('T3. PLANTED: an R tag on an S tag is flagged', () => { assert.equal(overlapProblems([tag('R $70,000', 40), tag('S $70,010', 41)]).length, 1); });
test('T4. two tags with the same text at different heights are both judged', () => {
  assert.equal(overlapProblems([tag('S $69,884', 40), tag('S $69,884', 42)]).length, 1, 'same text, 2 px apart: a pair');
  assert.deepEqual(overlapProblems([tag('S $69,884', 40), tag('S $69,884', 80)]), [], 'same text, far apart: clear');
});
test('T5. plain labels: glyph against glyph (5 px gap clear, 3 px overlap flagged)', () => {
  const l = (t: string, y0: number): Drawn => ({ text: t, x0: 600, x1: 680, y0, y1: y0 + 10 });
  assert.deepEqual(overlapProblems([l('NY open $70,013', 100), l('Wrong if $69,572', 115)]), []); assert.equal(overlapProblems([l('NY open $70,013', 100), l('Wrong if $69,572', 107)]).length, 1);
});
test('T6. the same drawing seen twice is not a pair', () => assert.deepEqual(overlapProblems([tag('R $72,263', 16), tag('R $72,263', 16)]), []));
