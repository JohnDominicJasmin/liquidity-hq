/**
 * THE TAG STEP FOR A STRATEGY'S LINE LABELS (PM, 2026-12-27, QA full run on qa 921132e5b: BTC 1d, Channel breakout, 1280 px: "Channel bottom" was walked about
 * 34 px off its line through a pile of S/R tags, one 14 px hop per tag, and the clamp to the pane's foot then put it back on "S $66,382").
 *
 * components/KLineProChart.tsx keeps its own steps for labels against labels exactly as they were (the order-keeping spread for the polylines, the
 * keep-apart pass for the levels) and the final clamp, and gives each label its place from those steps (`y`). This step replaces only what used to
 * follow for the S/R tags:
 *   - a label that no S/R tag reaches (`touched` false: the old step would not have moved it), whose drawn box is on no tag and that no moved label covers
 *     keeps its place exactly;
 *   - a label a tag reaches keeps its place if its drawn box is in fact clear; otherwise it moves up or down, with at most one label height between its place
 *     and its near edge (its centre moves up to 1.5 label heights: a tag centred on it needs 6.5 + 8 + 2 = 16.5 px to clear), clear of every
 *     tag and every other label;
 *   - if no such height is free, it goes LEFT along its own line, just above (else just below) it, clear of the tags' width and the other labels;
 *   - only when the whole line offers no free place does it take the nearest free height at its own x; a fully taken column leaves it where it was.
 *
 * Pure: no chart, no canvas.
 */

/** A box in pane pixels: left, top, width, height. */
export interface PaneBox { x: number; y: number; w: number; h: number }

export interface StackLabel {
  /** Left edge of the drawn box. */
  x: number;
  /** Centre y of the drawn box, at the place the label-against-label steps (and the final clamp) gave it. */
  cy: number;
  w: number;
  h: number;
  /** True when an S/R tag is within the old reach of the label (the old tag step would have moved it). */
  touched: boolean;
  /** The line's y at a pane x, or NaN where the line is not drawn. */
  lineY: (x: number) => number;
  /** The smallest left edge the label may take along its line. */
  minX: number;
}

export type TagMove = 'kept' | 'vertical' | 'left' | 'column' | 'stuck';
export interface StackLabelOut { x: number; cy: number; moved: TagMove }

/** Free space kept between a label and a tag or another label. */
export const TAG_STEP_GAP = 2;
/** Step of the walk to the left, px. */
export const TAG_STEP_X = 4;

