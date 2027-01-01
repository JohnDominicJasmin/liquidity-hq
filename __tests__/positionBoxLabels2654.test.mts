/* QA: the Draw Structure position box keeps its Target / Entry / Stop labels apart. PR #2654, #1263 L104 (QA finding on staging shots at 390 px).
 * THE WRITTEN RULE (the PR body + #1263 L103/L104 + the 2026-11-18 rule it must not break): at 390 px the labels are the short forms T / E / S, no two labels share a place on the screen; a Target or Stop label sits at least 14 px from the entry line,
 * pushed away from it; and (PM/QA 2026-11-18) ONLY A LEVEL OUTSIDE THE PANE is pinned to the pane edge with the full value and an arrow toward it.
 * HOW IT IS MEASURED. The real overlay code is cut out of components/KLineProChart.tsx (the positionBox createPointFigures), compiled with the TypeScript compiler and RUN on chosen entry / target / stop pixel positions; every text it would draw is turned
 * into a rectangle (10 px high; WIDTH IS AN ESTIMATE: 6 px per character for 10 px bold text). Pairs of rectangles that overlap are overprinted labels. There is no canvas here: how it really looks is a browser cell on GitHub CI.
 *   P1  390 px, entry mid-pane, every stop/target distance from 1 to 130 px, BUY and SELL: no two of T / E / S / R:R overlap (this is what the PR fixes; it is RED on the base commit, see P8)
 *   P2  the 14 px rule: a Target / Stop label's anchor is at least 14 px from the entry line, on the side away from it
 *   P3  the short forms: T / E / S below 460 px; the full "Target ... / Entry ... / Stop ..." text at 460 px and above
 *   P4  1280 px, entry mid-chart (box 420 px wide): no two labels overlap at any distance
 *   P5  AN ARROW MEANS "THE LEVEL IS OFF THE PANE": a Target or Stop whose own level is inside the pane never gets the up / down arrow (a label pushed past the pane edge by the BOX_LABEL_APART_PX rule must not turn into "...  ↓")
 *   P6  entry near the pane edge at 390 (box low or high in the pane), tight stop / target: still no two labels overlap, for every case where the level's own label was NOT already pinned to the edge before the PR (pinned labels beside the entry are an older behaviour, not judged here)
 *   P8  CONTROL: with the 14 px rule switched off (APART_PX = 0) in a scratch compile, P1's check finds the overprint; so P1 can go red
 * NOT COVERED: the Channel top / bottom tags (another overlay, untouched by the PR, so QA's "Entry overlaps the Channel top tag" is NOT addressed), the caption at the bottom-left, text widths, and how the canvas really draws. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { placeEntryAndRr, BOX_LABEL_APART_PX, BOX_TEXT_PAD, BOX_TEXT_PAD_X, BOX_TEXT_H, BOX_GLYPH_H } from '../lib/boxLabelPlacement.ts';

const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ROW 350 (#3787): the cut-out overlay code asks captionPlace, noteDrawnTexts and textFigureBox; the REAL ones are cut out of the same file. These tests have no chart, so the caption keeps its home place and the noting does nothing visible. */
const ROW350 = (() => {
  const a = SRC.indexOf('const drawnTexts = new WeakMap'), b = SRC.indexOf('const base = { totalStep: 1', a);
  if (a < 0 || b < 0) throw new Error('CONTROL: the row 350 block (drawnTexts ... captionPlace) was not found');
  return new Function('textW', 'BOX_GLYPH_H', 'BOX_TEXT_PAD', 'BOX_TEXT_PAD_X', 'fmtPx', 'strategyMarkBoxes', 'srTagBoxesDrawn',
    `function __mk() {\n${((c: string) => ts.transpileModule(c, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText)(SRC.slice(a, b))}\nreturn { captionPlace, noteDrawnTexts, textFigureBox };\n}\nreturn __mk();`)(
    (t: string, s: number) => t.length * s * 0.6, 10, 0, 3, (n: number) => String(n), () => [], () => []) as { captionPlace: unknown; noteDrawnTexts: unknown; textFigureBox: unknown };
})();


interface Fig { type: string; attrs: { x?: number; y?: number; text?: string; align?: string; baseline?: string }; styles?: { color?: string } }
type Pt = { x: number; y: number };
type Overlay = (a: { overlay: { extendData: Record<string, unknown> }; coordinates: Pt[]; bounding: { width: number; height: number } }) => Fig[];

