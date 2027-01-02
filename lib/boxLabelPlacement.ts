/* WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, relative to its Stop and Target labels (QA run 51364719510, channel-box CB3 at 1280).
 *
 * components/KLineProChart.tsx first puts each of the four texts next to its line, then clearOfSrTags walks it to the nearest spot clear of the S/R tags in 2 px steps. Stop and Target are held to their side of
 * the entry afterwards (keepSide); Entry and R:R were not. A gap between two tag groups that is ONE pixel wide is missed by the 2 px steps, so the Entry text went 24 px the other way, above the Stop text, and
 * a 1 px change of the price scale (a live tick, a 7 px resize) flipped it back: right price, wrong place, wrong order.
 *
 * THE TEXT BOXES (PM 2026-12-24): every box text is drawn on an OPAQUE background in the chart's own ground colour (radius 0, no border, vertical padding BOX_TEXT_PAD set by us, 3 px horizontal), replacing klinecharts'
 * default blue chip with its 4 px padding (the default 18 px chips covered each other's text, #598's bug again). The drawn box is therefore exactly BOX_TEXT_H = size + 2 * padding high (getTextRect: height = paddingTop + size +
 * paddingBottom; baseline 'top': box top = y; baseline 'bottom': box top = y - height). Everything below is judged on these boxes and on their centres.
 *
 * THE RULE (PM 2026-12-24): where the natural places keep the order AND no two of the box's own texts overlap, nothing changes. Otherwise Entry and R:R move to the cheapest place: order first (never traded
 * for anything), then fewer overlapping texts, then fewer S/R tags within 14 px (a small cost), then the shortest move. The natural places are among the candidates, so the overlap count can never get worse.
 * When the strategy labels the entry itself the box prints NO Entry text (`withEntry` false): then only R:R is judged and moved. Pure, so it can be pinned across heights and for both box kinds. */

/** The glyph height of every box text: the `size: 10` of the box texts in components/KLineProChart.tsx (positionBox overlay). */
export const BOX_GLYPH_H = 10;
/** The vertical padding WE set on every box text (paddingTop = paddingBottom), instead of klinecharts' default 4 (node_modules/klinecharts/dist/index.esm.js, getDefaultOverlayStyle text.paddingTop/paddingBottom 4).
 *  0 = the box is exactly the 10 px glyph box: neighbours touch but cover nothing. Raise to 1 if the text looks glued (then BOX_TEXT_H is 12 and the distance 18). */
export const BOX_TEXT_PAD = 0;
/** The drawn height of a box text (getTextRect: paddingTop + size + paddingBottom). */
export const BOX_TEXT_H = BOX_GLYPH_H + 2 * BOX_TEXT_PAD;
/** Kept for the pins written against the first head (10 px boxes); same value as BOX_GLYPH_H. */
export const BOX_LABEL_H = BOX_GLYPH_H;
/** HOW FAR FROM THE ENTRY LINE a Target or Stop text must stay so that the Entry text always has its place between them: a hanging text (box y .. y+H) ends at the entry line less half an Entry box when y = entry - 1.5 H, a
 *  bottom text (box y-H .. y) starts half an Entry box under the line when y = entry + 1.5 H. The three boxes then stack exactly: e-1.5H..e-0.5H, e-0.5H..e+0.5H, e+0.5H..e+1.5H. = 15 with padding 0, 18 with padding 1. */
export const BOX_LABEL_APART_PX = 1.5 * BOX_TEXT_H;
/** The horizontal padding of every box text. */
export const BOX_TEXT_PAD_X = 3;

/** The same clearance clearOfSrTags keeps from an S/R tag centre. */
const TAG_APART_PX = 14;

/** A Stop or Target label: `y` is its attrs.y, `hang` true when the text hangs below y (baseline top), `above` true when its LEVEL is above the entry line. */
export interface BoxLabel { y: number; hang: boolean; above: boolean }