const hits = (a: PaneBox, b: PaneBox, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * `labels` in the order of the stack (top first). `tags`: the drawn S/R tag boxes. `paneH`: the price pane's height.
 * Returns each label's final left edge and centre y, in the same order.
 */
export function stepClearOfTags(labels: StackLabel[], tags: PaneBox[], paneH: number): StackLabelOut[] {
  const boxAt = (L: StackLabel, x: number, cy: number): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
  const out: StackLabelOut[] = [];
  const finalBoxes: PaneBox[] = [];
  for (let i = 0; i < labels.length; i++) {
    const L = labels[i];
    const own = boxAt(L, L.x, L.cy);
    /* The others: the labels already placed where they ended, the ones after this at their own places. */
    const others = [...finalBoxes, ...labels.slice(i + 1).map(o => boxAt(o, o.x, o.cy))];
    const coveredByMoved = out.some((p, k) => p.moved !== 'kept' && hits(own, finalBoxes[k], 0));
    const onTag = tags.some(t => hits(own, t, 0));   // drawn on a tag at its place, whatever the old reach said
    if (!L.touched && !onTag && !coveredByMoved) { out.push({ x: L.x, cy: L.cy, moved: 'kept' }); finalBoxes.push(own); continue; }
    const free = (x: number, cy: number) => {
      const b = boxAt(L, x, cy);
      return b.y >= 1 && b.y + b.h <= paneH - 1 && b.x >= 1 && !tags.some(t => hits(b, t, TAG_STEP_GAP)) && !others.some(o => hits(b, o, TAG_STEP_GAP));
    };
    let placed: StackLabelOut | null = null;
    /* 1. Its place, or up / down, nearest first (up before down): at most one label height between its place and its near edge (PM 2026-12-27), so the centre moves up to 1.5 heights. */
    const reachV = 1.5 * L.h;
    for (let d = 0; d <= reachV && !placed; d += 1) {
      for (const s of d === 0 ? [0] : [-1, 1]) if (free(L.x, L.cy + s * d)) { placed = { x: L.x, cy: L.cy + s * d, moved: d === 0 ? 'kept' : 'vertical' }; break; }
    }
    /* 2. Left along its line, right beside it (just above, else just below), at the first place clear of the tags and the other labels; only if the whole line has none, a little further out, never more than one label height between the line and the label's near edge. */
    const near = L.h / 2 + TAG_STEP_GAP;
    for (let e = 0; e <= L.h - TAG_STEP_GAP && !placed; e += 2) {
      for (let x = L.x - TAG_STEP_X; x >= L.minX && !placed; x -= TAG_STEP_X) {
        const ly = L.lineY(x + L.w / 2);
        const base = Number.isFinite(ly) ? ly : L.cy;
        for (const s of [-1, 1]) if (free(x, base + s * (near + e))) { placed = { x, cy: base + s * (near + e), moved: 'left' }; break; }
      }
    }
    /* 3. No room along the line: the nearest free height at its own x. 4. None at all: it stays at its place. */
    for (let d = Math.floor(reachV) + 1; d <= paneH && !placed; d += 1) {
      for (const s of [-1, 1]) if (free(L.x, L.cy + s * d)) { placed = { x: L.x, cy: L.cy + s * d, moved: 'column' }; break; }
    }
    if (!placed) placed = { x: L.x, cy: L.cy, moved: 'stuck' };
    out.push(placed);
    finalBoxes.push(boxAt(L, placed.x, placed.cy));
  }
  return out;
}

/** The y of a polyline at pane x, from its points in pane pixels (sorted by x); NaN outside the drawn span. */
export function polylineYAt(pts: Array<{ x: number; y: number }>, x: number): number {
  if (!pts.length) return NaN;
  if (x < pts[0].x || x > pts[pts.length - 1].x) return NaN;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (x <= b.x) return b.x === a.x ? b.y : a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x);
  }
  return pts[pts.length - 1].y;
}

/** A label that must keep clear of the chart's FIXED places (CC fault 1, PM 31 Dec): the strategy's live mark and the trade box's words, which never
 *  move. `x` is the label's left edge, `cy` its centre; `lineY(x)` the y of its own line at x (left out for a label with no line to walk along).
 *  Order: its place; up or down, nearest first, at most one label height between its place and its near edge; left along its line (or at its height),
 *  just above or just below; no free place: null, and the caller draws the line without its label. `others` are boxes it must not land on either
 *  (labels already placed); it is never moved onto a fixed place to clear them. */
export function stepClearOfFixed(
  L: { x: number; cy: number; w: number; h: number; lineY?: (x: number) => number; minX?: number },
  fixed: PaneBox[], others: PaneBox[], paneW: number, paneH: number,
): { x: number; cy: number } | null {
  const boxAt = (x: number, cy: number): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
  const onFixed = (b: PaneBox, gap: number) => fixed.some(f => hits(b, f, gap));
  if (!onFixed(boxAt(L.x, L.cy), 0)) return { x: L.x, cy: L.cy };
  const free = (x: number, cy: number) => {
    const b = boxAt(x, cy);
    return b.y >= 1 && b.y + b.h <= paneH - 1 && b.x >= 1 && b.x + b.w <= paneW - 1 && !onFixed(b, TAG_STEP_GAP) && !others.some(o => hits(b, o, TAG_STEP_GAP));
  };
  const reachV = 1.5 * L.h;
  for (let d = 1; d <= reachV; d += 1) for (const s of [-1, 1]) if (free(L.x, L.cy + s * d)) return { x: L.x, cy: L.cy + s * d };
  const near = L.h / 2 + TAG_STEP_GAP;
  const minX = Math.max(1, L.minX ?? 1);
  for (let x = L.x - TAG_STEP_X; x >= minX; x -= TAG_STEP_X) {
    const ly = L.lineY ? L.lineY(x + L.w / 2) : NaN;
    if (Number.isFinite(ly)) { for (const s of [-1, 1]) if (free(x, ly + s * near)) return { x, cy: ly + s * near }; }
    else if (free(x, L.cy)) return { x, cy: L.cy };
  }
  return null;
}

