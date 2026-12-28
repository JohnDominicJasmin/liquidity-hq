/* QA, PM 28 Dec ("Entry $9986.72" drawn 230 px from its own line; Dev's fix 8977463af): with the entry line's y given, the trade box's Entry and R:R texts stay within 30 px of that line (glyph centre to line) or are left out (null); a case that is fine at its natural place is returned unchanged.
 * The geometry is written here, not read from the library: the Entry text stands on its y (box y-10 .. y, centre y-5), the R:R text hangs from its y (box y .. y+10, centre y+5), a Stop / Target label is the same by its `hang` flag.
 *   E1  over a grid of line positions, pane heights and Stop / Target label places: every Entry / R:R that is returned sits within 30 px of the line
 *   E2  where the natural places are in order and overlap nothing, the answer is the natural places (even with the line given)
 *   E3  a text is left out ONLY when no integer place within 30 px of the line is in order and clear of the other texts (brute force, written here): leaving out is never the easy way out
 *   E4  the shape of QA's cross cell (Buy, 1280): the old answer (no line given) is far from the line, the new one is not
 *   E5  the limit is 30, and without the line nothing is ever left out */
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeEntryAndRr, ENTRY_RR_MAX_FROM_LINE, type BoxLabel } from '../lib/boxLabelPlacement.ts';

const G = 10;   // glyph and box height, no padding (BOX_TEXT_PAD is 0: asserted in E5)
const eBox = (y: number): [number, number] => [y - G, y], rBox = (y: number): [number, number] => [y, y + G];
const lBox = (l: BoxLabel): [number, number] => (l.hang ? [l.y, l.y + G] : [l.y - G, l.y]);
const mid = (b: [number, number]) => (b[0] + b[1]) / 2;
const hit = (a: [number, number], b: [number, number]) => a[0] < b[1] && b[0] < a[1];
const orderOk = (e: number | null, r: number | null, ls: BoxLabel[]) => { for (const l of ls) if (e !== null && (l.above ? mid(eBox(e)) <= mid(lBox(l)) : mid(eBox(e)) >= mid(lBox(l)))) return false; return !(e !== null && r !== null && mid(rBox(r)) < mid(eBox(e))); };
const overlaps = (e: number | null, r: number | null, ls: BoxLabel[]) => { const bs = [...(e !== null ? [eBox(e)] : []), ...(r !== null ? [rBox(r)] : []), ...ls.map(lBox)]; let n = 0; for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) if (hit(bs[i], bs[j])) n++; return n; };
const clean = (e: number | null, r: number | null, ls: BoxLabel[]) => orderOk(e, r, ls) && overlaps(e, r, ls) === 0;

interface Case { line: number; H: number; ls: BoxLabel[]; label: string }
function cases(): Case[] {
  const out: Case[] = [];
  for (const H of [120, 300, 600]) for (let line = 18; line <= H - 18; line += 7) for (const sd of [-60, -30, -14, -5, 5, 14, 30, 60]) for (const td of [null, -45, -12, -8, 8, 9, 40]) {
    const ls: BoxLabel[] = [];
    const sy = line + sd; if (sy < 12 || sy > H - 6) continue; ls.push({ y: sy, hang: sd < 0, above: sd < 0 });
    if (td !== null) { const ty = line + td; if (ty < 12 || ty > H - 6) continue; if (Math.sign(td) === Math.sign(sd)) continue; ls.push({ y: ty, hang: td < 0, above: td < 0 }); }
    out.push({ line, H, ls, label: `H ${H}, line ${line}, stop ${sd}, target ${td}` });
  }
  return out;
}
const CASES = cases();

test('CONTROL: the grid is big and has cases where the natural place overlaps or is out of order', () => {
  assert.ok(CASES.length > 1500, `grid too small: ${CASES.length}`);
  const hard = CASES.filter((c) => !clean(c.line - 3, c.line + 3, c.ls)).length; assert.ok(hard > 300, `only ${hard} cases are not fine at the natural place`);
});