/** Where the DRAWN BOX of a text starts (klinecharts getTextRect): `y` is attrs.y, `hang` true for baseline 'top' (box y .. y+H), false for baseline 'bottom' (box y-H .. y). */
export const boxTextTop = (y: number, hang: boolean): number => (hang ? y : y - BOX_TEXT_H);
/** Where the GLYPHS start (what the canvas's fillText receives as y): the box top plus the padding. */
export const boxGlyphTop = (y: number, hang: boolean): number => boxTextTop(y, hang) + BOX_TEXT_PAD;
const gTop = boxTextTop;
const labelTop = (l: BoxLabel): number => gTop(l.y, l.hang);
const labelBottom = (l: BoxLabel): number => labelTop(l) + BOX_TEXT_H;
const labelCentre = (l: BoxLabel): number => labelTop(l) + BOX_TEXT_H / 2;
const entryCentre = (y: number): number => gTop(y, false) + BOX_TEXT_H / 2;
const rrCentre = (y: number): number => gTop(y, true) + BOX_TEXT_H / 2;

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
  const boxes: Array<[number, number]> = [...(withEntry ? [[gTop(entryY, false), gTop(entryY, false) + BOX_TEXT_H] as [number, number]] : []), [gTop(rrY, true), gTop(rrY, true) + BOX_TEXT_H], ...others.map((l): [number, number] => [labelTop(l), labelBottom(l)])];
  let n = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) n++;
  return n;
}

const WRONG_ORDER_COST = 1e6, OVERLAP_COST = 1e3, TAG_COST = 5;

/** `entryNatural` / `rrNatural`: the attrs.y each text has after clearOfSrTags. `H`: the pane height. `tagCentres`: the S/R tag centres clearOfSrTags used (a small cost only). Returns the attrs.y of the Entry and R:R texts.
 *  A small search: candidate places are the pane edges, the natural places and the exact touching places around every Stop/Target box (Entry: just under or just above it; R:R: likewise; and +-1),
 *  with R:R also right under the Entry candidate; every pair is scored (wrong order 1,000,000, each overlapping pair 1,000, each S/R tag within 14 px 5, one pixel moved 1) and the cheapest wins. */
/** The farthest an Entry or R:R text may sit from its entry line (glyph centre to line), when the line's y is given (PM 2026-12-28). */
export const ENTRY_RR_MAX_FROM_LINE = 30;
/** Leaving a text out costs less than an overlap and more than any move within ENTRY_RR_MAX_FROM_LINE. */
const DROP_COST = 500;

/* NEVER FAR FROM ITS LINE (PM 2026-12-28, QA's cross cell at 1280: "Entry $9986.72" printed at y 1 with its line at about y 232): the pane edges were
   always candidates and an overlap cost more than any distance, so with no room near the line the top of the chart won. With `lineY` given, Entry
   and R:R stay within ENTRY_RR_MAX_FROM_LINE px of it; a text with no free, in-order place there is left out (null) - the card beside the chart names
   the entry anyway, and a missing label says nothing wrong where a far one does. A case that is fine at its natural place is returned unchanged. */
