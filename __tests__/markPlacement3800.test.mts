/* QA, #3800 (row 372): EVERY MARK CAN BE SEEN. The REAL markShiftClear and boxesMeet (lib/markPlacement.ts) run; the expectations are worked out here from the PR's words: a mark whose drawn box meets a NEWER mark's drawn box moves up or down until it is just clear of it (2 px), to the side its own price lies on; the newest never moves; a mark that meets nothing stays exactly where it was.
 *   P1  nothing met: 0, far apart, no rivals, and boxes that only touch at the gap's edge
 *   P2  the same price (or nearly): just clear by 2 px, up when the mark's price lies above the rival's centre, down when below
 *   P3  the pane's top and bottom edge: the other side is taken when the first would leave the pane, and the box stays inside
 *   P4  a chain of three in a row: no two of the drawn boxes meet, the newest stays, every box is inside the pane
 *   P5  far apart in price: nothing moves, whatever the number of marks
 *   P6  the rule is symmetric in the gap: gap 0 lets two boxes that abut stay, gap 2 does not
 * WHAT THIS CANNOT PROVE: the drawn boxes on the chart (the runner spec reads them at 390, 768 and 1280 px). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { markShiftClear, boxesMeet, MARK_CLEAR_GAP } from '../lib/markPlacement.ts';

type Box = { x: number; y: number; w: number; h: number };
const box = (x: number, y: number, w = 60, h = 20): Box => ({ x, y, w, h });
const moved = (b: Box, dy: number): Box => ({ ...b, y: b.y + dy });
const PANE = 400;

test('P1. nothing met: 0', () => {
  assert.equal(MARK_CLEAR_GAP, 2);
  assert.equal(markShiftClear(box(100, 100), [], 110, PANE), 0, 'no rivals');
  assert.equal(markShiftClear(box(100, 100), [box(100, 200)], 110, PANE), 0, 'far apart in y');
  assert.equal(markShiftClear(box(100, 100), [box(400, 100)], 110, PANE), 0, 'far apart in x');
  assert.equal(markShiftClear(box(100, 100), [box(100, 122)], 110, PANE), 0, 'exactly the gap apart is clear: a box that ends 2 px above the next does not move');
  assert.equal(markShiftClear(box(100, 100), [box(100, 121)], 110, PANE) !== 0, true, 'one px inside the gap meets');
});

test('P2. the same price: just clear by 2 px, on the side the price lies on', () => {
  const rival = box(100, 100);                                         // y 100..120, centre 110
  const up = markShiftClear(box(100, 105), [rival], 101, PANE);        // price above the rival's centre: up
  assert.equal(105 + up + 20 + MARK_CLEAR_GAP, 100, `up: the moved box must end exactly 2 px above the rival (moved by ${up})`); assert.equal(boxesMeet(moved(box(100, 105), up), rival), false);
  const down = markShiftClear(box(100, 105), [rival], 125, PANE);      // price below: down
  assert.equal(105 + down, 100 + 20 + MARK_CLEAR_GAP, `down: the moved box must start exactly 2 px under the rival (moved by ${down})`); assert.equal(boxesMeet(moved(box(100, 105), down), rival), false);
  assert.ok(up < 0 && down > 0, 'up is negative, down positive');
  const same = markShiftClear(box(100, 110), [rival], 110, PANE); assert.ok(same < 0, 'a price exactly at the centre goes up'); assert.equal(110 + same + 20 + MARK_CLEAR_GAP, 100);
});

test('P3. the top and the bottom edge: the other side when the first would leave the pane', () => {
  const top = markShiftClear(box(100, 12), [box(100, 10)], 11, PANE);               // price above the rival: up would be -12, out of the pane
  assert.ok(top > 0, 'at the top edge the mark goes down'); const tb = moved(box(100, 12), top); assert.ok(tb.y >= 1 && !boxesMeet(tb, box(100, 10)), `the box is inside the pane and clear (y ${tb.y})`);
  const bottom = markShiftClear(box(100, PANE - 32), [box(100, PANE - 30)], PANE - 10, PANE); const bb = moved(box(100, PANE - 32), bottom);   // price below: down would run out of the pane
  assert.ok(bottom < 0, 'at the bottom edge the mark goes up'); assert.ok(bb.y + bb.h <= PANE - 1 && !boxesMeet(bb, box(100, PANE - 30)), `the box is inside the pane and clear (bottom ${bb.y + bb.h})`);
  const wedged = markShiftClear(box(100, 10), [box(100, 1, 60, 20), box(100, 22, 60, 20)], 20, 45); assert.ok(Number.isFinite(wedged), 'no room either side: an answer, not a loop');
});

test('P4. a chain of three in a row: no two boxes meet', () => {
  const newest = box(100, 100), mid0 = box(100, 104), old0 = box(100, 108);
  const midDy = markShiftClear(mid0, [newest], 100, PANE); const mid = moved(mid0, midDy);
  const oldDy = markShiftClear(old0, [newest, mid], 100, PANE); const old = moved(old0, oldDy);
  const all = [newest, mid, old]; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) assert.equal(boxesMeet(all[i], all[j]), false, `boxes ${i} and ${j} meet (${all[i].y}, ${all[j].y})`);
  for (const b of all) assert.ok(b.y >= 1 && b.y + b.h <= PANE - 1, `a box left the pane (${b.y})`); assert.equal(newest.y, 100, 'the newest mark never moves');
  /* the same three with the prices below the box: they go down, in a row */
  const m2 = moved(mid0, markShiftClear(mid0, [newest], 130, PANE)); const o2 = moved(old0, markShiftClear(old0, [newest, m2], 130, PANE));
  for (const [a, b] of [[newest, m2], [newest, o2], [m2, o2]] as const) assert.equal(boxesMeet(a, b), false, 'the three going down meet');
  assert.ok(m2.y > newest.y && o2.y > m2.y, 'going down, each older mark lies further down');
});

test('P5. far apart in price: nothing moves', () => {
  const marks = [box(100, 40), box(100, 140), box(100, 240), box(100, 340)];
  marks.forEach((m, i) => assert.equal(markShiftClear(m, marks.slice(i + 1), m.y + 10, PANE), 0, `mark ${i}`));
});

test('P6. the gap: boxes that abut stay at gap 0 and move at gap 2', () => {
  const a = box(100, 100), b = box(100, 120);           // a ends where b begins
  assert.equal(boxesMeet(a, b, 0), false); assert.equal(boxesMeet(a, b, 2), true);
  assert.equal(markShiftClear(a, [b], 105, PANE, 0), 0, 'at gap 0 nothing moves'); assert.notEqual(markShiftClear(a, [b], 105, PANE, 2), 0, 'at gap 2 it moves');
});
