/* WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, relative to its Stop and Target labels (QA run 51364719510, channel-box CB3 at 1280).
 *
 * components/KLineProChart.tsx first puts each of the four texts next to its line, then clearOfSrTags walks it to the nearest spot clear of the S/R tags in 2 px steps. Stop and Target are held to their side of
 * the entry afterwards (keepSide); Entry and R:R were not. A gap between two tag groups that is ONE pixel wide is missed by the 2 px steps, so the Entry text went 24 px the other way, above the Stop text, and
 * a 1 px change of the price scale (a live tick, a 7 px resize) flipped it back: right price, wrong place, wrong order.
 *
 * THE TEXT BOXES ARE NOT 10 PX (found on the CB3 recording, 2026-12-24): klinecharts draws an overlay text in a box with 4 px padding above and below (getTextRect: height = paddingTop + size + paddingBottom = 18). Baseline
 * 'top': the box starts at y and the glyphs sit at y+4 .. y+14. Baseline 'bottom': the box starts at y-18 and the glyphs sit at y-14 .. y-4. Everything below is judged on the GLYPHS (10 px high) and on their centres.
 *
 * THE RULE (PM 2026-12-24): where the natural places keep the order AND no two of the box's own texts overlap, nothing changes. Otherwise Entry and R:R move to the cheapest place: order first (never traded
 * for anything), then fewer overlapping texts, then fewer S/R tags within 14 px (a small cost), then the shortest move. The natural places are among the candidates, so the overlap count can never get worse.
 * When the strategy labels the entry itself the box prints NO Entry text (`withEntry` false): then only R:R is judged and moved. Pure, so it can be pinned across heights and for both box kinds. */

/** The glyph height of every box text: the `size: 10` of the four text figures in components/KLineProChart.tsx (positionBox overlay). */
export const BOX_GLYPH_H = 10;
/** The padding above and below an overlay text, from klinecharts' DEFAULT overlay text style (node_modules/klinecharts/dist/index.esm.js, getDefaultOverlayStyle: text.paddingTop 4, paddingBottom 4; getTextRect: height = paddingTop + size + paddingBottom,
 *  baseline 'bottom': box top = y - height; drawText: fillText at box top + paddingTop). A pin reads that default out of the library, so a library change turns it red. */
export const BOX_TEXT_PAD = 4;
/** Kept for the pins written against the first head (10 px boxes); same value as BOX_GLYPH_H. */
export const BOX_LABEL_H = BOX_GLYPH_H;
/** HOW FAR FROM THE ENTRY LINE a Target or Stop text must stay so that the Entry text always has a place between them (PM 2026-12-24). A hanging text at y covers y+4 .. y+14, so it ends at the entry line less half an Entry glyph
 *  (5 px) when y = entry - 19; a bottom text at y covers y-14 .. y-4 and starts 5 px under the line when y = entry + 19. Entry (10 px) then fits exactly between them: e-15..e-5, e-5..e+5, e+5..e+15. = pad + glyph + glyph/2. */
export const BOX_LABEL_APART_PX = BOX_TEXT_PAD + BOX_GLYPH_H + BOX_GLYPH_H / 2;
/** The same clearance clearOfSrTags keeps from an S/R tag centre. */
const TAG_APART_PX = 14;

/** A Stop or Target label: `y` is its attrs.y, `hang` true when the text hangs below y (baseline top), `above` true when its LEVEL is above the entry line. */
export interface BoxLabel { y: number; hang: boolean; above: boolean }

/** Where the GLYPHS of a text start (what the canvas's fillText receives as y): `y` is attrs.y, `hang` true for baseline 'top'. */
export const boxGlyphTop = (y: number, hang: boolean): number => (hang ? y + BOX_TEXT_PAD : y - BOX_TEXT_PAD - BOX_GLYPH_H);
const gTop = boxGlyphTop;
const labelTop = (l: BoxLabel): number => gTop(l.y, l.hang);
const labelBottom = (l: BoxLabel): number => labelTop(l) + BOX_GLYPH_H;
const labelCentre = (l: BoxLabel): number => labelTop(l) + BOX_GLYPH_H / 2;
const entryCentre = (y: number): number => gTop(y, false) + BOX_GLYPH_H / 2;
const rrCentre = (y: number): number => gTop(y, true) + BOX_GLYPH_H / 2;

/** True when the ENTRY text (a bottom-baseline text) is on the wrong side of a Stop/Target label, judged on glyph centres: below the label above it and above the label below it. R:R is a ratio, not a price level, so it has no
 *  order against Stop and Target (PM 2026-12-24); it only has to stay under the Entry text when both are printed. */
