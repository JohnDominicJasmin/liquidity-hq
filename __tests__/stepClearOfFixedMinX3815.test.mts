/* QA, #3815 "Tests to add": a strategy line's name stays beside its own line while a trade box is open: the walk to the LEFT stops at the name's own place (minX = its own x). lib/lineLabelPlacement.ts stepClearOfFixed runs for real.
 *   M1  minX equal to the label's x, the place itself and 1.5 heights up and down taken (a full-height wall over the label): null, and never an x below minX
 *   M2  the same label with a free place up: that place, at its own x (it moves up, it does not walk left)
 *   M3  CONTROL: with minX far to the left (the old behaviour while a box is open) the same wall sends the name LEFT, onto the candles: so M1's null is the fix, not the absence of any free place
 *   M4  a free place down when up is taken: down, at its own x */
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepClearOfFixed, TAG_STEP_GAP, type PaneBox } from '../lib/lineLabelPlacement.ts';

const W = 400, H = 300;
const L = { x: 200, cy: 150, w: 60, h: 16 };
const wall: PaneBox[] = [{ x: 150, y: 1, w: 250, h: H - 2 }];   /* a full-height wall from x 150: no height is free, and the label stands inside it */
const lineY = () => 150;

test('M1. minX = the label\'s own x, no place up or down: null, never an x below minX', () => {
  const r = stepClearOfFixed({ ...L, lineY, minX: L.x }, wall, [], W, H);
  assert.equal(r, null, `the name was moved to ${JSON.stringify(r)} although every place at or right of its own x is taken`);
});
test('M2. minX = its own x with a free place up: that place, at its own x', () => {
  const fixed: PaneBox[] = [{ x: 190, y: 142, w: 90, h: 16 }];   /* covers cy 142..158: the label's own place */
  const r = stepClearOfFixed({ ...L, lineY, minX: L.x }, fixed, [], W, H)!;
  assert.ok(r, 'no place found although up is free'); assert.equal(r.x, L.x, 'it left its own x'); assert.ok(r.cy < L.cy, `it did not go up (cy ${r.cy})`); assert.ok(L.cy - r.cy <= 1.5 * L.h + 1e-9, 'more than 1.5 label heights');
  assert.ok(r.x >= L.x, 'an x below minX');
});
test('M3. CONTROL: with minX far left the same wall sends the name left, over the candles', () => {
  const r = stepClearOfFixed({ ...L, lineY, minX: 20 }, wall, [], W, H);
  assert.ok(r && r.x < L.x, `the control did not walk left (${JSON.stringify(r)}): M1 would prove nothing`);
  const box = (x: number, cy: number): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
  const b = box(r!.x, r!.cy); assert.equal(b.x < wall[0].x + wall[0].w + TAG_STEP_GAP && wall[0].x < b.x + b.w + TAG_STEP_GAP && b.y < wall[0].y + wall[0].h + TAG_STEP_GAP && wall[0].y < b.y + b.h + TAG_STEP_GAP, false, 'the walked-to place is clear of the wall');
});
test('M4. up taken, down free: down at its own x', () => {
  const fixed: PaneBox[] = [{ x: 190, y: 142, w: 90, h: 16 }];
  const r = stepClearOfFixed({ ...L, lineY, minX: L.x }, fixed, [{ x: 150, y: 100, w: 200, h: 40 }], W, H)!;
  assert.ok(r, 'no place found although down is free'); assert.equal(r.x, L.x); assert.ok(r.cy > L.cy, `it did not go down (cy ${r.cy})`);
});
