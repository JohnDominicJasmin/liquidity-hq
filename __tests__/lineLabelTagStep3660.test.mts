/* QA, #3660 (a strategy line's label stays next to its own line when S/R tags reach it). The tag step (lib/lineLabelPlacement.ts stepClearOfTags) is pure, so it is held here to the rule WRITTEN BY THE PM (27 Dec), with geometry worked out in this file, not read off the module:
 *   G1  with no tag, every label is kept exactly (x, cy, 'kept')
 *   G2  a label no tag reaches (touched false), on no tag, covered by no moved label, is kept exactly even when tags stand elsewhere
 *   G3  a label a tag reaches that is in fact clear is kept; one that is not clear moves
 *   G4  a moved label (vertical / left / column) is clear of every tag and of every other final box by the gap (2 px)
 *   G5  UP / DOWN LIMIT (PM: 24 px): a free height within 24 px is taken as a vertical move, nearest first, up before down; a vertical move is never longer than 24 px
 *   G6  LEFT only when no height within 24 px is free; it stays beside its own line (just above, else just below) and not left of minX
 *   G7  'stuck' only when the whole column has no free height, and then it stays where it was
 *   G8  polylineYAt is linear between the points and NaN outside the span
 * The values are the PM's: gap 2 px, label height as given by each case, limit 24 px up or down. Random scenes use a fixed generator; every cell was shown red by a planted fault. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { stepClearOfTags, polylineYAt, type PaneBox, type StackLabel } from '../lib/lineLabelPlacement.ts';

const GAP = 2, MAX_VERTICAL = 24;
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const boxOf = (l: { x: number; cy: number; w: number; h: number }): PaneBox => ({ x: l.x, y: l.cy - l.h / 2, w: l.w, h: l.h });
/** two boxes closer than `gap` (touching counts as inside the gap) */
const near = (a: PaneBox, b: PaneBox, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const PANE_H = 400;
const flatLine = (y: number) => () => y;
const mk = (x: number, cy: number, o: Partial<StackLabel> = {}): StackLabel => ({ x, cy, w: 70, h: 16, touched: true, lineY: flatLine(cy), minX: 4, ...o });

test('G1. with no tag every label is kept exactly', () => {
  const r = rng(1);
  for (let n = 0; n < 200; n++) {
    /* labels the way the old stack leaves them: none on another (24 px apart at the least) */
    const labels = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => mk(100 + Math.round(r() * 300), 40 + i * 70 + Math.round(r() * 30), { touched: r() < 0.5 }));
    const out = stepClearOfTags(labels, [], PANE_H);
    out.forEach((o, i) => { assert.equal(o.moved, 'kept', `label ${i}`); assert.equal(o.x, labels[i].x); assert.equal(o.cy, labels[i].cy); });
  }
});

test('G2. a label no tag reaches, on no tag and covered by no moved label, is kept exactly even with tags elsewhere', () => {
  const tags: PaneBox[] = [{ x: 400, y: 60, w: 60, h: 14 }, { x: 400, y: 80, w: 60, h: 14 }, { x: 400, y: 100, w: 60, h: 14 }];
  const L = mk(200, 250, { touched: false });   // far from every tag
  const out = stepClearOfTags([L], tags, PANE_H);
  assert.deepEqual(out[0], { x: 200, cy: 250, moved: 'kept' });
  /* CONTROL: the same label drawn ON a tag is not kept in place, whatever its flag says */
  const onTag = stepClearOfTags([mk(410, 87, { touched: false })], tags, PANE_H);
  assert.notEqual(onTag[0].moved, 'kept', 'a label drawn on a tag stays on it');
});

test('G3. a label a tag reaches that is in fact clear is kept; one that is not clear moves', () => {
  const tag: PaneBox = { x: 300, y: 100, w: 60, h: 14 };
  const clear = stepClearOfTags([mk(200, 100, { touched: true })], [tag], PANE_H); assert.equal(clear[0].moved, 'kept'); assert.equal(clear[0].cy, 100);   // beside the tag column, left of it
  const covered = stepClearOfTags([mk(290, 107, { touched: true })], [tag], PANE_H); assert.notEqual(covered[0].moved, 'kept');
});