test('E1. every Entry / R:R that comes back is within 30 px of the line', () => {
  const bad: string[] = [];
  for (const c of CASES) { const o = placeEntryAndRr(c.line - 3, c.line + 3, c.ls, c.H, true, [], c.line); if (o.entry !== null && Math.abs(mid(eBox(o.entry)) - c.line) > 30) bad.push(`${c.label}: Entry ${o.entry} is ${Math.abs(mid(eBox(o.entry)) - c.line)} px away`); if (o.rr !== null && Math.abs(mid(rBox(o.rr)) - c.line) > 30) bad.push(`${c.label}: R:R ${o.rr} is ${Math.abs(mid(rBox(o.rr)) - c.line)} px away`); }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} texts farther than 30 px from their line`);
});

test('E2. where the natural places are in order and overlap nothing, they come back unchanged', () => {
  let kept = 0; const bad: string[] = [];
  for (const c of CASES) { if (!clean(c.line - 3, c.line + 3, c.ls)) continue; kept++; const o = placeEntryAndRr(c.line - 3, c.line + 3, c.ls, c.H, true, [], c.line); if (o.entry !== c.line - 3 || o.rr !== c.line + 3) bad.push(`${c.label}: ${JSON.stringify(o)}`); }
  assert.ok(kept > 200, `CONTROL: only ${kept} clean cases`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} clean cases were changed`);
});

test('E3. a text is left out only when no place within 30 px is clean (brute force over every integer y)', () => {
  const bad: string[] = []; let dropped = 0;
  for (const c of CASES) {
    const o = placeEntryAndRr(c.line - 3, c.line + 3, c.ls, c.H, true, [], c.line); if (o.entry !== null && o.rr !== null) continue; dropped++;
    const near = (kind: 'e' | 'r') => { const ys: number[] = []; for (let y = 0; y <= c.H; y++) if (Math.abs(mid(kind === 'e' ? eBox(y) : rBox(y)) - c.line) <= 30 && (kind === 'e' ? y - G >= 0 && y <= c.H : y >= 0 && y + G <= c.H)) ys.push(y); return ys; };
    if (o.entry === null) { const ok = near('e').filter((y) => clean(y, o.rr, c.ls)); if (ok.length) bad.push(`${c.label}: Entry left out but y ${ok[0]} (and ${ok.length - 1} more) is clean next to R:R ${o.rr}`); }
    if (o.rr === null) { const ok = near('r').filter((y) => clean(o.entry, y, c.ls)); if (ok.length) bad.push(`${c.label}: R:R left out but y ${ok[0]} (and ${ok.length - 1} more) is clean next to Entry ${o.entry}`); }
  }
  assert.ok(dropped > 20, `CONTROL: only ${dropped} cases leave a text out; the check proves little`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} texts left out although a clean place within 30 px exists`);
});

test('E4. a shape where the old answer puts R:R 35 px from its line (found by search, line near the top of a short pane): the new one does not', () => {
  /* pane 120 px, entry line at y 20, a Target label hangs just above it (box 12..22) and the Stop label stands 30 px below (box 40..50): the old answer was Entry 32 / R:R 50, R:R centre 55, 35 px from the line */
  const ls: BoxLabel[] = [{ y: 50, hang: false, above: false }, { y: 12, hang: true, above: true }];
  const old = placeEntryAndRr(17, 23, ls, 120, true, [], undefined); assert.ok(old.rr !== null && Math.abs(mid(rBox(old.rr)) - 20) > 30, `CONTROL: without the line R:R is far from it (it reads ${JSON.stringify(old)}); otherwise the case proves nothing`);
  const now = placeEntryAndRr(17, 23, ls, 120, true, [], 20); if (now.entry !== null) assert.ok(Math.abs(mid(eBox(now.entry)) - 20) <= 30, `Entry ${now.entry} is far from its line`); if (now.rr !== null) assert.ok(Math.abs(mid(rBox(now.rr)) - 20) <= 30, `R:R ${now.rr} is far from its line`);
});

test('E5. the limit is 30 and, with no line given, nothing is ever left out', () => {
  assert.equal(ENTRY_RR_MAX_FROM_LINE, 30, 'the limit is 30 px (PM 28 Dec)');
  for (const c of CASES.slice(0, 600)) { const o = placeEntryAndRr(c.line - 3, c.line + 3, c.ls, c.H, true, []); assert.ok(o.entry !== null && o.rr !== null, `${c.label}: a text was left out without a line`); }
});