/* #2761: the overlay reads srTagCenters / clearOfSrTags / srTagPricesRef from the component's scope. The REAL helpers are cut out of the same file and the S/R layer is OFF here (no tag prices), so every label sits exactly where it did before the PR: this file keeps judging the box's own spacing, not the tag clearance (that is __tests__/srTagClearance2761.test.mts). */
const cutBlock = (re: RegExp): string => { const m = re.exec(SRC); assert.ok(m, `CONTROL: ${re} not found`); let i = SRC.indexOf('{', m.index + m[0].length - 1), d = 0; for (; i < SRC.length; i++) { if (SRC[i] === '{') d++; else if (SRC[i] === '}') { d--; if (d === 0) break; } } return SRC.slice(m.index, i + 1); };
const srHelperJs = ts.transpileModule(`const SR_TAG_APART_PX = ${/const SR_TAG_APART_PX = (\d+);/.exec(SRC)![1]};\nconst SR_TAG_H = ${/const SR_TAG_H = (\d+);/.exec(SRC)![1]};\n${cutBlock(/function srTagLayout\(/)}\n${cutBlock(/function srTagCenters\(/)}\n${cutBlock(/function clearOfSrTags\(/)}`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const srHelpers = new Function(`${srHelperJs}\nreturn { srTagCenters, clearOfSrTags };`)() as { srTagCenters: unknown; clearOfSrTags: unknown };

function compile(mutate?: (s: string) => string): Overlay {
  const a = SRC.indexOf("name: 'positionBox', totalStep: 3,"); assert.ok(a > 0, 'CONTROL: the positionBox overlay was not found');
  const c = SRC.indexOf('createPointFigures:', a), r = SRC.indexOf('return out;', c), end = SRC.indexOf('\n          },', r);
  assert.ok(c > a && r > c && end > r, 'CONTROL: the end of the positionBox function was not found');
  const fn = SRC.slice(c + 'createPointFigures:'.length, end + '\n          }'.length);
  /* 00dda2159 (28 Dec): the box's labels are placed by positionBoxLayout, one function above the overlay (the line names read the same answer); it is cut out as well and the overlay is handed it. The mutation (P8) is applied to the layout source, where the 14 px rule now lives. */
  const lStart = SRC.indexOf('const positionBoxLayout = ('), lEnd = SRC.indexOf("/* the drawn boxes of the strategy trade box's labels", lStart);
  assert.ok(lStart > 0 && lEnd > lStart, 'CONTROL: positionBoxLayout was not found'); assert.ok(lStart < a, 'CONTROL: positionBoxLayout sits ahead of the overlay');
  let layout = SRC.slice(lStart, lEnd);
  if (mutate) { const m = mutate(layout); assert.notEqual(m, layout, 'CONTROL: the mutation changed nothing'); layout = m; }
  const js = ts.transpileModule(`${layout}\nconst f = ${fn};`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  /* #3539: the box asks lib/boxLabelPlacement.ts where its Entry and R:R text go; the REAL function is handed to the cut-out overlay */
  return new Function('resolveCssColor', 'withAlpha', 'srTagCenters', 'clearOfSrTags', 'placeEntryAndRr', 'BOX_LABEL_APART_PX', 'BOX_TEXT_PAD', 'BOX_TEXT_PAD_X', 'srTagPricesRef', 'chartRef', 'srTagsOf', 'groundTextStyle', 'BOX_HALF_H', 'BOX_GLYPH_H', 'srTagBoxes', 'textW', 'captionPlace', 'textFigureBox', `${js}\nreturn f;`)((v: string) => v, (v: string) => v, srHelpers.srTagCenters, srHelpers.clearOfSrTags, placeEntryAndRr, BOX_LABEL_APART_PX, BOX_TEXT_PAD, BOX_TEXT_PAD_X, { current: [] }, { current: null }, () => [], () => ({ backgroundColor: 'var(--bg)', borderSize: 0, borderRadius: 0, paddingTop: BOX_TEXT_PAD, paddingBottom: BOX_TEXT_PAD, paddingLeft: BOX_TEXT_PAD_X, paddingRight: BOX_TEXT_PAD_X }), 5, BOX_GLYPH_H, () => [], (text: string, size: number) => text.length * size * 0.6, ROW350.captionPlace, ROW350.textFigureBox) as Overlay;   /* #3560: groundTextStyle() and BOX_HALF_H as the component reads them */
}
const real = compile();

const CHAR_W = 6, LINE_H = BOX_TEXT_H;   /* the drawn box of a text: 10 px glyphs + 2 x BOX_TEXT_PAD (the lib's constant), on an opaque chart-colour background (#3539, round 4) */
const TEXTS = { hasTarget: true, targetText: 'Target $64,000.00 (+2.00%)', entryText: 'Entry $62,720.00', stopText: 'Stop $62,000.00 (-1.15%)', rrText: 'R:R 2.8', caption: 'Levels from the Channel strategy, not a prediction.' };
interface Lab { role: 'T' | 'E' | 'S' | 'R' | 'C'; text: string; x0: number; x1: number; y0: number; y1: number; anchorY: number }
function layout(fn: Overlay, W: number, H: number, e: Pt, t: Pt | null, s: Pt, extra: Record<string, unknown> = {}): Lab[] {
  const figs = fn({ overlay: { extendData: { ...TEXTS, hasTarget: t !== null, rrText: t !== null ? TEXTS.rrText : '', ...extra } }, coordinates: [e, t ?? e, s], bounding: { width: W, height: H } });
  const out: Lab[] = [];
  for (const f of figs.filter((x) => x.type === 'text')) {
    const { x = 0, y = 0, text = '', align, baseline } = f.attrs, w = text.length * CHAR_W;
    const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, /* RE-ANCHORED ON PURPOSE (#3539, round 4): a hanging text (baseline top) covers y .. y+B, a standing one (baseline bottom) y-B .. y, B = BOX_TEXT_H. History: the first rule used y .. y+10 / y-10 .. y; round 2 used the glyphs inside an 18 px library chip (y+4 / y-14); the chip is gone. */
    y0 = baseline === 'top' ? y : baseline === 'bottom' ? y - LINE_H : y - LINE_H / 2;
    const color = f.styles?.color, role = color === 'var(--green)' ? 'T' : color === 'var(--red)' ? 'S' : text.startsWith('R:R') ? 'R' : text.startsWith('Levels') ? 'C' : 'E';
    out.push({ role, text, x0, x1: x0 + w, y0, y1: y0 + LINE_H, anchorY: y });
  }
  return out;
}
const overlap = (a: Lab, b: Lab) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
function collisions(labs: Lab[]): string[] {
  const own = labs.filter((l) => l.role !== 'C'), bad: string[] = [];
  for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) if (overlap(own[i], own[j])) bad.push(`${own[i].role}"${own[i].text.slice(0, 14)}" over ${own[j].role}"${own[j].text.slice(0, 14)}"`);
  return bad;
}
/* BUY: target above the entry (smaller y), stop below. SELL: the mirror. */
function scene(dir: 'BUY' | 'SELL', ey: number, x: number, dStop: number, dTarget: number | null): { e: Pt; t: Pt | null; s: Pt } {
  const k = dir === 'BUY' ? 1 : -1;
  return { e: { x, y: ey }, s: { x, y: ey + k * dStop }, t: dTarget == null ? null : { x, y: ey - k * dTarget } };
}
const STOPS = [1, 2, 4, 6, 8, 10, 12, 14, 16, 20, 30, 65, 130], TARGETS: Array<number | null> = [null, 1, 3, 6, 12, 14, 20, 30, 65, 130];
function sweep(fn: Overlay, W: number, H: number, ey: number, x: number, filter: (l: Lab[], sc: ReturnType<typeof scene>) => string[]): string[] {
  const bad: string[] = [];
  for (const dir of ['BUY', 'SELL'] as const) for (const ds of STOPS) for (const dt of TARGETS) {
    const sc = scene(dir, ey, x, ds, dt);
    const off = [sc.s.y, sc.t?.y ?? ey].some((y) => y < 0 || y > H);   // a level off the pane is pinned to the edge by design (2026-11-18): not this test
    if (off) continue;
    for (const b of filter(layout(fn, W, H, sc.e, sc.t, sc.s), sc)) bad.push(`${dir} stop ${ds}px target ${dt ?? 'none'}: ${b}`);
  }
  return bad;
}

test('P1. 390 px, entry mid-pane: T / E / S / R:R never overlap, for every stop and target distance', () => {
  for (const H of [300, 420]) assert.deepEqual(sweep(real, 366, H, Math.round(H / 2), 286, (l) => collisions(l)), []);
});
test('P2. a Target or Stop label sits at least BOX_LABEL_APART_PX (1.5 text boxes = 15 px) from the entry line, on the side away from it, so Target, Entry and Stop always have 10 px each', () => {
  const bad: string[] = [];
  for (const dir of ['BUY', 'SELL'] as const) for (const ds of STOPS) for (const dt of TARGETS) {
    const sc = scene(dir, 150, 286, ds, dt), labs = layout(real, 366, 300, sc.e, sc.t, sc.s);
    for (const [role, lvl] of [['T', sc.t], ['S', sc.s]] as const) {
      const lab = labs.find((l) => l.role === role); if (!lab || !lvl) continue;
      const away = Math.sign(lvl.y - sc.e.y) || 1;
      if (Math.abs(lab.anchorY - sc.e.y) < BOX_LABEL_APART_PX - 1e-9 || Math.sign(lab.anchorY - sc.e.y) !== away) bad.push(`${dir} ${role} level ${lvl.y - sc.e.y}px away: label anchor ${lab.anchorY - sc.e.y}px from the entry`);
    }
  }
  assert.deepEqual(bad, []);
});
test('P3. whole words with the price on every width: no T / E / S short forms (PM, 31 Dec)', () => {
  const sc = scene('BUY', 150, 286, 40, 80);
  for (const W of [320, 366, 459, 460, 800, 1200]) {
    const own = layout(real, W, 300, sc.e, sc.t, sc.s).filter((l) => l.role !== 'C' && l.role !== 'R');
    assert.deepEqual(own.map((l) => l.text).sort(), ['Entry $62,720.00', 'Stop $62,000.00 (-1.15%)', 'Target $64,000.00 (+2.00%)'], `${W} px: the box's three words are not written in full`);
    for (const l of own) assert.ok(l.text.length > 1 && !/^[TES]$/.test(l.text), `${W} px: a short form "${l.text}"`);
  }
});
test('P3b. an Entry or R:R text never passes the right edge of the pane, at any width and any place of the box', () => {
  const bad: string[] = []; let n = 0;
  for (const W of [320, 340, 366, 390, 420, 459, 500]) for (const f of [0.25, 0.4, 0.55, 0.7, 0.85, 1]) for (const dir of ['BUY', 'SELL'] as const) {
    const sc = scene(dir, 150, Math.round(W * f), 40, 80);
    for (const l of layout(real, W, 300, sc.e, sc.t, sc.s)) { n++; if (l.role !== 'C' && l.x1 > W + 0.5) bad.push(`${dir} W${W} x${Math.round(W * f)} ${l.role} "${l.text}" ends at ${l.x1.toFixed(0)}`); }
  }
  assert.ok(n > 300, 'CONTROL: only ' + n + ' labels were looked at'); assert.deepEqual(bad.slice(0, 6), [], `${bad.length} labels past the right edge`);
});
test('P4. 1280 px, entry mid-chart (a 420 px box): no two labels overlap at any distance', () => {
  assert.deepEqual(sweep(real, 1200, 500, 250, 600, (l) => collisions(l)), []);
});
test('P5. an arrow only for a level that is off the pane: a label pushed past the pane edge by the BOX_LABEL_APART_PX rule is not an off-pane level', () => {
  const bad: string[] = [];
  for (const dir of ['BUY', 'SELL'] as const) for (const ey of [12, 18, 24, 276, 282, 288]) for (const ds of [1, 2, 4, 6, 8]) for (const dt of [null, 1, 3, 6]) {
    const sc = scene(dir, ey, 286, ds, dt), H = 300;
    const inside = (y: number) => y >= 10 && y <= H - 10;   // the pin margin: the code itself only pins a label that would sit within 10 px of the edge
    for (const lab of layout(real, 366, H, sc.e, sc.t, sc.s)) {
      const lvl = lab.role === 'T' ? sc.t : lab.role === 'S' ? sc.s : null;
      if (lvl && inside(lvl.y) && /[↑↓]/.test(lab.text)) bad.push(`${dir} entry y${ey} ${lab.role} level y${lvl.y} is ON the pane but the label reads "${lab.text}"`);
    }
  }
  assert.deepEqual(bad, []);
});
test('P6. 390 px, entry near the pane edge: still no two labels overlap wherever the level was not already pinned before the PR', () => {
  const H = 300, pinnedBefore = (sc: ReturnType<typeof scene>) => [sc.t ? (sc.t.y < sc.e.y ? sc.t.y + 3 : sc.t.y - 3) : 100, sc.s.y > sc.e.y ? sc.s.y - 3 : sc.s.y + 3].some((y) => y < 10 || y > H - 10);
  const bad: string[] = [];
  for (const ey of [24, 276]) bad.push(...sweep(real, 366, H, ey, 286, (l, sc) => (pinnedBefore(sc) ? [] : collisions(l))).map((b) => `entry y${ey}: ${b}`));
  assert.deepEqual(bad, []);
});
test('P8. CONTROL: with the BOX_LABEL_APART_PX rule switched off, P1\'s check finds the overprint (so P1 can go red)', () => {
  const off = compile((s) => s.replace('const APART_PX = BOX_LABEL_APART_PX;', 'const APART_PX = 0;').replace('targetBox ? [targetBox] : []', '[]'));
  assert.ok(sweep(off, 366, 300, 150, 286, (l) => collisions(l)).length > 0, 'CONTROL: no overprint found without the rule, so P1 proves nothing');
  assert.ok(sweep(real, 366, 300, 150, 286, (l) => collisions(l)).length === 0, 'the real code still overprints');
});

/* #2769 (QA #1263 at 390 px: the box's "E" and "R:R" printed within 6 px of the strategy's own "Entry $x" level label): when the strategy labels the entry the box prints no second Entry text, and the level label's place (entry y - 9) is an obstacle for the other box labels; with no level label nothing changes. */
function layoutWith(fn: Overlay, W: number, H: number, e: Pt, t: Pt | null, s: Pt, extra: Record<string, unknown>): Lab[] {
  const figs = fn({ overlay: { extendData: { ...TEXTS, hasTarget: t !== null, rrText: t !== null ? TEXTS.rrText : '', ...extra } }, coordinates: [e, t ?? e, s], bounding: { width: W, height: H } });
  const out: Lab[] = [];
  for (const f of figs.filter((x) => x.type === 'text')) { const { x = 0, y = 0, text = '', align, baseline } = f.attrs, w = text.length * CHAR_W; const x0 = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y0 = baseline === 'top' ? y : baseline === 'bottom' ? y - LINE_H : y - LINE_H / 2; const color = f.styles?.color; const role = color === 'var(--green)' ? 'T' : color === 'var(--red)' ? 'S' : text.startsWith('R:R') ? 'R' : text.startsWith('Levels') ? 'C' : 'E'; out.push({ role, text, x0, x1: x0 + w, y0, y1: y0 + LINE_H, anchorY: y }); }
  return out;
}
test('P12. (row 337 follow-up, Dev\'s label fix A) the trade\'s direction (extendData.long) decides the sides: Target on the trade\'s side, Stop on the other, even with the target on the entry\'s pixel row and the stop 1 px away; no overlap, both within 30 px of their line, at 390 and 1280', () => {
  for (const [W, x] of [[366, 286], [1000, 700]] as const) for (const long of [true, false]) {
    const e = { x, y: 150 }, tg = { x, y: 150 }, st = { x, y: long ? 151 : 149 };
    const labs = layout(real, W, 300, e, tg, st, { long }), T = labs.find((l) => l.role === 'T'), S = labs.find((l) => l.role === 'S');
    assert.ok(T && S, `CONTROL: ${long ? 'long' : 'short'} at ${W}: no Target or Stop label was drawn`);
    assert.equal(Math.sign(T!.anchorY - e.y), long ? -1 : 1, `${long ? 'long' : 'short'} at ${W}: the Target label is not on the trade's side (anchor ${T!.anchorY - e.y} px from the entry)`);
    assert.equal(Math.sign(S!.anchorY - e.y), long ? 1 : -1, `${long ? 'long' : 'short'} at ${W}: the Stop label is not on the other side (anchor ${S!.anchorY - e.y} px from the entry)`);
    assert.deepEqual(collisions(labs), [], `${long ? 'long' : 'short'} at ${W}: labels overlap`);
    assert.ok(Math.abs(T!.anchorY - tg.y) <= 30, `${long ? 'long' : 'short'} at ${W}: the Target label stands ${Math.abs(T!.anchorY - tg.y)} px from its line`); assert.ok(Math.abs(S!.anchorY - st.y) <= 30, `${long ? 'long' : 'short'} at ${W}: the Stop label stands ${Math.abs(S!.anchorY - st.y)} px from its line`);
  }
});
test('P9. #2769: entryLabelled = no Entry / E text from the box, and no box label prints on the level label\'s place (RE-ANCHORED #3539: glyph boxes of 10 px, so centres closer than 10 px; it was 14 on the old 10 px model with a margin)', () => {
  let n = 0; const bad: string[] = [];
  for (const W of [366, 700]) for (const H of [300, 420]) for (const dir of ['BUY', 'SELL'] as const) for (const ds of [10, 14, 20, 30, 65]) for (const dt of [null, 12, 20, 30, 65] as Array<number | null>) {
    const sc = scene(dir, Math.round(H / 2), 286, ds, dt); const labs = layoutWith(real, W, H, sc.e, sc.t, sc.s, { entryLabelled: true }); const on = layoutWith(real, W, H, sc.e, sc.t, sc.s, { entryLabelled: false }); n++;
    if (labs.some((l) => l.role === 'E')) bad.push(`${dir} ds ${ds} dt ${dt} W ${W}: an Entry text is still printed`);
    if (!on.some((l) => l.role === 'E')) bad.push(`CONTROL ${dir} ds ${ds} dt ${dt} W ${W}: entryLabelled false lost its Entry text`);
    const place = sc.e.y - 9; for (const l of labs.filter((x) => x.role === 'R')) { const c = (l.y0 + l.y1) / 2; if (Math.abs(c - place) < 10) bad.push(`${dir} ds ${ds} dt ${dt} W ${W}: R:R centre ${c} is ${Math.abs(c - place).toFixed(1)} px from the level label's place ${place}`); }
  }
  console.log(`[P9] ${n} scenes`); assert.deepEqual(bad.slice(0, 6), [], `${bad.length} problems`);
});
test('P10. #2769: with no level label (entryLabelled false or absent) the output is exactly what it was', () => {
  let n = 0; for (const W of [366, 700]) for (const dir of ['BUY', 'SELL'] as const) for (const ds of [4, 10, 20, 65]) for (const dt of [null, 6, 30] as Array<number | null>) { const sc = scene(dir, 150, 286, ds, dt); const a = layoutWith(real, W, 300, sc.e, sc.t, sc.s, {}); const b = layoutWith(real, W, 300, sc.e, sc.t, sc.s, { entryLabelled: false }); n++; assert.deepEqual(b, a, `${dir} ds ${ds} dt ${dt} W ${W}: entryLabelled false changed the output`); assert.ok(a.some((l) => l.role === 'E')); }
  console.log(`[P10] ${n} scenes`);
});

test('P11. #3542: EVERY figure the position box returns ignores events (a click, hover or drag on an alert line or a drawing under the box reaches it), at 390 and 1280 px, BUY and SELL, with and without a target', () => {
  let n = 0; const bad: string[] = [];
  for (const W of [366, 700, 1100]) for (const dir of ['BUY', 'SELL'] as const) for (const dt of [null, 30, 65] as Array<number | null>) {
    const sc = scene(dir, 150, 286, 30, dt);
    const figs = real({ overlay: { extendData: { ...TEXTS, hasTarget: sc.t !== null, rrText: sc.t !== null ? TEXTS.rrText : '', status: 'x' } }, coordinates: [sc.e, sc.t ?? sc.e, sc.s], bounding: { width: W, height: 300 } }) as Array<Fig & { ignoreEvent?: boolean }>;
    assert.ok(figs.length >= 4, `CONTROL: the box returned only ${figs.length} figures`);
    for (const f of figs) { n++; if (f.ignoreEvent !== true) bad.push(`${dir} W ${W} dt ${dt}: a ${f.type} figure ("${(f.attrs.text ?? '').slice(0, 16)}") does not ignore events`); }
  }
  assert.ok(n > 40, `CONTROL: only ${n} figures were checked`); assert.deepEqual(bad.slice(0, 5), [], `${bad.length} figures take events`);
});
