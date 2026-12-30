/**
 * lib/boxLabelPlacement.ts (#3539): WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, written from the rule and not from the code (QA, release #3529, round 4: opaque boxes).
 *
 * THE BOX MODEL, from the lib's own constants (PM: "take the constants from the lib"): every box text has an OPAQUE background in the chart's colour and vertical padding BOX_TEXT_PAD (0 now), so its drawn box is
 * B = BOX_TEXT_H = 10 + 2 * BOX_TEXT_PAD tall. A text that HANGS from its attrs.y (baseline top) covers y .. y+B (centre y + B/2); a text that STANDS on it (baseline bottom) covers y-B .. y (centre y - B/2).
 * Target and Stop keep BOX_LABEL_APART_PX = 1.5 B from the entry line, so Target, Entry and Stop stack exactly (e-1.5B .. e-0.5B, e-0.5B .. e+0.5B, e+0.5B .. e+1.5B).
 *
 * THE RULE (PM 2026-12-24), judged centre to centre:
 *   - Entry: its centre must be BELOW the centre of every label whose level is above the entry line, and ABOVE the centre of every label whose level is below it (strict).
 *   - R:R is a ratio, not a price level: no order against Stop and Target; its centre not above Entry's centre (it stays below Entry) and it must not print on Entry, Stop or Target.
 *   - The natural place is kept ONLY when the order is right AND no two of the box's own texts overlap. Otherwise the texts move.
 *   - When the strategy labels the entry itself (`withEntry` false) the box prints NO Entry text: the entry number comes back untouched and R:R alone moves off any label it prints on.
 * The oracle below is that rule coded again here; "a right spot exists" is found by trying every candidate y near the labels and the pane edges (Entry box inside the pane: y in [B, H]; R:R box: y in [0, H - B]).
 *
 * WHAT IS RUN: pane heights 150, 170, 190, 193, 290, 430, 614, 900; BUY and SELL; with and without a Target; both box kinds (withEntry true and false); entry line from 24 px to the pane bottom less 24 in steps of 7;
 * Stop 15 / 22 / 70 px away, Target 15 / 60 px away (the labels' anchors are pushed to BOX_LABEL_APART_PX from the entry line as the component does); the natural places the S/R-tag walk can leave.
 * Rounds before: dcc1c89df (10 px model): 2,466 of 41,384 repairable cases in the wrong order; 0bdbbedc4: Entry and Stop 1 px apart; b9e003f3f: blue 18 px chips covered the lower part of earlier texts.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { placeEntryAndRr as placeRaw, BOX_TEXT_H as B, BOX_TEXT_PAD, BOX_GLYPH_H, BOX_LABEL_APART_PX, BOX_TEXT_PAD_X, type BoxLabel } from '../lib/boxLabelPlacement.ts';
/* 8977463af (28 Dec): placeEntryAndRr can leave Entry / R:R out (null) only when it is given the entry line's y (7th argument). Every case in this file gives none, so nothing may be left out: the wrapper pins that ("without lineY it behaves as before") and keeps the numbers typed as numbers. The 30 px limit is tested in entryRrLimit1228.test.mts. */
const placeEntryAndRr = (...a: Parameters<typeof placeRaw>): { entry: number; rr: number } => { const o = placeRaw(...a); assert.ok(a[6] !== undefined || (o.entry !== null && o.rr !== null), 'without the entry line\x27s y nothing may be left out'); return { entry: o.entry as number, rr: o.rr as number }; };

const GLYPH = B;   /* the drawn box of one text (see the header) */
const glyphTopOfLabel = (l: BoxLabel) => (l.hang ? l.y : l.y - B);
const centreOfLabel = (l: BoxLabel) => glyphTopOfLabel(l) + B / 2;
const entryTop = (e: number) => e - B, entryCentre = (e: number) => e - B / 2;
const rrTop = (r: number) => r, rrCentre = (r: number) => r + B / 2;

