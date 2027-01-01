/* QA, row 353 (PM, 1 Jan; #3787): a level label keeps off the strategy's past and forming Buy / Sell marks (lib/lineLabelPlacement.ts stepClearOfMarks, and its call in components/KLineProChart.tsx levelLabelLayout). The real function runs on boxes; the component's call is read as text.
 * Label box: 60 x 14, the pane 800 x 300, TAG_STEP_GAP 2, TAG_STEP_X 4 (written out below, not read from the file).
 *   M1 no mark on its place: the place, unchanged, whatever marks, fixed places and other boxes stand elsewhere
 *   M2 a mark on it: up or down, nearest first, up before down, the centre moves at most 1.5 label heights (21 px), clear of the mark by 2 px, inside the pane
 *   M3 up or down never across its own line: a step that would leave the box straddling its line is not taken
 *   M4 no free height: along its own line, to the left first, just above its line (else just below), at the first place clear of the mark by 2 px
 *   M5 the left is not open (minX): the right of the mark, the level's line runs on
 *   M6 nothing free anywhere: null (the caller keeps the label where it was)
 *   M7 fixed places and the other labels are never landed on, and the inputs are not changed
 *   W1 the component: levelLabelLayout hands it strategyMarkBoxes(chart), the fixed places, and the placed labels + the later labels' planned boxes + the drawn tags; a null keeps the place (the label is never hidden for a mark)
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepClearOfMarks, type PaneBox } from '../lib/lineLabelPlacement.ts';

const W = 800, H = 300;
const L = (over: Partial<{ x: number; cy: number; lineY: (x: number) => number; minX: number }> = {}) => ({ x: 200, cy: 100, w: 60, h: 14, lineY: () => 100, minX: 1, ...over });
const box = (x: number, y: number, w: number, h: number): PaneBox => ({ x, y, w, h });

test('M1. no mark on its place: the place, unchanged', () => {
  assert.deepEqual(stepClearOfMarks(L(), [], [], [], W, H), { x: 200, cy: 100 });
  assert.deepEqual(stepClearOfMarks(L(), [box(400, 90, 40, 20)], [box(10, 10, 50, 10)], [box(100, 50, 30, 10)], W, H), { x: 200, cy: 100 }, 'marks, a fixed place and another label stand elsewhere');
  assert.deepEqual(stepClearOfMarks(L(), [box(260, 90, 40, 20)], [], [], W, H), { x: 200, cy: 100 }, 'a mark that only touches the box edge (x 260) is not on it');
});

test('M2. a mark on it: up or down, nearest first, up before down', () => {
  /* the mark covers y 93 to 107 over the label (y 93 to 107): up needs box bottom <= 93 - 2 = 91, cy 84, 16 px */
  assert.deepEqual(stepClearOfMarks(L({ lineY: () => 400 }), [box(190, 93, 80, 14)], [], [], W, H), { x: 200, cy: 84 }, 'up first at 16 px');
  /* something above: the other side, 16 px down: box top >= 107 + 2 = 109, cy 116 */
  assert.deepEqual(stepClearOfMarks(L({ lineY: () => 400 }), [box(190, 93, 80, 14)], [], [box(190, 60, 80, 30)], W, H), { x: 200, cy: 116 }, 'the up place is taken by another label: down');
  /* a mark only over the lower half: the label moves 9 px up (box bottom 98), a smaller step than to the other side */
  assert.deepEqual(stepClearOfMarks(L({ lineY: () => 400 }), [box(190, 100, 80, 14)], [], [], W, H), { x: 200, cy: 91 }, 'nearest free height');
  const far = stepClearOfMarks(L({ lineY: () => 400 }), [box(190, 93, 80, 14)], [], [box(190, 60, 80, 30), box(190, 109, 80, 40)], W, H);
  assert.ok(far === null || Math.abs(far.cy - 100) > 21 || far.x !== 200, 'never a vertical step of more than 1.5 heights (21 px)');
});

