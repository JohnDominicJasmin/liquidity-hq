/* QA, #3673 (row 222): the names of a strategy's lines at the chart's right edge never land on one height on a phone. Pure cells on lib/lineLabelStack.ts stackLabelYs(ys, lo, hi, lh); the chart is the browser pictures and the Arena matrix (check O, the six pro-390 shards).
 *   U0  the bug pinned: lines at 228, 230, 233, 236 in a pane from 10 to 240, label height 17 give 189, 206, 223, 240 (the old code gave 206, 223, 240, 240: two names on one height, reproduced here as the control)
 *   U1  property run (seeded, 6,000 cases, 1 to 8 lines, panes from 60 to 600 px): order kept, every name inside [lo, hi], neighbours at least one label height apart whenever the pane can hold them, otherwise spread evenly from the top
 *   U2  names far apart stay exactly at their lines (nothing moves where there was room)
 *   U3  near the top: the stack starts at the top edge and runs down, none outside
 *   U4  too little room: spread evenly between lo and hi; empty and single-name edge cases; equal heights become distinct heights
 *   U5  stable: stacking a result again changes nothing
 *   U6  the chart uses it and the old per-name clamp is gone (source read)
 * Every expected number is worked out here by hand or by an independent rule, not read back from the code. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stackLabelYs } from '../lib/lineLabelStack.ts';

const LH = 17;
function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** the OLD placement as the PR text describes it: spread the names one label height apart around their lines, then clamp EACH name to the pane's foot on its own */
function oldStack(ys: number[], hi: number, lh: number): number[] {
  const z = ys.map((y, r) => y - r * lh); const blocks: Array<{ sum: number; cnt: number }> = [];
  for (const v of z) { blocks.push({ sum: v, cnt: 1 }); while (blocks.length > 1 && blocks[blocks.length - 2].sum / blocks[blocks.length - 2].cnt > blocks[blocks.length - 1].sum / blocks[blocks.length - 1].cnt) { const b = blocks.pop()!; const a = blocks[blocks.length - 1]; a.sum += b.sum; a.cnt += b.cnt; } }
  const pos: number[] = []; for (const b of blocks) for (let c = 0; c < b.cnt; c++) pos.push(b.sum / b.cnt + pos.length * lh);
  return pos.map((p) => Math.min(p, hi));
}
const close = (a: number[], b: number[], msg: string) => { assert.equal(a.length, b.length, msg); a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-6, `${msg}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`)); };

test('U0. the bug: four lines near the foot of a short pane: the old code put two names on one height, the new one keeps them apart', () => {
  const ys = [228, 230, 233, 236];
  assert.deepEqual(oldStack(ys, 240, LH).map((v) => Math.round(v)), [206, 223, 240, 240], 'CONTROL: the old placement had two names on 240');
  close(stackLabelYs(ys, 10, 240, LH), [189, 206, 223, 240], 'the new placement');
});

test('U1. property run: order kept, inside [lo, hi], at least one label height apart when the pane can hold them, else spread evenly', () => {
  const r = rng(3673); let held = 0, tight = 0;
  for (let k = 0; k < 6000; k++) {
    const n = 1 + Math.floor(r() * 8); const lo = Math.floor(r() * 40), hi = lo + 60 + Math.floor(r() * 540); const lh = 14 + Math.floor(r() * 8);
    const ys = Array.from({ length: n }, () => lo - 30 + r() * (hi - lo + 60)).sort((a, b) => a - b);
    const out = stackLabelYs(ys, lo, hi, lh); assert.equal(out.length, n);
    for (let i = 0; i < n; i++) { assert.ok(out[i] >= lo - 1e-9 && out[i] <= hi + 1e-9, `case ${k}: name ${i} at ${out[i]} outside [${lo}, ${hi}] for ${JSON.stringify(ys)}`); if (i) assert.ok(out[i] >= out[i - 1] - 1e-9, `case ${k}: order broken ${JSON.stringify(out)}`); }
    if ((n - 1) * lh <= hi - lo) { held++; for (let i = 1; i < n; i++) assert.ok(out[i] - out[i - 1] >= lh - 1e-6, `case ${k}: neighbours ${out[i - 1]} and ${out[i]} closer than ${lh} (pane ${hi - lo}, ${n} names): ${JSON.stringify(ys)}`); }
    else { tight++; for (let i = 0; i < n; i++) assert.ok(Math.abs(out[i] - (lo + (i * (hi - lo)) / Math.max(1, n - 1))) < 1e-6, `case ${k}: not spread evenly`); }
  }
  assert.ok(held > 3000 && tight > 20, `CONTROL: the run holds both kinds of case (${held} roomy, ${tight} tight)`);
});

test('U2. names far apart stay exactly at their lines', () => {
  for (const ys of [[40, 80, 120, 160], [10, 100, 200, 240], [120], [30, 60]]) close(stackLabelYs(ys, 10, 240, LH), ys, `far apart ${JSON.stringify(ys)}`);
  close(stackLabelYs([100, 117], 10, 240, LH), [100, 117], 'exactly one label height apart: nothing moves');
  const near = stackLabelYs([100, 110], 10, 240, LH); assert.ok(near[1] - near[0] >= LH - 1e-9 && Math.abs((near[0] + near[1]) / 2 - 105) < 1e-6, 'two close names are centred on their lines: ' + JSON.stringify(near));
});

test('U3. near the top: the stack starts at the top edge and runs down, none outside', () => {
  close(stackLabelYs([12, 13, 14, 15], 10, 240, LH), [10, 27, 44, 61], 'four lines just under the top');
  close(stackLabelYs([-50, -40, 5], 10, 240, LH), [10, 27, 44], 'lines above the pane: the names start at the top edge, in order');
  close(stackLabelYs([300, 320, 400], 10, 240, LH), [206, 223, 240], 'lines below the pane: the names end at the foot, in order');
});

test('U4. too little room, and the edges: even spread; empty; one name; equal heights become distinct heights', () => {
  close(stackLabelYs([20, 22, 24, 26, 28], 10, 40, LH), [10, 17.5, 25, 32.5, 40], 'five names in a 30 px pane');
  assert.deepEqual(stackLabelYs([], 10, 240, LH), []); assert.deepEqual(stackLabelYs([300], 10, 240, LH), [240]); assert.deepEqual(stackLabelYs([5], 10, 240, LH), [10]); assert.deepEqual(stackLabelYs([100], 10, 240, LH), [100]);
  const same = stackLabelYs([100, 100, 100, 100], 10, 240, LH); for (let i = 1; i < 4; i++) assert.ok(same[i] - same[i - 1] >= LH - 1e-9, 'four lines on one height: four heights: ' + JSON.stringify(same));
});

test('U5. stable: stacking a result again changes nothing', () => {
  const r = rng(99); for (let k = 0; k < 500; k++) { const n = 1 + Math.floor(r() * 6); const ys = Array.from({ length: n }, () => 10 + r() * 230).sort((a, b) => a - b); const once = stackLabelYs(ys, 10, 240, LH); close(stackLabelYs(once, 10, 240, LH), once, `case ${k}`); }
});

test('U6. the chart uses the helper, and the old per-name clamp to the foot is gone', () => {
  const src = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /import \{[^}]*stackLabelYs[^}]*\} from '@\/lib\/lineLabelStack'/, 'the chart imports stackLabelYs'); assert.ok((src.match(/stackLabelYs\(/g) ?? []).length >= 1, 'the chart calls stackLabelYs');
  assert.ok(!/Math\.min\(pos, paneH - 10\)/.test(src), 'the old clamp of each name on its own is back');
});
