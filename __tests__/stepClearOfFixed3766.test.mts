/* QA (31 Dec): #3766 look fixes, "a label keeps clear of the chart's fixed places (the live mark, the box's words)": lib/lineLabelPlacement.ts stepClearOfFixed is pure and is held to the rule WRITTEN IN ITS HEADER.
 *   F1  a label clear of every fixed place is kept exactly (x, cy)
 *   F2  a label on a fixed place moves; the moved box is clear of every fixed place by TAG_STEP_GAP and of the boxes already placed, and inside the pane (1 px margin)
 *   F3  vertical first: nearest free height, up before down, never more than 1.5 label heights from where it was
 *   F4  left only when no height is free: it stays along its own line, just above or just below it, never left of minX
 *   F5  null when nothing is free; the caller then draws the line without its label
 *   F6  it never lands on a fixed place to clear the placed boxes, and a random sweep of scenes (fixed generator) holds F2 for every answer
 *   R1  the 4h EMA stack reads the lengths 9, 20 and 100; the page hands them to the chart only for that strategy on 4h (else null), and the chart takes a ribbon length it does not read off
 * WHAT IT CANNOT PROVE: the drawing (the browser pictures and the overlap count do) or the chart's own paint timing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stepClearOfFixed, TAG_STEP_GAP, TAG_STEP_X, type PaneBox } from '../lib/lineLabelPlacement.ts';
import { emaStackRibbonLengths } from '../lib/strategies/emaStack.ts';

const W = 400, H = 300;
const near = (a: PaneBox, b: PaneBox, gap: number) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const hit = (a: PaneBox, b: PaneBox) => near(a, b, 0);
const boxOf = (L: { x: number; cy: number; w: number; h: number }, x = L.x, cy = L.cy): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const L0 = { x: 200, cy: 150, w: 60, h: 16, minX: 1 };

test('F1. a label clear of every fixed place is kept exactly', () => {
  assert.deepEqual(stepClearOfFixed(L0, [], [], W, H), { x: 200, cy: 150 });
  assert.deepEqual(stepClearOfFixed(L0, [{ x: 10, y: 10, w: 40, h: 14 }], [], W, H), { x: 200, cy: 150 }, 'a fixed place far away moved the label');
  assert.deepEqual(stepClearOfFixed(L0, [{ x: 261, y: 142, w: 30, h: 16 }], [], W, H), { x: 200, cy: 150 }, 'a place that only stands beside it moved the label');
});
test('F2. on a fixed place: moved, clear of every fixed place and every placed box, inside the pane', () => {
  const fixed: PaneBox[] = [{ x: 190, y: 140, w: 90, h: 18 }]; const placed: PaneBox[] = [{ x: 100, y: 100, w: 50, h: 16 }];
  const r = stepClearOfFixed(L0, fixed, placed, W, H); assert.ok(r, 'no place found in a mostly empty pane'); assert.notDeepEqual(r, { x: 200, cy: 150 }, 'the label stayed on the fixed place');
  const b = boxOf(L0, r!.x, r!.cy); for (const f of fixed) assert.equal(near(b, f, TAG_STEP_GAP), false, 'the moved label is not clear of the fixed place by the gap'); for (const p of placed) assert.equal(near(b, p, TAG_STEP_GAP), false, 'the moved label lands on a placed box');
  assert.ok(b.y >= 1 && b.y + b.h <= H - 1 && b.x >= 1 && b.x + b.w <= W - 1, 'the moved label left the pane');
});
test('F3. vertical first, nearest height, up before down, within 1.5 label heights', () => {
  const fixed: PaneBox[] = [{ x: 190, y: 142, w: 90, h: 16 }];   /* covers cy 142..158; the label is centred on 150 */
  const r = stepClearOfFixed(L0, fixed, [], W, H)!; assert.equal(r.x, 200, 'it moved sideways although a height was free'); assert.ok(r.cy < 150, 'up was free and was not taken first'); assert.ok(150 - r.cy <= 1.5 * L0.h + 1e-9, `moved ${150 - r.cy} px, more than 1.5 heights`);
  /* up blocked by a placed box: down */
  const down = stepClearOfFixed(L0, fixed, [{ x: 150, y: 100, w: 200, h: 40 }], W, H)!; assert.equal(down.x, 200); assert.ok(down.cy > 150, 'with up taken it did not go down');
  /* nearest: up moves less than the whole stack */
  for (let d = 1; d < Math.abs(150 - r.cy); d++) assert.equal(near(boxOf(L0, 200, 150 - d), fixed[0], TAG_STEP_GAP), true, `a nearer free height (${d} px up) was skipped`);
});
test('F4. left only when no height is free: along its own line, just above or below, never left of minX', () => {
  const fixed: PaneBox[] = [{ x: 150, y: 1, w: 250, h: H - 2 }];   /* a full-height wall from x 150: no height is free */
  const lineY = () => 150; const r = stepClearOfFixed({ ...L0, x: 200, lineY, minX: 20 }, fixed, [], W, H)!; assert.ok(r, 'no place left of a wall 150 px away'); assert.ok(r.x < 200 && r.x >= 20, `x ${r.x}`);
  assert.equal(near(boxOf(L0, r.x, r.cy), fixed[0], TAG_STEP_GAP), false, 'still on the wall'); assert.ok(Math.abs(r.cy - 150) >= L0.h / 2 + TAG_STEP_GAP - 1e-9, `not above or below its line: cy ${r.cy}`);
  assert.ok(r.x % 1 === 0 && (200 - r.x) % TAG_STEP_X === 0, 'the steps are TAG_STEP_X wide');
  assert.equal(stepClearOfFixed({ ...L0, x: 200, lineY, minX: 190 }, fixed, [], W, H), null, 'it went left of minX');
});
test('F5. nothing free: null', () => {
  assert.equal(stepClearOfFixed(L0, [{ x: 0, y: 0, w: W, h: H }], [], W, H), null);
  assert.equal(stepClearOfFixed({ ...L0, w: W + 50 }, [{ x: 300, y: 0, w: 10, h: H }], [], W, H), null, 'a label wider than the pane has no place');
});
test('F6. random scenes: every answer is clear and inside; a fixed place is never the price of clearing a placed box', () => {
  const r = rng(3766); let moved = 0, nulls = 0;
  for (let n = 0; n < 400; n++) {
    const fixed: PaneBox[] = Array.from({ length: 1 + Math.floor(r() * 3) }, () => ({ x: Math.round(r() * 300), y: Math.round(r() * 270), w: 30 + Math.round(r() * 90), h: 12 + Math.round(r() * 20) }));
    const placed: PaneBox[] = Array.from({ length: Math.floor(r() * 3) }, () => ({ x: Math.round(r() * 330), y: Math.round(r() * 280), w: 40 + Math.round(r() * 40), h: 16 }));
    const L = { x: 10 + Math.round(r() * 300), cy: 20 + Math.round(r() * 260), w: 30 + Math.round(r() * 60), h: 16, minX: 1, lineY: () => 20 + 130 };
    const out = stepClearOfFixed(L, fixed, placed, W, H);
    if (!out) { nulls++; continue; }
    const b = boxOf(L, out.x, out.cy); const wasClear = !fixed.some((f) => hit(boxOf(L), f));
    if (wasClear) { assert.deepEqual(out, { x: L.x, cy: L.cy }, `scene ${n}: a clear label moved`); continue; }
    moved++; for (const f of fixed) assert.equal(near(b, f, TAG_STEP_GAP), false, `scene ${n}: on a fixed place`); for (const p of placed) assert.equal(near(b, p, TAG_STEP_GAP), false, `scene ${n}: on a placed box`);
    assert.ok(b.y >= 1 && b.y + b.h <= H - 1 && b.x >= 1 && b.x + b.w <= W - 1, `scene ${n}: out of the pane`);
  }
  assert.ok(moved > 30, `CONTROL: only ${moved} scenes needed a move (${nulls} had no place): the sweep does not reach the rule`);   /* the no-place outcome is held by F5 */
});

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('R1. the EMA stack draws the EMAs 9, 20, 50 and 100 on every timeframe; only it narrows the ribbon', () => {
  for (const tf of ['15m', '1h', '4h', '1d', '1w', undefined]) assert.deepEqual([...emaStackRibbonLengths(tf)], [9, 20, 50, 100], `ribbon lengths on ${String(tf)}`);
  const page = read('app/(main)/arena/page.tsx'), chart = read('components/KLineProChart.tsx');
  assert.match(page, /<KLineProChart ribbonOnlyLengths=\{arenaStrategy === 'ema_stack' \? emaStackRibbonLengths\(readTf\) : null\}/, 'the page narrows the ribbon for something other than the EMA stack, or not on every timeframe');
  assert.match(chart, /ribbonOnlyLengths = null/, 'the chart does not default to the full ribbon'); assert.ok(chart.includes('is not drawn while ribbonOnlyLengths is set'), 'the chart no longer takes a length the strategy does not read off the ribbon');
  assert.match(chart, /const ribbonOnlyKey = ribbonOnlyLengths \? ribbonOnlyLengths\.join\(','\) : '';/, 'a change of the lengths does not re-run the chart effect');
});

