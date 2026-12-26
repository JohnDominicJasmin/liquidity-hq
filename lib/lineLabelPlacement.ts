/**
 * WHERE A STRATEGY LINE'S LABEL IS DRAWN (PM, 2026-12-27, QA full run on qa 921132e5b: BTC 1d, Channel breakout, 1280 px: "Channel bottom" was pushed about 34 px
 * off its own line, through a pile of S/R tags, and still touched "S $66,382").
 *
 * One rule for every label of a strategy's lines (its polylines: channel rails, EMAs, swings; and its level lines: Entry, Stop, Range high, ...):
 *   1. The label stays next to its own line: at its natural place, or moved up or down by at most one label height.
 *   2. When the S/R tags (or another label of the strategy) leave no room there, it moves LEFT along its line, in small steps, until it is clear of
 *      them, and sits just above or just below the line at that place.
 *   3. It is never hidden, never on a tag and never on another label. Only when no place along the line is free (a pane packed with tags) does it
 *      take the nearest free height at its natural x, and only when the whole column is taken does it stay at its natural place.
 * The labels of one strategy are placed one after another, top of the screen first, so every overlay that runs this works out the same layout.
 *
 * Pure: no chart, no canvas. components/KLineProChart.tsx measures the boxes and hands them in.
 */

/** A box in pane pixels: left, top, width, height. */
export interface PaneBox { x: number; y: number; w: number; h: number }

export interface LineLabelIn {
  /** Stable id of the label within its strategy. */
  key: string;
  /** The label's drawn box size (text, padding and border). */
  w: number;
  h: number;
  /** The natural place: left edge and centre y. */
  x: number;
  cy: number;
  /** The line's y (px) at a pane x, or NaN where the line is not drawn. */
  lineY: (x: number) => number;
  /** The smallest left edge the label may take while it still stands beside its line. */
  minX: number;
}

export interface LineLabelOut { x: number; cy: number; moved: 'none' | 'vertical' | 'left' | 'column' | 'stuck' }

/** Free space kept between a label and a tag or another label. */
export const LINE_LABEL_GAP = 2;
/** Step of the walk to the left, px. */
export const LINE_LABEL_STEP_X = 4;

const hits = (a: PaneBox, b: PaneBox, gap: number) =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

/**
 * Places every label of one strategy. `obstacles`: the S/R tags (and anything else no label may cover). `paneW` / `paneH`: the price pane.
 * Returns each label's left edge and centre y.
 */
export function placeLineLabels(labels: LineLabelIn[], obstacles: PaneBox[], paneW: number, paneH: number): Map<string, LineLabelOut> {
  const out = new Map<string, LineLabelOut>();
  const taken: PaneBox[] = [...obstacles];
  const order = [...labels].sort((a, b) => a.cy - b.cy || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  for (const L of order) {
    const boxAt = (x: number, cy: number): PaneBox => ({ x, y: cy - L.h / 2, w: L.w, h: L.h });
    const inside = (b: PaneBox) => b.x >= 1 && b.x + b.w <= paneW - 1 && b.y >= 1 && b.y + b.h <= paneH - 1;
    const free = (x: number, cy: number) => { const b = boxAt(x, cy); return inside(b) && !taken.some(t => hits(b, t, LINE_LABEL_GAP)); };
    const take = (x: number, cy: number, moved: LineLabelOut['moved']) => { out.set(L.key, { x, cy, moved }); taken.push(boxAt(x, cy)); };
    const reach = L.h;   // one label height
    /** The gap between the line and the label's nearer edge, at the label's middle (beyond the line's end: the line's height at its end, the natural cy). */
    const gapToLine = (x: number, cy: number) => { const ly = L.lineY(x + L.w / 2); return Math.max(0, Math.abs(cy - (Number.isFinite(ly) ? ly : L.cy)) - L.h / 2); };
    let done = false;
    /* 1. Its own place, or up / down from it, nearest first (up before down at the same distance), never more than one label height from its line. */
    for (let d = 0; d <= reach && !done; d += 1) {
      for (const s of d === 0 ? [0] : [-1, 1]) {
        const cy = L.cy + s * d;
        if ((d === 0 || gapToLine(L.x, cy) <= reach) && free(L.x, cy)) { take(L.x, cy, d === 0 ? 'none' : 'vertical'); done = true; break; }
      }
    }
    /* 2. Left along its line, right beside it (just above the line, else just below), at the first place clear of the tags' width; only when the whole line has
          no such place does it try a little further out, never more than one label height between the line and the label's near edge. */
    const near = L.h / 2 + LINE_LABEL_GAP;
    for (let e = 0; e <= reach - LINE_LABEL_GAP && !done; e += 2) {
      for (let x = L.x - LINE_LABEL_STEP_X; x >= L.minX && !done; x -= LINE_LABEL_STEP_X) {
        const ly = L.lineY(x + L.w / 2);
        const base = Number.isFinite(ly) ? ly : L.cy;
        for (const s of [-1, 1]) {
          if (free(x, base + s * (near + e))) { take(x, base + s * (near + e), 'left'); done = true; break; }
        }
      }
    }
    /* 3. No room anywhere along the line: the nearest free height at its own x. */
    if (!done) {
      for (let d = reach + 1; d <= paneH && !done; d += 1) {
        for (const s of [-1, 1]) {
          if (free(L.x, L.cy + s * d)) { take(L.x, L.cy + s * d, 'column'); done = true; break; }
        }
      }
    }
    /* 4. The whole column is taken: it stays at its place, inside the pane. */
    if (!done) take(L.x, Math.min(paneH - L.h / 2 - 1, Math.max(L.h / 2 + 1, L.cy)), 'stuck');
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
