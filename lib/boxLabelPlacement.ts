/* WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, relative to its Stop and Target labels (QA run 51364719510, channel-box CB3 at 1280).
 *
 * components/KLineProChart.tsx first puts each of the four texts next to its line, then clearOfSrTags walks it to the nearest spot clear of the S/R tags in 2 px steps. Stop and Target are held to their side of
 * the entry afterwards (keepSide); Entry and R:R were not. A gap between two tag groups that is ONE pixel wide is missed by the 2 px steps, so the Entry text went 24 px the other way, above the Stop text, and
 * a 1 px change of the price scale (a live tick, a 7 px resize) flipped it back: right price, wrong place, wrong order.
 *
 * THE RULE (PM 2026-12-24): where the natural place keeps the order, nothing changes. Only when it does not, Entry and R:R are moved to the nearest place that keeps it:
 *   - first inside the free corridor between the labels above and below, with no overlap of text boxes (10 px high), when there is room;
 *   - otherwise held to the order alone (Entry under the label of every level above the entry line, above every one below it; R:R at most 7 px below the label of the level below) and the overlap that is there today is accepted;
 * and of the two the one that overlaps fewer of the box's own labels wins. When the strategy labels the entry itself the box prints NO Entry text (`withEntry` false): then only R:R is judged and moved. Pure, so it can be pinned across heights and for both box kinds (the strategy's own box prints everything in one column, the Draw Structure box right-aligns Stop and Target). */

export const BOX_LABEL_H = 10;

/** A Stop or Target label: `y` is its baseline y, `hang` true when the text hangs below y (baseline top), `above` true when its LEVEL is above the entry line. */
export interface BoxLabel { y: number; hang: boolean; above: boolean }

const top = (l: BoxLabel): number => (l.hang ? l.y : l.y - BOX_LABEL_H);
const bottom = (l: BoxLabel): number => top(l) + BOX_LABEL_H;
const clamp = (y: number, lo: number, hi: number): number => (lo <= hi ? Math.min(hi, Math.max(lo, y)) : y);

/** True when the Entry text (stands above its line: [y-10, y]) or R:R text (hangs below: [y, y+10]) is on the wrong side of a Stop/Target label. */
export function boxOrderWrong(entryY: number, rrY: number, others: BoxLabel[], withEntry = true): boolean {
  for (const l of others) {
    if (l.above ? ((withEntry && entryY <= l.y) || rrY < l.y) : ((withEntry && entryY > l.y) || rrY > l.y + 7)) return true;
  }
  return false;
}

function overlaps(entryY: number, rrY: number, others: BoxLabel[], withEntry: boolean): number {
  const boxes: Array<[number, number]> = [...(withEntry ? [[entryY - BOX_LABEL_H, entryY] as [number, number]] : []), [rrY, rrY + BOX_LABEL_H], ...others.map((l): [number, number] => [top(l), bottom(l)])];
  let n = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) n++;
  return n;
}

/** `entryNatural` / `rrNatural`: the y each text has after clearOfSrTags. `H`: the pane height. Returns the baseline y of the Entry text and of the R:R text. */
export function placeEntryAndRr(entryNatural: number, rrNatural: number, others: BoxLabel[], H: number, withEntry = true): { entry: number; rr: number } {
  if (!others.length || !boxOrderWrong(entryNatural, rrNatural, others, withEntry)) return { entry: entryNatural, rr: rrNatural };
  const above = others.filter((l) => l.above), below = others.filter((l) => !l.above);
  const aboveMaxY = above.length ? Math.max(...above.map((l) => l.y)) : 10;
  const belowMinY = below.length ? Math.min(...below.map((l) => l.y)) : H - 4;
  // (a) order only
  const orderOnly = {
    entry: clamp(entryNatural, above.length ? aboveMaxY + 7 : 10, below.length ? belowMinY - 1 : H - 4),
    rr: clamp(rrNatural, above.length ? aboveMaxY + 7 : 10, below.length ? belowMinY + 7 : H - 4),
  };
  // (b) the free corridor between the labels above and below, no overlap, where there is room; else the order alone
  const aB = above.length ? Math.max(...above.map(bottom)) : 0, bT = below.length ? Math.min(...below.map(top)) : H;
  const orderLo = above.length ? aboveMaxY + 1 : 10, orderHi = below.length ? belowMinY + 7 : H - 4;
  const corridor = {
    entry: aB + BOX_LABEL_H <= bT ? clamp(entryNatural, aB + BOX_LABEL_H, bT) : clamp(entryNatural, orderLo, orderHi),
    rr: aB <= bT - BOX_LABEL_H ? clamp(rrNatural, aB, bT - BOX_LABEL_H) : clamp(rrNatural, orderLo, orderHi),
  };
  const best = overlaps(corridor.entry, corridor.rr, others, withEntry) <= overlaps(orderOnly.entry, orderOnly.rr, others, withEntry) ? corridor : orderOnly;
  return withEntry ? best : { entry: entryNatural, rr: best.rr };
}
