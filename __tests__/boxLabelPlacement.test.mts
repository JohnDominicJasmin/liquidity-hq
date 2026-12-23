/**
 * lib/boxLabelPlacement.ts (#3539): WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, written from the rule and not from the code (QA, release #3529).
 *
 * THE RULE (PM 2026-12-24, the header of the lib): Entry and R:R keep their order against the Stop and Target labels.
 *   - Entry's text stands ABOVE its line ([y - 10, y]); R:R's text HANGS below it ([y, y + 10]).
 *   - A Stop/Target label whose LEVEL is above the entry line (above = true): the Entry text must sit below that label (entry y > label y) and the R:R text not above it (rr y >= label y).
 *   - A label whose level is BELOW the entry line (above = false): the Entry text must sit above it (entry y <= label y) and the R:R text at most 7 px below it (rr y <= label y + 7).
 *   - Where the natural place already keeps the order, NOTHING changes (the same two numbers come back).
 *   - When the strategy labels the entry itself (`withEntry` false) the box prints NO Entry text: only R:R is judged and moved, and the entry number is handed back untouched.
 * The oracle below is the rule, coded again here; "an order-keeping spot exists" is found by trying every candidate y near the labels (the pane edges, each label's edges and the natural places, +-12 px).
 *
 * WHAT IS RUN: the grid of the owner-reachable geometries: pane heights 150, 170, 190, 193, 290, 430, 614, 900; BUY and SELL (the Stop and the Target swap sides); with and without a Target; both box kinds
 * (withEntry true and false); entry line from 24 px to the pane bottom less 24 in steps of 7; Stop 10 / 22 / 70 px away, Target 14 / 60 px away; the natural places the S/R-tag walk can leave: on the line, 24 px
 * either side, 9 px off. About 117,000 cases, 41,000 of them with the natural order WRONG.
 * Failing on the first release candidate of #3539 (head dcc1c89df): 2,466 of the 41,384 repairable wrong-order cases came back still in the wrong order although a right spot exists (for example BUY, pane 150,
 * entry line 31, stop line 41, target line 17, natural entry 52: answered 42, which is BELOW the stop label at 35). The corridor fallback bounds the Entry text by the R:R allowance (+7), and it wins ties.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeEntryAndRr, boxOrderWrong, BOX_LABEL_H, type BoxLabel } from '../lib/boxLabelPlacement.ts';

const orderOk = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): boolean => ls.every((l) => (l.above ? ((!withEntry || e > l.y) && r >= l.y) : ((!withEntry || e <= l.y) && r <= l.y + 7)));
const top = (l: BoxLabel) => (l.hang ? l.y : l.y - BOX_LABEL_H);
const overlapCount = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): number => {
  const b: Array<[number, number]> = [...(withEntry ? [[e - BOX_LABEL_H, e] as [number, number]] : []), [r, r + BOX_LABEL_H], ...ls.map((l): [number, number] => [top(l), top(l) + BOX_LABEL_H])];
  let n = 0; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i][0] < b[j][1] && b[j][0] < b[i][1]) n++; return n;
};
const labelsFor = (E: number, side: 'BUY' | 'SELL', S: number, T: number | null): BoxLabel[] => {
  const mk = (line: number): BoxLabel => (line < E ? { y: line + 6, hang: true, above: true } : { y: line - 6, hang: false, above: false });
  return [mk(S), ...(T === null ? [] : [mk(T)])];
};
function* grid() {
  for (const H of [150, 170, 190, 193, 290, 430, 614, 900]) for (const side of ['BUY', 'SELL'] as const) for (const withTarget of [true, false]) for (const withEntry of [true, false]) {
    for (let E = 24; E <= H - 24; E += 7) for (const ds of [10, 22, 70]) for (const dt of [14, 60]) {
      const sign = side === 'BUY' ? 1 : -1, S = E + sign * ds, T = E - sign * dt;   /* BUY: the Stop is below the entry line (larger y), the Target above */
      if (S < 14 || S > H - 14 || T < 14 || T > H - 14) continue;
      const ls = labelsFor(E, side, S, withTarget ? T : null);
      for (const dispE of [0, -24, 24, -9]) for (const dispR of [0, 24]) { if (E - 3 + dispE < 10 || E - 3 + dispE > H - 4 || E + 3 + dispR < 10 || E + 3 + dispR > H - 4) continue; /* the S/R-tag walk (clearOfSrTags) keeps both inside [10, H - 4] */ yield { H, side, withTarget, withEntry, E, S, T, ls, en: E - 3 + dispE, rn: E + 3 + dispR }; }
    }
  }
}
const fmt = (c: { H: number; side: string; E: number; S: number; T: number; withTarget: boolean; withEntry: boolean; en: number; rn: number }, out: { entry: number; rr: number }) =>
  `H ${c.H} ${c.side} entry line ${c.E} stop line ${c.S} target line ${c.withTarget ? c.T : '-'} withEntry ${c.withEntry}: natural ${c.en}/${c.rn} -> ${out.entry}/${out.rr}`;