export function boxOrderWrong(entryY: number, rrY: number, others: BoxLabel[], withEntry = true): boolean {
  const e = entryCentre(entryY), r = rrCentre(rrY);
  for (const l of others) {
    const c = labelCentre(l);
    if (withEntry && (l.above ? e <= c : e >= c)) return true;
  }
  return withEntry && r < e;
}

/** How many pairs of the box's texts (Entry, R:R, and the Stop/Target labels) have glyphs that intersect; Entry is left out when it is not printed. */
export function boxOverlaps(entryY: number, rrY: number, others: BoxLabel[], withEntry = true): number {
  const boxes: Array<[number, number]> = [...(withEntry ? [[gTop(entryY, false), gTop(entryY, false) + BOX_GLYPH_H] as [number, number]] : []), [gTop(rrY, true), gTop(rrY, true) + BOX_GLYPH_H], ...others.map((l): [number, number] => [labelTop(l), labelBottom(l)])];
  let n = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) n++;
  return n;
}

const WRONG_ORDER_COST = 1e6, OVERLAP_COST = 1e3, TAG_COST = 5;

/** `entryNatural` / `rrNatural`: the attrs.y each text has after clearOfSrTags. `H`: the pane height. `tagCentres`: the S/R tag centres clearOfSrTags used (a small cost only). Returns the attrs.y of the Entry and R:R texts.
 *  A small search: candidate places are the pane edges, the natural places and the exact touching places around every Stop/Target label (Entry: label bottom + 14, label top + 4; R:R: label bottom - 4, label top - 14; and +-1),
 *  with R:R also at 8 px under the Entry candidate; every pair is scored (wrong order 1,000,000, each overlapping pair 1,000, each S/R tag within 14 px 5, one pixel moved 1) and the cheapest wins. */
export function placeEntryAndRr(entryNatural: number, rrNatural: number, others: BoxLabel[], H: number, withEntry = true, tagCentres: number[] = []): { entry: number; rr: number } {
  if (!others.length || (!boxOrderWrong(entryNatural, rrNatural, others, withEntry) && boxOverlaps(entryNatural, rrNatural, others, withEntry) === 0)) return { entry: entryNatural, rr: rrNatural };
  /* Both texts stay inside the pane as GLYPHS: Entry glyphs y-14 .. y-4 within 0..H, R:R glyphs y+4 .. y+14 within 0..H. A natural place outside that (the tag walk keeps labels in 10 .. H-4) is a candidate as it is. */
  const eLo = BOX_TEXT_PAD + BOX_GLYPH_H, eHi = H + BOX_TEXT_PAD, rLo = -BOX_TEXT_PAD, rHi = H - BOX_TEXT_PAD - BOX_GLYPH_H;
  const addIn = (set: Set<number>, v: number, lo: number, hi: number): void => { for (const d of [0, 1, -1]) { const c = v + d; if (c >= lo && c <= hi) set.add(c); } };
  const entries = new Set<number>([entryNatural]), rrs = new Set<number>([rrNatural]);
  for (const v of [eLo, eHi, entryNatural]) addIn(entries, Math.min(eHi, Math.max(eLo, v)), eLo, eHi);
  for (const v of [rLo, rHi, rrNatural]) addIn(rrs, Math.min(rHi, Math.max(rLo, v)), rLo, rHi);
  for (const l of others) {
    for (const v of [labelBottom(l) + BOX_TEXT_PAD + BOX_GLYPH_H, labelTop(l) + BOX_TEXT_PAD, l.y]) addIn(entries, v, eLo, eHi);
    for (const v of [labelBottom(l) - BOX_TEXT_PAD, labelTop(l) - BOX_TEXT_PAD - BOX_GLYPH_H, l.y]) addIn(rrs, v, rLo, rHi);
  }
  const entryList = withEntry ? [...entries] : [entryNatural];
  const tagHits = (y: number, dy: number): number => tagCentres.reduce((n, tc) => n + (Math.abs(y + dy - tc) < TAG_APART_PX ? 1 : 0), 0);
  let best = { entry: entryNatural, rr: rrNatural, score: Infinity };
  const consider = (e: number, r: number): void => {
    const score = (boxOrderWrong(e, r, others, withEntry) ? WRONG_ORDER_COST : 0) + OVERLAP_COST * boxOverlaps(e, r, others, withEntry)
      + TAG_COST * ((withEntry ? tagHits(e, -6) : 0) + tagHits(r, 6)) + (withEntry ? Math.abs(e - entryNatural) : 0) + Math.abs(r - rrNatural);
    if (score < best.score) best = { entry: e, rr: r, score };
  };
  for (const e of entryList) {
    for (const r of rrs) consider(e, r);
    if (withEntry) for (const r of [e - 8, e - 7]) if (r >= rLo && r <= rHi) consider(e, r);
  }
  return { entry: best.entry, rr: best.rr };
}