const orderOk = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): boolean => (!withEntry || rrCentre(r) >= entryCentre(e)) && ls.every((l) => {
  const c = centreOfLabel(l);
  return !withEntry || (l.above ? entryCentre(e) > c : entryCentre(e) < c);
});
const overlapCount = (e: number, r: number, ls: BoxLabel[], withEntry: boolean): number => {
  const b: Array<[number, number]> = [...(withEntry ? [[entryTop(e), entryTop(e) + GLYPH] as [number, number]] : []), [rrTop(r), rrTop(r) + GLYPH], ...ls.map((l): [number, number] => [glyphTopOfLabel(l), glyphTopOfLabel(l) + GLYPH])];
  let n = 0; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) if (b[i][0] < b[j][1] && b[j][0] < b[i][1]) n++; return n;
};
const labelsFor = (E: number, S: number, T: number | null): BoxLabel[] => {
  /* the anchor sits 6 px from its level line, and never closer to the entry line than BOX_LABEL_APART_PX (the component pushes it out) */
  const mk = (line: number): BoxLabel => (line < E ? { y: Math.min(line + 6, E - BOX_LABEL_APART_PX), hang: true, above: true } : { y: Math.max(line - 6, E + BOX_LABEL_APART_PX), hang: false, above: false });
  return [mk(S), ...(T === null ? [] : [mk(T)])];
};
type Case = { H: number; side: 'BUY' | 'SELL'; withTarget: boolean; withEntry: boolean; E: number; S: number; T: number; ls: BoxLabel[]; en: number; rn: number };
function* grid(): Generator<Case> {
  for (const H of [150, 170, 190, 193, 290, 430, 614, 900]) for (const side of ['BUY', 'SELL'] as const) for (const withTarget of [true, false]) for (const withEntry of [true, false]) {
    for (let E = 24; E <= H - 24; E += 7) for (const ds of [15, 22, 70]) for (const dt of [15, 60]) {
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
  const cand = new Set<number>([0, B, c.H - B, c.H, c.en, c.rn]);
  for (const l of c.ls) for (const d of [-25, -20, -15, -12, -10, -8, -5, -1, 0, 1, 5, 8, 10, 12, 15, 20, 25]) { cand.add(l.y + d); cand.add(glyphTopOfLabel(l) + d); cand.add(glyphTopOfLabel(l) + B + d); }
  return [...cand].filter((v) => v >= 0 && v <= c.H);
}
function bestOf(c: Case): { exists: boolean; minOverlap: number } {
  const cs = candidates(c), csE = cs.filter((v) => v >= B && v <= c.H), csR = cs.filter((v) => v >= 0 && v <= c.H - B);   /* boxes inside the pane: Entry y-B..y, R:R y..y+B */
  let exists = false, minOverlap = Infinity;
  for (const e of c.withEntry ? csE : [c.en]) for (const r of csR) if (orderOk(e, r, c.ls, c.withEntry)) { exists = true; minOverlap = Math.min(minOverlap, overlapCount(e, r, c.ls, c.withEntry)); }
  return { exists, minOverlap };
}

test('CONTROL: the grid is big and holds right-order, wrong-order and overlapping cases', () => {
  let total = 0, wrong = 0, overlapping = 0;
  for (const c of grid()) { total++; if (!orderOk(c.en, c.rn, c.ls, c.withEntry)) wrong++; else if (overlapCount(c.en, c.rn, c.ls, c.withEntry) > 0) overlapping++; }
  assert.ok(total > 100_000, `grid too small: ${total}`); assert.ok(wrong > 15_000, `wrong-order cases: ${wrong}`); assert.ok(overlapping > 5_000, `right-order but overlapping cases: ${overlapping}`);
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
    const E = 50, ls = labelsFor(E, 31, 69);   /* entry line 50, stop line 31 (above), target line 69 (below): the CB3 picture with the new 15 px minimum */
    for (const naturalEntry of [16, 20, 28, 40, 46]) {
      const o = placeEntryAndRr(naturalEntry, 49, ls, H, true);
      assert.ok(entryCentre(o.entry) > centreOfLabel(ls[0]), `H ${H}: Entry centre ${entryCentre(o.entry)} is not below the Stop label centre ${centreOfLabel(ls[0])} (natural ${naturalEntry})`);
      assert.ok(entryCentre(o.entry) < centreOfLabel(ls[1]), `H ${H}: Entry centre ${entryCentre(o.entry)} is not above the Target label centre ${centreOfLabel(ls[1])}`);
    }
  }
});

/* THE BOX MODEL IS READ FROM THE COMPONENT, not assumed (PM, round 4): the library's own default text style (an 18 px blue chip, #1677ff, padding 4) is NOT what the box may use any more; every one of the six texts of the
 * position box sets its own OPAQUE background in the chart's colour, no border, no radius and its own vertical padding BOX_TEXT_PAD, so the drawn box is the 10 px box the placement code works in. */
import { readFileSync } from 'node:fs';
test('P7. the constants are consistent: B = glyph + 2 x padding, the minimum distance is 1.5 B, and the Entry box fits exactly between Target and Stop', () => {
  assert.equal(BOX_GLYPH_H, 10, 'the box texts are size 10'); assert.equal(B, BOX_GLYPH_H + 2 * BOX_TEXT_PAD, 'BOX_TEXT_H is not glyph + 2 x padding');
  assert.equal(BOX_LABEL_APART_PX, 1.5 * B, 'the minimum distance of Target/Stop from the entry line is not 1.5 box heights');
  assert.ok(BOX_TEXT_PAD >= 0 && BOX_TEXT_PAD <= 2, `BOX_TEXT_PAD ${BOX_TEXT_PAD} is out of the range anyone looked at`);
});
test('P8. the six texts of the position box (Target, Stop, Entry, R:R, caption, status) spread the SAME own style: opaque chart-colour background, border 0, radius 0, vertical padding BOX_TEXT_PAD, and size 10', () => {
  const src = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').split('\n');
  /* #3560: the style is ONE function for every chart text on the chart ground (groundTextStyle), and the box's own `boxText` is that function's answer */
  const gi = src.findIndex((l) => /^function groundTextStyle\(\) \{/.test(l)); assert.ok(gi >= 0, 'CONTROL: groundTextStyle() was not found'); const def = src[gi + 1]; assert.ok(def, 'CONTROL: the body of groundTextStyle() was not found');
  assert.ok(src.some((l) => /const boxText = groundTextStyle\(\);/.test(l)), 'the box texts no longer take the shared ground style (const boxText = groundTextStyle())');
  assert.equal(src.filter((l) => /text: OVERLAY_TEXT_DEFAULT,/.test(l)).length, 2, 'the chart default for an overlay text with no style of its own (transparent, no border: never the library blue) is not set in BOTH themes');
  assert.match(src.find((l) => /^const OVERLAY_TEXT_DEFAULT = /.test(l)) ?? '', /backgroundColor: 'transparent', borderColor: 'transparent', borderSize: 0, borderRadius: 0/, 'the default overlay text style is not transparent with no border');
  assert.match(def!, /backgroundColor: resolveCssColor\('var\(--bg\)'\)/, 'the box texts have no chart-colour background of their own: the library default (a blue chip) would come back');
  assert.match(def!, /borderSize: 0/, 'a box text has a border'); assert.match(def!, /borderRadius: 0/, 'a box text has rounded corners');
  assert.match(def!, /paddingTop: BOX_TEXT_PAD, paddingBottom: BOX_TEXT_PAD/, 'the box texts do not set their own vertical padding from BOX_TEXT_PAD');
  assert.match(def!, new RegExp(`paddingLeft: BOX_TEXT_PAD_X, paddingRight: BOX_TEXT_PAD_X`), 'the horizontal padding is not BOX_TEXT_PAD_X'); assert.equal(BOX_TEXT_PAD_X, 3, 'BOX_TEXT_PAD_X changed');
  /* 00dda2159 (28 Dec): the four labels are worked out by positionBoxLayout (one function, the line names read the same answer) and drawn by ONE line (`for (const lb of L.labels) out.push({ type: 'text', ... text: lb.text ... styles: { ...boxText, ...`); the caption and the status are still drawn on their own lines. So: the four texts must still reach that drawing (each one is pushed as a label with its own text), and every drawing line spreads the shared style. */
  const layoutSrc = src.join('\n'); const lAt = layoutSrc.indexOf('const positionBoxLayout = ('), lTo = layoutSrc.indexOf("/* the drawn boxes of the strategy trade box's labels", lAt); assert.ok(lAt > 0 && lTo > lAt, 'CONTROL: positionBoxLayout was not found'); const layoutOnly = layoutSrc.slice(lAt, lTo);
  for (const frag of ["key: 'target', text: tp.text", "key: 'stop', text: sp.text", "key: 'entry', text: et", "const et = d.entryText", 'const besideBox = (text: string)', "key: 'rr', text: d.rrText"]) assert.ok(layoutOnly.includes(frag), `the layout no longer pushes the label "${frag}"`);
  for (const frag of ['text: lb.text', 'text: d.caption', 'text: d.status']) {
    const line = src.find((l) => l.includes(frag)); assert.ok(line, `CONTROL: the text line "${frag}" was not found`);
    assert.match(line!, /styles: \{ \.\.\.boxText,/, `the box text "${frag}" does not spread the shared box style`);
    assert.match(line!, new RegExp(`size: ${BOX_GLYPH_H}\\b`), `the box text "${frag}" is not drawn at size ${BOX_GLYPH_H}`);
    assert.ok(!/padding|backgroundColor|border/i.test(line!.replace('...boxText', '')), `the box text "${frag}" overrides the shared style`);
  }
});
