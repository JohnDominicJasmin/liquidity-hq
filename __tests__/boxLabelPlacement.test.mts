/**
 * lib/boxLabelPlacement.ts (#3539): WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, written from the rule and not from the code (QA, release #3529, second round).
 *
 * THE BOX MODEL (Dev, from klinecharts getTextRect: padding 4 + 10 px text + padding 4 = an 18 px rect; the recorded y is the TOP of that rect for a hanging label and the BOTTOM for a standing one;
 * the glyphs sit 4 px inside): a label that HANGS below its y has its glyphs at y+4 .. y+14 (centre y+9); a label that STANDS on its y has its glyphs at y-14 .. y-4 (centre y-9).
 * The Entry text stands on its y; the R:R text hangs from its y; a Stop/Target label says which it is (BoxLabel.hang).
 *
 * THE RULE (PM 2026-12-24), judged CENTRE TO CENTRE:
 *   - Entry: its centre must be BELOW the centre of every label whose level is above the entry line, and ABOVE the centre of every label whose level is below it.
 *   - R:R is a RATIO, not a price level (PM, 3rd round): no order rule against Stop and Target and no 7 px limit any more. It must stay BELOW Entry (its centre under Entry's centre) and must not print on Entry, Stop or Target.
 *   - Target and Stop keep at least 19 px from the entry line (was 14: 10 px glyphs + 4 px padding each side + the 1 px between), so Target, Entry and Stop always have 10 px each; the grid below uses 19 px and more.
 *   - PM's (B), 2nd round: the natural place is kept ONLY when the order is right AND no two of the box's own texts print on each other (their 10 px glyph boxes overlap). Otherwise the texts move.
 *   - When the strategy labels the entry itself (`withEntry` false) the box prints NO Entry text: only R:R is judged and moved, and the entry number comes back untouched.
 * The oracle below is that rule coded again here; "a right spot exists" is found by trying every candidate y near the labels (+-24 px around every label, the natural places and the pane edges).
 *
 * WHAT IS RUN: the grid of the owner-reachable geometries: pane heights 150, 170, 190, 193, 290, 430, 614, 900; BUY and SELL; with and without a Target; both box kinds (withEntry true and false); entry line
 * from 24 px to the pane bottom less 24 in steps of 7; Stop 19 / 22 / 70 px away, Target 19 / 60 px away (the new minimum); the natural places the S/R-tag walk can leave (on the line, 24 px either side, 9 px off).
 * First round on dcc1c89df (10 px boxes): 2,466 of 41,384 repairable cases answered in the wrong order; head 0bdbbedc4 fixed that, but kept Entry and Stop 1 px apart (printed on each other) in about half of the BUY heights.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeEntryAndRr, type BoxLabel } from '../lib/boxLabelPlacement.ts';

const GLYPH = 10;
const glyphTopOfLabel = (l: BoxLabel) => (l.hang ? l.y + 4 : l.y - 14);
const centreOfLabel = (l: BoxLabel) => glyphTopOfLabel(l) + GLYPH / 2;
const entryTop = (e: number) => e - 14, entryCentre = (e: number) => e - 9;
const rrTop = (r: number) => r + 4, rrCentre = (r: number) => r + 9;

const orderOk = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): boolean => (!withEntry || rrCentre(r) > entryCentre(e)) && ls.every((l) => {
  const c = centreOfLabel(l);
  return !withEntry || (l.above ? entryCentre(e) > c : entryCentre(e) < c);
});
const overlapCount = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): number => {
  const b: Array<[number, number]> = [...(withEntry ? [[entryTop(e), entryTop(e) + GLYPH] as [number, number]] : []), [rrTop(r), rrTop(r) + GLYPH], ...ls.map((l): [number, number] => [glyphTopOfLabel(l), glyphTopOfLabel(l) + GLYPH])];
  let n = 0; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i][0] < b[j][1] && b[j][0] < b[i][1]) n++; return n;
};
const labelsFor = (E: number, S: number, T: number | null): BoxLabel[] => {
  const mk = (line: number): BoxLabel => (line < E ? { y: line + 6, hang: true, above: true } : { y: line - 6, hang: false, above: false });
  return [mk(S), ...(T === null ? [] : [mk(T)])];
};
type Case = { H: number; side: 'BUY' | 'SELL'; withTarget: boolean; withEntry: boolean; E: number; S: number; T: number; ls: BoxLabel[]; en: number; rn: number };
function* grid(): Generator<Case> {
  for (const H of [150, 170, 190, 193, 290, 430, 614, 900]) for (const side of ['BUY', 'SELL'] as const) for (const withTarget of [true, false]) for (const withEntry of [true, false]) {
    for (let E = 24; E <= H - 24; E += 7) for (const ds of [19, 22, 70]) for (const dt of [19, 60]) {
      const sign = side === 'BUY' ? 1 : -1, S = E + sign * ds, T = E - sign * dt;   /* BUY: the Stop is below the entry line (larger y), the Target above */
      if (S < 14 || S > H - 14 || T < 14 || T > H - 14) continue;
      const ls = labelsFor(E, S, withTarget ? T : null);
      for (const dispE of [0, -24, 24, -9]) for (const dispR of [0, 24]) {
        const en = E - 3 + dispE, rn = E + 3 + dispR; if (en < 10 || en > H - 4 || rn < 10 || rn > H - 4) continue;   /* the S/R-tag walk keeps both inside [10, H - 4] */
        yield { H, side, withTarget, withEntry, E, S, T, ls, en, rn };
      }
    }
  }
}
const fmt = (c: Case, out: { entry: number; rr: number }) => `H ${c.H} ${c.side} entry line ${c.E} stop line ${c.S} target line ${c.withTarget ? c.T : '-'} withEntry ${c.withEntry}: natural ${c.en}/${c.rn} -> ${out.entry}/${out.rr}`;

