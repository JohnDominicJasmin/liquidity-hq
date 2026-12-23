/* WHERE THE CHANNEL BOX'S ENTRY AND R:R TEXT GO, relative to its Stop and Target labels (QA run 51364719510, channel-box CB3 at 1280).
 *
 * components/KLineProChart.tsx first puts each of the four texts next to its line, then clearOfSrTags walks it to the nearest spot clear of the S/R tags in 2 px steps. Stop and Target are held to their side of
 * the entry afterwards (keepSide); Entry and R:R were not. A gap between two tag groups that is ONE pixel wide is missed by the 2 px steps, so the Entry text went 24 px the other way, above the Stop text, and
 * a 1 px change of the price scale (a live tick, a 7 px resize) flipped it back: right price, wrong place, wrong order.
 *
 * THE RULE (PM 2026-12-24): where the natural place keeps the order, nothing changes. Only when it does not, Entry and R:R move to the cheapest place that keeps it: order first (never traded for fewer overlaps),
 * then fewer overlapping texts (10 px boxes), then the shortest move. When the strategy labels the entry itself the box prints NO Entry text (`withEntry` false): then only R:R is judged and moved. Pure, so it can be pinned across heights and for both box kinds (the strategy's own box prints everything in one column, the Draw Structure box right-aligns Stop and Target). */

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

/** How many pairs of the box's texts (Entry, R:R, and the Stop/Target labels) intersect; Entry is left out when it is not printed. */
function overlaps(entryY: number, rrY: number, others: BoxLabel[], withEntry: boolean): number {
  const boxes: Array<[number, number]> = [...(withEntry ? [[entryY - BOX_LABEL_H, entryY] as [number, number]] : []), [rrY, rrY + BOX_LABEL_H], ...others.map((l): [number, number] => [top(l), bottom(l)])];
  let n = 0;
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i][0] < boxes[j][1] && boxes[j][0] < boxes[i][1]) n++;
  return n;
}

const WRONG_ORDER_COST = 1e6, OVERLAP_COST = 1e3;

/** `entryNatural` / `rrNatural`: the y each text has after clearOfSrTags. `H`: the pane height. Returns the baseline y of the Entry text and of the R:R text.
 *  Unchanged when the natural places keep the order. Otherwise a SMALL SEARCH: candidate places are the pane edges, the natural places and, around every Stop/Target label, its baseline and edges +- 0, 1, 7, 10 and 11 px;
 *  every (Entry, R:R) pair is scored (wrong order 1,000,000, each overlapping pair 1,000, one point per pixel moved) and the cheapest wins, so a pair that keeps the order always beats one that does not, and among those the one
 *  with fewer overlaps, and then the nearer one. Added after QA's 118,000-case pins (#3539): two separate clamps left the Entry text on the wrong side of a label or on top of R:R. */
export function placeEntryAndRr(entryNatural: number, rrNatural: number, others: BoxLabel[], H: number, withEntry = true): { entry: number; rr: number } {
  if (!others.length || !boxOrderWrong(entryNatural, rrNatural, others, withEntry)) return { entry: entryNatural, rr: rrNatural };
  const lo = 10, hi = H - 4;
  const around = (v: number): number[] => [0, 1, -1, 7, -7, 10, -10, 11, -11].map((d) => v + d);
  const seeds = [lo, hi, ...others.flatMap((l) => [l.y, top(l), bottom(l)])];
  const base = new Set<number>();
  for (const v of seeds) for (const c of around(v)) if (c >= lo && c <= hi) base.add(Math.round(c * 2) / 2);
  const entries = withEntry ? new Set([...base, Math.min(hi, Math.max(lo, entryNatural))]) : new Set([entryNatural]);
  const rrs = new Set([...base, Math.min(hi, Math.max(lo, rrNatural))]);
  let best = { entry: entryNatural, rr: rrNatural, score: Infinity };
  for (const e of entries) for (const r of rrs) {
    const score = (boxOrderWrong(e, r, others, withEntry) ? WRONG_ORDER_COST : 0) + OVERLAP_COST * overlaps(e, r, others, withEntry) + (withEntry ? Math.abs(e - entryNatural) : 0) + Math.abs(r - rrNatural);
    if (score < best.score) best = { entry: e, rr: r, score };
  }
  return { entry: best.entry, rr: best.rr };
}