test('G4. a moved label is clear of every tag and of every other final box by the gap', () => {
  const r = rng(7); let movedCount = 0;
  for (let n = 0; n < 400; n++) {
    const tags: PaneBox[] = Array.from({ length: Math.floor(r() * 7) }, () => ({ x: 380 + Math.round(r() * 20), y: 40 + Math.round(r() * 300), w: 60, h: 14 }));
    const labels = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, i) => mk(300 + Math.round(r() * 100), 60 + i * 20 + Math.round(r() * 200), { lineY: (x) => 150 + (x - 300) * 0.1 }));
    const out = stepClearOfTags(labels, tags, PANE_H); const finals = out.map((o, i) => boxOf({ x: o.x, cy: o.cy, w: labels[i].w, h: labels[i].h }));
    out.forEach((o, i) => {
      if (o.moved === 'kept' || o.moved === 'stuck') return; movedCount++;
      for (const t of tags) assert.ok(!near(finals[i], t, GAP), `scene ${n} label ${i} (${o.moved}) is within ${GAP} px of a tag`);
      finals.forEach((f, j) => { if (j !== i) assert.ok(!near(finals[i], f, GAP), `scene ${n} label ${i} (${o.moved}) is within ${GAP} px of label ${j}`); });
      assert.ok(finals[i].y >= 1 && finals[i].y + finals[i].h <= PANE_H - 1 && finals[i].x >= 1, `scene ${n} label ${i} left the pane`);
    });
  }
  assert.ok(movedCount > 100, 'CONTROL: the scenes move labels (so the cell can fail)');
});

test('G5. up / down limit: a free height within 24 px is a vertical move, nearest first, up before down; never longer than 24 px', () => {
  /* a tag across the label's place; free heights (label 16 high, gap 2) start 18 px away, up or down: within 24 */
  const tag: PaneBox = { x: 60, y: 92, w: 60, h: 16 };   // covers y 92..108; the label at cy 100, x 60..130
  const r = stepClearOfTags([mk(60, 100, { touched: true, minX: 60 })], [tag], PANE_H);
  assert.equal(r[0].moved, 'vertical', 'a free height 18 px away (within 24 px) is taken before going left');
  assert.equal(r[0].cy, 100 - 18, 'nearest first, up before down');
  /* the lower side only: block the upper */
  const up: PaneBox = { x: 60, y: 60, w: 60, h: 30 };
  const r2 = stepClearOfTags([mk(60, 100, { touched: true, minX: 60 })], [tag, up], PANE_H);
  assert.equal(r2[0].moved, 'vertical'); assert.equal(r2[0].cy, 100 + 18, 'down when up is taken');
  /* never longer than 24 px, on random scenes */
  const g = rng(11);
  for (let n = 0; n < 400; n++) {
    const tags: PaneBox[] = Array.from({ length: 1 + Math.floor(g() * 6) }, () => ({ x: 50 + Math.round(g() * 30), y: 40 + Math.round(g() * 300), w: 60, h: 14 }));
    const L = mk(60 + Math.round(g() * 20), 80 + Math.round(g() * 240), { minX: 60 });
    const o = stepClearOfTags([L], tags, PANE_H)[0];
    if (o.moved === 'vertical') assert.ok(Math.abs(o.cy - L.cy) <= MAX_VERTICAL, `scene ${n}: a vertical move of ${Math.abs(o.cy - L.cy)} px`);
  }
});