export function placeEntryAndRr(entryNatural: number, rrNatural: number, others: BoxLabel[], H: number, withEntry = true, tagCentres: number[] = [], lineY?: number): { entry: number | null; rr: number | null } {
  /* ROW 345 (PM 31 Dec, QA label-gap 2-stop-oldest: "Entry" 34 px from its line at 1280, 32 px at 390): the natural place is kept as it is only when it is
     also within ENTRY_RR_MAX_FROM_LINE of the line. The S/R tag walk that gives the natural place can push it further, and the early return kept that. */
  const naturalNear = lineY === undefined
    || ((!withEntry || Math.abs(entryCentre(entryNatural) - lineY) <= ENTRY_RR_MAX_FROM_LINE) && Math.abs(rrCentre(rrNatural) - lineY) <= ENTRY_RR_MAX_FROM_LINE);
  if (naturalNear && (!others.length || (!boxOrderWrong(entryNatural, rrNatural, others, withEntry) && boxOverlaps(entryNatural, rrNatural, others, withEntry) === 0))) return { entry: entryNatural, rr: rrNatural };
  /* Both texts stay inside the pane as BOXES: Entry box y-H .. y within 0..pane, R:R box y .. y+H within 0..pane. A natural place outside that (the tag walk keeps labels in 10 .. pane-4) is a candidate as it is. */
  const eLo = BOX_TEXT_H, eHi = H, rLo = 0, rHi = H - BOX_TEXT_H;
  const addIn = (set: Set<number>, v: number, lo: number, hi: number): void => { for (const d of [0, 1, -1]) { const c = v + d; if (c >= lo && c <= hi) set.add(c); } };
  const entries = new Set<number>([entryNatural]), rrs = new Set<number>([rrNatural]);
  for (const v of [eLo, eHi, entryNatural]) addIn(entries, Math.min(eHi, Math.max(eLo, v)), eLo, eHi);
  for (const v of [rLo, rHi, rrNatural]) addIn(rrs, Math.min(rHi, Math.max(rLo, v)), rLo, rHi);
  for (const l of others) {
    for (const v of [labelBottom(l) + BOX_TEXT_H, labelTop(l), l.y]) addIn(entries, v, eLo, eHi);   // Entry box just under / just above the label's box
    for (const v of [labelBottom(l), labelTop(l) - BOX_TEXT_H, l.y]) addIn(rrs, v, rLo, rHi);   // R:R box just under / just above it
  }
  const nearE = (e: number) => lineY === undefined || Math.abs(entryCentre(e) - lineY) <= ENTRY_RR_MAX_FROM_LINE;
  const nearR = (r: number) => lineY === undefined || Math.abs(rrCentre(r) - lineY) <= ENTRY_RR_MAX_FROM_LINE;
  const entryList: Array<number | null> = withEntry ? [...entries].filter(nearE) : [entryNatural];
  const rrList: Array<number | null> = [...rrs].filter(nearR);
  if (lineY !== undefined) { if (withEntry) entryList.push(null); rrList.push(null); }   // leaving a text out is a choice only with the limit
  const tagHits = (y: number, dy: number): number => tagCentres.reduce((n, tc) => n + (Math.abs(y + dy - tc) < TAG_APART_PX ? 1 : 0), 0);
  /* the boxes and the order, for any of the two texts present or left out */
  const glyph = (top: number): [number, number] => [top, top + BOX_TEXT_H];
  const scoreOf = (e: number | null, r: number | null): number => {
    const showE = withEntry && e !== null;
    const boxes: Array<[number, number]> = [...(showE ? [glyph(gTop(e as number, false))] : []), ...(r !== null ? [glyph(gTop(r, true))] : []), ...others.map(l => glyph(labelTop(l)))];
    let overlaps = 0;
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) overlaps++;
    let wrong = false;
    if (showE) for (const l of others) { const c = labelCentre(l), ec = entryCentre(e as number); if (l.above ? ec <= c : ec >= c) wrong = true; }
    if (showE && r !== null && rrCentre(r) < entryCentre(e as number)) wrong = true;
    return (wrong ? WRONG_ORDER_COST : 0) + OVERLAP_COST * overlaps
      + TAG_COST * ((showE ? tagHits(e as number, -6) : 0) + (r !== null ? tagHits(r, 6) : 0))
      + (withEntry ? (e === null ? DROP_COST : Math.abs(e - entryNatural)) : 0) + (r === null ? DROP_COST : Math.abs(r - rrNatural));
  };
  let best: { entry: number | null; rr: number | null; score: number } = { entry: entryNatural, rr: rrNatural, score: lineY === undefined ? Infinity : (nearE(entryNatural) && nearR(rrNatural) ? scoreOf(entryNatural, rrNatural) : Infinity) };
  const consider = (e: number | null, r: number | null): void => { const score = scoreOf(e, r); if (score < best.score) best = { entry: e, rr: r, score }; };
  for (const e of entryList) {
    for (const r of rrList) consider(e, r);
    if (withEntry && e !== null) for (const r of [e, e + 1]) if (r >= rLo && r <= rHi && nearR(r)) consider(e, r);   // R:R box right under the Entry box
  }
  return { entry: best.entry, rr: best.rr };
}