test('CONTROL: the grid is big, holds many wrong-order cases and many right-order ones, and the oracle agrees with the lib on which is which', () => {
  let total = 0, wrong = 0, disagree = 0;
  for (const c of grid()) { total++; const ow = !orderOk(c.en, c.rn, c.ls, c.withEntry); if (ow) wrong++; if (ow !== boxOrderWrong(c.en, c.rn, c.ls, c.withEntry)) disagree++; }
  assert.ok(total > 100_000, `grid too small: ${total}`); assert.ok(wrong > 30_000 && wrong < total - 30_000, `wrong-order cases: ${wrong} of ${total}`);
  assert.equal(disagree, 0, `the lib's own order check disagrees with the written rule in ${disagree} cases`);
});

test('P1. where the natural place already keeps the order, the same two numbers come back (every pane height, BUY and SELL, with and without a target, both box kinds)', () => {
  const bad: string[] = []; let kept = 0;
  for (const c of grid()) { if (!orderOk(c.en, c.rn, c.ls, c.withEntry)) continue; kept++; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (o.entry !== c.en || o.rr !== c.rn) bad.push(fmt(c, o)); }
  assert.ok(kept > 30_000, `CONTROL: only ${kept} right-order cases`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} cases were moved although their order was right`);
});

test('P2. where the natural place breaks the order and a right place exists, the answer keeps the order (the CB3 defect: Entry above the Stop label)', () => {
  const bad: string[] = []; let tried = 0;
  for (const c of grid()) {
    if (orderOk(c.en, c.rn, c.ls, c.withEntry)) continue;
    const cand = new Set<number>([10, c.H - 4, c.en, c.rn]); for (const l of c.ls) for (const d of [-12, -11, -10, -9, -8, -7, -1, 0, 1, 7, 8, 9, 10, 11, 12]) { cand.add(l.y + d); cand.add(top(l) + d); }
    const cs = [...cand].filter((v) => v >= 10 && v <= c.H - 4); let feasible = false;
    for (const ey of c.withEntry ? cs : [c.en]) for (const ry of cs) if (orderOk(ey, ry, c.ls, c.withEntry)) { feasible = true; break; }
    if (!feasible) continue; tried++;
    const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (!orderOk(o.entry, o.rr, c.ls, c.withEntry)) bad.push(fmt(c, o));
  }
  assert.ok(tried > 30_000, `CONTROL: only ${tried} repairable cases`);
  assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${tried} repairable cases came back in the wrong order`);
});

test('P3. the answer stays inside the pane: the Entry text (stands above its line) and the R:R text (hangs below) between 10 and the pane height less 4', () => {
  const bad: string[] = [];
  for (const c of grid()) { const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (c.withEntry && (o.entry < 10 || o.entry > c.H - 4)) bad.push(fmt(c, o)); if (o.rr < 10 || o.rr > c.H - 4) bad.push(fmt(c, o)); }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} answers left the pane`);
});

test('P4. when the strategy labels the entry itself (withEntry false) the entry number comes back exactly as given, and only R:R is judged', () => {
  const bad: string[] = [];
  for (const c of grid()) { if (c.withEntry) continue; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, false); if (o.entry !== c.en) bad.push(fmt(c, o)); if (!orderOk(o.entry, o.rr, c.ls, false) && orderOk(c.en, c.rn, c.ls, false)) bad.push(`right order made wrong: ${fmt(c, o)}`); }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} cases`);
});

test('P5. where a free corridor between the labels above and below can hold both texts without touching anything, the answer touches nothing (overlap count 0)', () => {
  const bad: string[] = []; let roomy = 0;
  for (const c of grid()) {
    if (orderOk(c.en, c.rn, c.ls, c.withEntry) || !c.withEntry) continue;
    const above = c.ls.filter((l) => l.above), below = c.ls.filter((l) => !l.above);
    const aB = above.length ? Math.max(...above.map((l) => top(l) + BOX_LABEL_H)) : 0, bT = below.length ? Math.min(...below.map(top)) : c.H;
    if (bT - aB < 2 * BOX_LABEL_H + 8) continue;   /* room for both texts with a margin */
    roomy++; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, true); if (overlapCount(o.entry, o.rr, c.ls, true) > 0 && overlapCount(c.en, c.rn, c.ls, true) === 0) bad.push(`new overlap: ${fmt(c, o)}`);
  }
  assert.ok(roomy > 1000, `CONTROL: only ${roomy} roomy cases`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} roomy cases gained an overlap the natural place did not have`);
});

test('P6. the CB3 picture: SELL box, Entry text found ABOVE the Stop label after the tag walk, at the pane heights where it happened and the ones around them (170, 190, 193, 290)', () => {
  for (const H of [170, 190, 193, 290]) {
    const E = 43, S = 30, T = 72, ls = labelsFor(E, 'SELL', S, T);   /* entry line 43, stop line 30 (above), target line 72 (below) */
    for (const naturalEntry of [16, 20, 28, 40, 46]) { const o = placeEntryAndRr(naturalEntry, 49, ls, H, true); assert.ok(o.entry > ls[0].y, `H ${H}: Entry ${o.entry} is not below the Stop label ${ls[0].y} (natural ${naturalEntry})`); assert.ok(o.entry <= ls[1].y, `H ${H}: Entry ${o.entry} is not above the Target label ${ls[1].y}`); }
  }
});
