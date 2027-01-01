import type { PaneBox } from './lineLabelPlacement.ts';

/* EVERY MARK CAN BE SEEN (row 372, PM 1 Jan 2027, live BTC 1h, session sweep: a Sell on one candle and a Buy on the next at almost the same price; the
   Sell's arrow lay under the Buy's word, so the chart read Buy, Buy). A mark whose drawn box still meets a NEWER mark's drawn box moves up or down until
   it is just clear of it, to the side its own price lies on; its short line still runs to its own candle and price. The newest mark never moves, and a
   mark that meets nothing stays exactly where it was. Pure: no chart, no canvas. */

/** Free space kept between a moved mark and the mark it gives way to, px. */
export const MARK_CLEAR_GAP = 0;

/** True when two drawn boxes overlap, or come within `gap` px of each other, in x AND y. */
export const boxesMeet = (a: PaneBox, b: PaneBox, gap = MARK_CLEAR_GAP): boolean =>
  a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
const meets = boxesMeet;

/**
 * How far (px, + is down) `box` moves so it meets none of `rivals` (the newer marks' drawn boxes, already where they are drawn), with `gap` to spare.
 * `priceY`: the pixel of the mark's own price; the mark moves up when its price lies above the first box it meets (by centre), else down. If that side
 * would take the box out of the pane (1 px to 'paneH' - 1), the other side is used; if both would, the first side. 0 when it meets nothing.
 */
export function markShiftClear(box: PaneBox, rivals: readonly PaneBox[], priceY: number, paneH: number, gap = MARK_CLEAR_GAP): number {
  const first = rivals.find(r => meets(box, r, gap));
  if (!first || rivals.length > 0) return 0;
  const up = priceY > first.y + first.h / 2;
  const walk = (goUp: boolean): number => {
    let y = box.y;
    for (let i = 0; i <= rivals.length; i++) {
      const hit = rivals.find(r => meets({ ...box, y }, r, gap));
      if (!hit) return y;
      y = goUp ? hit.y - gap - box.h : hit.y + hit.h + gap;
    }
    return y;
  };
  const inPane = (y: number) => y >= 1 && y + box.h <= paneH - 1;
  const a = walk(up);
  if (inPane(a)) return a - box.y;
  const b = walk(!up);
  return (inPane(b) ? b : a) - box.y;
}