/** The search for a right spot is the slow part: the tests that need it look at every 6th case of the grid (still thousands of repairable ones). */
const sampled = (i: number) => i % 6 === 0;

/** Every spot worth trying around the labels and the natural places; used to find out whether a right answer exists at all. */
function candidates(c: Case): number[] {
  const cand = new Set<number>([10, c.H - 4, c.en, c.rn]);
  for (const l of c.ls) for (const d of [-24, -22, -20, -18, -14, -12, -10, -9, -8, -4, 0, 4, 8, 9, 10, 14, 18, 22]) { cand.add(l.y + d); cand.add(l.y + d + 9); cand.add(l.y + d - 9); }
  return [...cand].filter((v) => v >= -4 && v <= c.H + 4);
}
function bestOf(c: Case): { exists: boolean; minOverlap: number } {
  const cs = candidates(c), csE = cs.filter((v) => v >= 14 && v <= c.H + 4), csR = cs.filter((v) => v >= -4 && v <= c.H - 14);   /* glyphs inside the pane: Entry y-14..y-4, R:R y+4..y+14 */
  let exists = false, minOverlap = Infinity;
  for (const e of c.withEntry ? csE : [c.en]) for (const r of csR) if (orderOk(e, r, c.ls, c.withEntry)) { exists = true; minOverlap = Math.min(minOverlap, overlapCount(e, r, c.ls, c.withEntry)); }
  return { exists, minOverlap };
}

test('CONTROL: the grid is big and holds right-order, wrong-order and overlapping cases', () => {
  let total = 0, wrong = 0, overlapping = 0;
  for (const c of grid()) { total++; if (!orderOk(c.en, c.rn, c.ls, c.withEntry)) wrong++; else if (overlapCount(c.en, c.rn, c.ls, c.withEntry) > 0) overlapping++; }
  assert.ok(total > 100_000, `grid too small: ${total}`); assert.ok(wrong > 30_000, `wrong-order cases: ${wrong}`); assert.ok(overlapping > 5_000, `right-order but overlapping cases: ${overlapping}`);
});