test('T1. S/R tags in ONE pass (QA 31 Dec, VWAP ADA 1h: two tags stood 3 px on each other): each steps clear of the fixed places and of the other tags; the one-by-one way would overlap', () => {
  const natural: PaneBox[] = Array.from({ length: 6 }, (_, i) => ({ x: W - 6 - 60, y: 112 + i * 15, w: 60, h: 14 }));   /* six tags one under the other as the tag layout leaves them (1 px apart), standing on a fixed block */
  const fixed: PaneBox[] = [{ x: W - 100, y: 100, w: 90, h: 80 }];
  const pass = (withOthers: boolean) => { const placed: PaneBox[] = []; for (let i = 0; i < natural.length; i++) { const b = natural[i]; const others = withOthers ? [...placed, ...natural.slice(i + 1)] : []; const at = stepClearOfFixed({ x: b.x, cy: b.y + b.h / 2, w: b.w, h: b.h, lineY: () => b.y + b.h / 2, minX: 1 }, fixed, others, W, H); if (at) placed.push({ x: at.x, y: at.cy - b.h / 2, w: b.w, h: b.h }); } return placed; };
  const overlaps = (bs: PaneBox[]) => { let n = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (hit(bs[i], bs[j])) n++; return n; };
  const one = pass(true); assert.ok(one.length >= 1, 'no tag was placed'); assert.equal(overlaps(one), 0, 'two tags of the one pass overlap'); for (const b of one) for (const f of fixed) assert.equal(hit(b, f), false, 'a tag is on a fixed place');
  assert.ok(overlaps(pass(false)) > 0, 'CONTROL: the tags did not overlap when each ignored the others, so the scene proves nothing');
});
test('R2. the callers: the tags in one pass and the zone word take the last step; a tag or word with no place is left out and the line stays', () => {
  const chart = read('components/KLineProChart.tsx');
  /* RE-ANCHORED (#3772): the pass is ONE function above the overlays, placedSrTags; each tag's overlay reads its own result from it (nothing is worked out twice) */
  assert.equal(chart.split('function placedSrTags(').length, 2, 'the tags are not placed by one function');
  assert.ok(chart.includes('minX: 1 }, fixed, [...placed, ...natural.slice(i + 1).map(n => n.box)], paneW, paneH)'), 'the S/R tags are no longer placed in one pass against the placed ones and the rest');
  assert.ok(chart.includes("placedSrTags(chart, rightX, bounding?.height ?? 300, px ?? '$', measure9).get(price)") && chart.includes('if (mine === null) showTag = false;'), 'a tag with no place is not left out (its line stays), or the tag does not draw from the one pass');
  assert.ok(chart.includes('if (!at) zShow = false; else { zx = at.x + zw; zy = demand ? at.cy - zh / 2 : at.cy + zh / 2; }') && chart.includes('...(text && zShow ? ['), 'the zone word does not step clear of the fixed places, or is not left out when there is no room');
});