test('M3. up or down never across its own line', () => {
  /* the mark covers y 100 to 114 (the lower half of the label); the line is at y 90: the step 9 px up (box 84 to 98) would straddle it, and so would every step up to 16 px; the first place is 17 px UP (cy 83, box 76 to 90, wholly above its line); the way down (cy 123, 23 px) is beyond 1.5 heights */
  assert.deepEqual(stepClearOfMarks(L({ lineY: () => 90 }), [box(190, 100, 80, 14)], [], [], W, H), { x: 200, cy: 83 });
  /* the same mark with the line far away: the short step up */
  assert.deepEqual(stepClearOfMarks(L({ lineY: () => 400 }), [box(190, 100, 80, 14)], [], [], W, H), { x: 200, cy: 91 });
});

test('M4. no free height: along its own line to the left, just above its line', () => {
  /* a mark over the whole column x 190 to 270: the first clear place to the left is x 128 (right edge 188, 2 px from the mark), 72 px; just above the line y 100: cy 100 - (7 + 2) = 91 */
  assert.deepEqual(stepClearOfMarks(L(), [box(190, 0, 80, H)], [], [], W, H), { x: 128, cy: 91 });
  /* just above is taken: just below the line, cy 109 */
  assert.deepEqual(stepClearOfMarks(L(), [box(190, 0, 80, H)], [], [box(100, 75, 100, 20)], W, H), { x: 128, cy: 109 });
});

test('M5. the left is not open: the right of the mark', () => {
  assert.deepEqual(stepClearOfMarks(L({ minX: 200 }), [box(190, 0, 80, H)], [], [], W, H), { x: 272, cy: 91 });
});

test('M6. nothing free: null', () => {
  assert.equal(stepClearOfMarks(L(), [box(0, 0, W, H)], [], [], W, H), null);
  assert.equal(stepClearOfMarks(L({ lineY: () => NaN }), [box(190, 0, 80, H)], [], [], W, H), null, 'a line that is not drawn there offers no place along it');
});

test('M7. fixed places and other labels are never landed on; the inputs are not changed', () => {
  const marks = [box(190, 93, 80, 14)], fixed = [box(190, 60, 80, 30)], others = [box(190, 109, 80, 40)];
  const snap = JSON.stringify([marks, fixed, others]);
  const r = stepClearOfMarks(L(), marks, fixed, others, W, H);
  assert.ok(r, 'a place exists along the line');
  const b = box(r!.x, r!.cy - 7, 60, 14);
  const hitsBox = (a: PaneBox, c: PaneBox) => a.x < c.x + c.w + 2 && c.x < a.x + a.w + 2 && a.y < c.y + c.h + 2 && c.y < a.y + a.h + 2;
  for (const o of [...marks, ...fixed, ...others]) assert.equal(hitsBox(b, o), false, `the place ${JSON.stringify(r)} lands on ${JSON.stringify(o)}`);
  assert.equal(JSON.stringify([marks, fixed, others]), snap, 'the boxes were changed');
});

test('W1. the component hands it the marks, the fixed places and the neighbours, and keeps the place on null', () => {
  const src = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const i = src.indexOf('stepClearOfMarks({'); assert.ok(i > 0, 'stepClearOfMarks is not called in the component');
  const call = src.slice(i, i + 400);
  assert.match(call, /minX: q\.ox \}, marks, fixed, \[\.\.\.placedBoxes, \.\.\.later, \.\.\.drawnTags\], W, paneH\);/, 'the call does not pass marks, fixed, and placed + later + drawn tags');
  assert.match(src, /const marks = strategyMarkBoxes\(chart\);/, 'the marks are not the strategy marks');
  const seg = src.slice(i, src.indexOf('placedBoxes.push(boxAt(x, base, q.k));', i));
  assert.match(seg, /if \(at\) \{[\s\S]*?x = at\.x; base = at\.cy \+ \(LINE_LABEL_H \/ 2 - 1\);/, 'a found place is taken');
  assert.doesNotMatch(seg, /hidden/, 'a mark takes a label away (hidden) - the label must stay');
  assert.match(src.slice(src.lastIndexOf('const later: PaneBox[] = [];', i), i), /for \(let j = i \+ 1; j < items\.length; j\+\+\) later\.push\(plannedBox\(j\)\);/, 'the later labels are not counted at their planned places');
});