test('G6. left only when no height within 24 px is free; beside its own line; not left of minX', () => {
  /* a tall stack of tags right on the label: no free height within 24 px up or down */
  const tags: PaneBox[] = Array.from({ length: 9 }, (_, k) => ({ x: 300, y: 60 + k * 16, w: 60, h: 15 }));   // y 60..203 almost solid
  const L = mk(300, 130, { touched: true, minX: 100, lineY: () => 130 });
  const o = stepClearOfTags([L], tags, PANE_H)[0];
  assert.equal(o.moved, 'left', 'no height within 24 px is free: it goes left along its line');
  assert.ok(o.x < 300 && o.x >= 100, 'left of its place, not past minX');
  assert.equal(o.x, 228, 'the FIRST free place going left in 4 px steps: the box must end 2 px before the tags (x + 70 + 2 <= 300), the largest 4-step x that does is 228');
  const b = boxOf({ x: o.x, cy: o.cy, w: L.w, h: L.h });
  assert.ok(Math.abs(o.cy - 130) <= L.h / 2 + GAP + L.h, 'beside its own line (within one label height of it)');
  for (const t of tags) assert.ok(!near(b, t, GAP), 'clear of every tag');
  /* and whenever the result is left, no free height within 24 px existed (own oracle) */
  const g = rng(23); let lefts = 0;
  for (let n = 0; n < 500; n++) {
    const ts: PaneBox[] = Array.from({ length: 2 + Math.floor(g() * 9) }, () => ({ x: 280 + Math.round(g() * 30), y: 60 + Math.round(g() * 120), w: 60, h: 14 }));
    const l = mk(290 + Math.round(g() * 20), 100 + Math.round(g() * 60), { minX: 80, lineY: () => 130 });
    const res = stepClearOfTags([l], ts, PANE_H)[0]; if (res.moved !== 'left') continue; lefts++;
    for (let d = 0; d <= MAX_VERTICAL; d++) for (const s of d === 0 ? [0] : [-1, 1]) {
      const bb = boxOf({ x: l.x, cy: l.cy + s * d, w: l.w, h: l.h });
      const free = bb.y >= 1 && bb.y + bb.h <= PANE_H - 1 && !ts.some((t) => near(bb, t, GAP));
      assert.ok(!free, `scene ${n}: went left although the height ${s * d} px was free`);
    }
  }
  assert.ok(lefts > 20, 'CONTROL: the scenes send labels left');
});

test('G7. stuck only when the whole column has no free height, and then it stays where it was', () => {
  const wall: PaneBox[] = Array.from({ length: 30 }, (_, k) => ({ x: 0, y: k * 14, w: 600, h: 14 }));   // the pane is one solid wall
  const L = mk(200, 150, { touched: true, minX: 4 });
  const o = stepClearOfTags([L], wall, PANE_H)[0]; assert.equal(o.moved, 'stuck'); assert.equal(o.x, 200); assert.equal(o.cy, 150);
  const g = rng(31);
  for (let n = 0; n < 300; n++) {
    const ts: PaneBox[] = Array.from({ length: Math.floor(g() * 12) }, () => ({ x: 150 + Math.round(g() * 100), y: Math.round(g() * 380), w: 60, h: 14 }));
    const l = mk(180 + Math.round(g() * 40), 40 + Math.round(g() * 300), { minX: 170 });
    const res = stepClearOfTags([l], ts, PANE_H)[0]; if (res.moved !== 'stuck') continue;
    for (let cy = 9; cy <= PANE_H - 9; cy++) { const bb = boxOf({ x: l.x, cy, w: l.w, h: l.h }); assert.ok(ts.some((t) => near(bb, t, GAP)), `scene ${n}: stuck although the height ${cy} was free`); }
  }
});

test('G8. polylineYAt is linear between the points and NaN outside the span', () => {
  const pts = [{ x: 10, y: 100 }, { x: 110, y: 50 }, { x: 210, y: 80 }];
  assert.equal(polylineYAt(pts, 10), 100); assert.equal(polylineYAt(pts, 110), 50); assert.equal(polylineYAt(pts, 210), 80);
  assert.equal(polylineYAt(pts, 60), 75); assert.equal(polylineYAt(pts, 160), 65);
  for (const x of [9.99, 210.01, -50, 900]) assert.ok(Number.isNaN(polylineYAt(pts, x)), `x ${x} is outside the span`);
  assert.ok(Number.isNaN(polylineYAt([], 5)));
  const r = rng(5); for (let n = 0; n < 200; n++) { const x = 10 + r() * 200; const i = x <= 110 ? 0 : 1; const a = pts[i], b = pts[i + 1]; assert.ok(Math.abs(polylineYAt(pts, x) - (a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x))) < 1e-9); }
});

test('G9. the PM\'s case: a stack at 200 / 217 / 234 / 251 with one tag centred on the last label puts that label at 268 at its own x, the others stay', () => {
  const stack = [200, 217, 234, 251].map((cy, i) => mk(300, cy, { touched: i === 3, minX: 100 }));
  const tag: PaneBox = { x: 330, y: 244, w: 60, h: 14 };   // centred on 251
  const out = stepClearOfTags(stack, [tag], PANE_H);
  assert.deepEqual(out.map((o) => o.moved), ['kept', 'kept', 'kept', 'vertical']);
  assert.equal(out[3].x, 300, 'at its own x'); assert.equal(out[3].cy, 268, 'one label height from its near edge: the centre moves 17 px, within 1.5 heights');
  assert.deepEqual(out.slice(0, 3).map((o) => o.cy), [200, 217, 234]);
});