test('P1. where the natural place keeps the order AND nothing prints on anything, the same two numbers come back', () => {
  const bad: string[] = []; let kept = 0;
  for (const c of grid()) { if (!orderOk(c.en, c.rn, c.ls, c.withEntry) || overlapCount(c.en, c.rn, c.ls, c.withEntry) > 0) continue; kept++; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (o.entry !== c.en || o.rr !== c.rn) bad.push(fmt(c, o)); }
  assert.ok(kept > 5_000, `CONTROL: only ${kept} clean right-order cases`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} clean cases were moved`);
});

test('P1b. where the order is right but two texts print on each other and a clean right spot exists, the answer keeps the order and has no overlap (Entry 1 px from the Stop label)', () => {
  const bad: string[] = []; let tried = 0, i = 0;
  for (const c of grid()) {
    if (!orderOk(c.en, c.rn, c.ls, c.withEntry) || overlapCount(c.en, c.rn, c.ls, c.withEntry) === 0 || !sampled(i++)) continue;
    const b = bestOf(c); if (!b.exists || b.minOverlap > 0) continue; tried++;
    const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (!orderOk(o.entry, o.rr, c.ls, c.withEntry) || overlapCount(o.entry, o.rr, c.ls, c.withEntry) > 0) bad.push(fmt(c, o));
  }
  assert.ok(tried > 150, `CONTROL: only ${tried} cases with a clean spot`); assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${tried} overlapping right-order cases still overlap or lost the order although a clean spot exists`);
});

test('P2. where the natural place breaks the order and a right place exists, the answer keeps the order (the CB3 defect: Entry above the Stop label)', () => {
  const bad: string[] = []; let tried = 0, i = 0;
  for (const c of grid()) {
    if (orderOk(c.en, c.rn, c.ls, c.withEntry) || !sampled(i++)) continue;
    if (!bestOf(c).exists) continue; tried++;
    const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (!orderOk(o.entry, o.rr, c.ls, c.withEntry)) bad.push(fmt(c, o));
  }
  assert.ok(tried > 3_500, `CONTROL: only ${tried} repairable cases`);
  assert.deepEqual(bad.slice(0, 6), [], `${bad.length} of ${tried} repairable cases came back in the wrong order`);
});

test('P3. a text whose natural place is inside the pane is never moved out of it: the Entry glyphs and the R:R glyphs between the pane top and bottom', () => {
  const bad: string[] = [];
  const inside = (top: number, H: number) => top >= 0 && top + GLYPH <= H;
  for (const c of grid()) { const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, c.withEntry); if (c.withEntry && inside(entryTop(c.en), c.H) && !inside(entryTop(o.entry), c.H)) bad.push(fmt(c, o)); if (inside(rrTop(c.rn), c.H) && !inside(rrTop(o.rr), c.H)) bad.push(fmt(c, o)); }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} answers left the pane`);
});

test('P4. when the strategy labels the entry itself (withEntry false) the entry number comes back exactly as given, and R:R alone is moved off any label it prints on', () => {
  const bad: string[] = []; let i = 0;
  for (const c of grid()) {
    if (c.withEntry) continue; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, false); if (!sampled(i++)) continue;
    if (o.entry !== c.en) bad.push(`entry moved: ${fmt(c, o)}`);
    if (overlapCount(c.en, c.rn, c.ls, false) > 0 && bestOf(c).exists && bestOf(c).minOverlap === 0 && overlapCount(o.entry, o.rr, c.ls, false) > 0) bad.push(`R:R still prints on a label although a clean spot exists: ${fmt(c, o)}`);
  }
  assert.deepEqual(bad.slice(0, 5), [], `${bad.length} cases`);
});

test('P5. where a free corridor between the labels above and below holds both texts with room to spare, a repaired answer prints nothing on anything', () => {
  const bad: string[] = []; let roomy = 0;
  for (const c of grid()) {
    if (!c.withEntry || (orderOk(c.en, c.rn, c.ls, true) && overlapCount(c.en, c.rn, c.ls, true) === 0)) continue;
    const above = c.ls.filter((l) => l.above), below = c.ls.filter((l) => !l.above);
    const aB = above.length ? Math.max(...above.map((l) => glyphTopOfLabel(l) + GLYPH)) : 0, bT = below.length ? Math.min(...below.map(glyphTopOfLabel)) : c.H;
    if (bT - aB < 2 * GLYPH + 8) continue;
    roomy++; const o = placeEntryAndRr(c.en, c.rn, c.ls, c.H, true); if (overlapCount(o.entry, o.rr, c.ls, true) > 0) bad.push(fmt(c, o));
  }
  assert.ok(roomy > 1_000, `CONTROL: only ${roomy} roomy cases`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} of ${roomy} roomy cases still overlap after the move`);
});