/** ROW 353 (PM, 1 Jan, live BTC 15m at 1500 px, Support / resistance flip: the "Sell" word of a past mark stood on "S/R level $48,264"): a level label
 *  keeps off the strategy's drawn marks that are not the live one (past and forming), word or arrow. The marks never move, and unlike the fixed places
 *  a mark never takes a label away. `marks`: those marks' boxes; `fixed`: the fixed places, never landed on; `others`: labels and tags, never landed on.
 *  Order: its place, when no mark is on it; up or down, nearest first, at most one label height between its place and its near edge; along its own
 *  line, nearest first to the left or the right (the level's line runs on to the pane's right edge), just above or just below the line; no free
 *  place: null, and the caller keeps the label where it was. `minX`: where its line starts. */
export function stepClearOfMarks(
  L: { x: number; cy: number; w: number; h: number; lineY: (x: number) => number; minX?: number },
  marks: PaneBox[], fixed: PaneBox[], others: PaneBox[], paneW: number, paneH: number,
): { x: number; cy: number } | null {
  const boxAt = (x: number, cy: number): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
  if (!marks.some(m => hits(boxAt(L.x, L.cy), m, 0))) return { x: L.x, cy: L.cy };
  const free = (x: number, cy: number) => {
    const b = boxAt(x, cy);
    return b.y >= 1 && b.y + b.h <= paneH - 1 && b.x >= 1 && b.x + b.w <= paneW - 1
      && !marks.some(m => hits(b, m, TAG_STEP_GAP)) && !fixed.some(f => hits(b, f, TAG_STEP_GAP)) && !others.some(o => hits(b, o, TAG_STEP_GAP));
  };
  /* up or down never across its own line: a label stepped down sits under its line, not on it */
  const offOwnLine = (cy: number) => { const ly = L.lineY(L.x + L.w / 2), b = boxAt(L.x, cy); return !Number.isFinite(ly) || !(b.y < ly && b.y + b.h > ly); };
  const reachV = 1.5 * L.h;
  for (let d = 1; d <= reachV; d += 1) for (const s of [-1, 1]) if (offOwnLine(L.cy + s * d) && free(L.x, L.cy + s * d)) return { x: L.x, cy: L.cy + s * d };
  const near = L.h / 2 + TAG_STEP_GAP;
  const minX = Math.max(1, L.minX ?? 1), maxX = paneW - 1 - L.w;
  for (let d = TAG_STEP_X; L.x - d >= minX || L.x + d <= maxX; d += TAG_STEP_X) {
    for (const x of [L.x - d, L.x + d]) {
      if (x < minX || x > maxX) continue;
      const ly = L.lineY(x + L.w / 2);
      if (!Number.isFinite(ly)) continue;
      for (const s of [-1, 1]) if (free(x, ly + s * near)) return { x, cy: ly + s * near };
    }
  }
  return null;
}

/** ROW 358 (PM, 1 Jan, QA picture 353-head at 1860 px: "S/R level $48,264", stepped under its line by stepClearOfMarks, covered half of the chart's
 *  lowest-price number, which then read "48,1"). A label that STEPPED and now lies on one of the chart's two extreme-price numbers slides to the
 *  right at the same height until it starts SLIDE_PAST_NUMBER_PX after that number's end. Only where that place is inside the pane and meets no
 *  mark, fixed place or other label (`blockers`); else null, and the caller keeps the stepped place. A label that did not step is never moved. */
export const SLIDE_PAST_NUMBER_PX = 4;
export function slidePastNumber(box: PaneBox, numbers: PaneBox[], blockers: PaneBox[], paneW: number): { x: number } | null {
  const on = numbers.filter(n => hits(box, n, 0));
  if (on.length === 0) return null;
  const x = Math.max(...on.map(n => n.x + n.w)) + SLIDE_PAST_NUMBER_PX;
  const b: PaneBox = { ...box, x };
  if (b.x + b.w > paneW - 1) return null;
  if (numbers.some(n => hits(b, n, 0)) || blockers.some(o => hits(b, o, TAG_STEP_GAP))) return null;
  return { x };
}