test('P6. the CB3 picture: SELL box, Entry text found ABOVE the Stop label after the tag walk, at the pane heights where it happened and the ones around them (170, 190, 193, 290)', () => {
  for (const H of [170, 190, 193, 290]) {
    const E = 50, ls = labelsFor(E, 31, 69);   /* entry line 50, stop line 31 (above, 19 px), target line 69 (below, 19 px): the CB3 picture with the new 19 px minimum */
    for (const naturalEntry of [16, 20, 28, 40, 46]) {
      const o = placeEntryAndRr(naturalEntry, 49, ls, H, true);
      assert.ok(entryCentre(o.entry) > centreOfLabel(ls[0]), `H ${H}: Entry centre ${entryCentre(o.entry)} is not below the Stop label centre ${centreOfLabel(ls[0])} (natural ${naturalEntry})`);
      assert.ok(entryCentre(o.entry) < centreOfLabel(ls[1]), `H ${H}: Entry centre ${entryCentre(o.entry)} is not above the Target label centre ${centreOfLabel(ls[1])}`);
    }
  }
});

/* THE BOX MODEL IS READ FROM THE LIBRARY AND FROM THE COMPONENT, not assumed (PM, round 3): the placement code works in glyph boxes (10 px) inside text rects padded by BOX_TEXT_PAD; if klinecharts changes its default padding or a box text
 * gets another size, the numbers in lib/boxLabelPlacement.ts are wrong without any test noticing. */
import { readFileSync, existsSync } from 'node:fs';
import { BOX_TEXT_PAD, BOX_GLYPH_H, BOX_LABEL_APART_PX } from '../lib/boxLabelPlacement.ts';
test('P7. the default text padding of klinecharts (the overlay text style) is BOX_TEXT_PAD, top and bottom', () => {
  const p = ['node_modules/klinecharts/dist/index.esm.js'].find((x) => existsSync(new URL(`../${x}`, import.meta.url)));
  assert.ok(p, 'CONTROL: klinecharts is not installed');
  const src = readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const at = src.indexOf('function getDefaultOverlayStyle()'); assert.ok(at > 0, 'CONTROL: getDefaultOverlayStyle was not found in klinecharts');
  const textAt = src.indexOf('function text()', at); assert.ok(textAt > at && textAt - at < 3000, 'CONTROL: the overlay text style was not found');
  const block = src.slice(textAt, textAt + 900);
  const top = /paddingTop:\s*(\d+)/.exec(block)?.[1], bottom = /paddingBottom:\s*(\d+)/.exec(block)?.[1];
  assert.equal(Number(top), BOX_TEXT_PAD, `klinecharts' default paddingTop is ${top}, the placement code assumes ${BOX_TEXT_PAD}`);
  assert.equal(Number(bottom), BOX_TEXT_PAD, `klinecharts' default paddingBottom is ${bottom}, the placement code assumes ${BOX_TEXT_PAD}`);
  assert.equal(BOX_LABEL_APART_PX, BOX_TEXT_PAD + BOX_GLYPH_H + BOX_GLYPH_H / 2, 'the 19 px minimum is no longer derived from the text box');
});
test('P8. the four box texts (Target, Stop, Entry, R:R) are drawn at size BOX_GLYPH_H and set no padding of their own', () => {
  const src = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').split('\n');
  for (const frag of ['text: tp.text', 'text: sp.text', "text: narrow ? 'E' : d.entryText", 'text: d.rrText']) {
    const line = src.find((l) => l.includes(frag)); assert.ok(line, `CONTROL: the text line "${frag}" was not found`);
    assert.match(line!, new RegExp(`size: ${BOX_GLYPH_H}\\b`), `the box text "${frag}" is not drawn at size ${BOX_GLYPH_H}`);
    assert.ok(!/padding/i.test(line!), `the box text "${frag}" sets its own padding, so the 4 px model is wrong for it`);
  }
});
