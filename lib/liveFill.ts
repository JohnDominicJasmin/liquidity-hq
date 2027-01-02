/* V13 follow-up (PM's review of #3595, R1-R3): when a calculator box takes the coin's live price.
 *
 * The app writes the live price into an entry box for a coin, and it keeps a record of WHAT it wrote ({ c: coin, v: value }) beside the box's
 * kept value. The box takes the live price again only when
 *   - it is empty,
 *   - it still holds exactly what the app wrote, for any coin (untouched, so it would otherwise go stale: R2, R4), or
 *   - the coin changed: by hand on this page, or (in the calculators that keep their text) while the calculator was closed (R4). The position sizer
 *     does not count the second: a typed or shared entry in its address wins on mount (R3).
 * A coin with no price yet is not marked as filled; the caller runs again when the first price arrives (R1). */
import { readKeptText, writeKept } from './useKeptChoice.ts';

/** The value to put in the box, or null to leave it. `current` is what the box holds now; `byHand` is true when the coin changed on this page. */
/** The box still holds exactly what the app filled for ANOTHER coin (code review, PM 2 Jan 2027): on a coin with no price yet it is emptied, so no result
 *  is worked out from the old coin's price. A typed value is not touched here (it follows liveFill once the price arrives). */
export function filledForAnotherCoin(key: string, coin: string, current: string): boolean {
  if (!coin || current === '') return false;
  let rec: { c?: unknown; v?: unknown } | null = null;
  try { const raw = readKeptText(key); rec = raw ? JSON.parse(raw) : null; } catch { rec = null; }
  return !!rec && rec.c !== coin && rec.v === current;
}

export function liveFill(key: string, coin: string, live: string | null, current: string, byHand: boolean, otherCoinIsChange = true): string | null {
  if (!coin || live == null || live === '') return null;
  let rec: { c?: unknown; v?: unknown } | null = null;
  try { const raw = readKeptText(key); rec = raw ? JSON.parse(raw) : null; } catch { rec = null; }
  /* R4 (PM's review of #3595): what the app filled itself is replaced whatever coin it was filled for, and in a calculator that keeps its text a record
     made for another coin means the coin changed while it was closed, so another coin's price never stays under this one. The position sizer passes
     otherCoinIsChange = false: an entry in its address wins on mount. */
  const untouched = !!rec && rec.v === current;
  const coinChanged = byHand || (otherCoinIsChange && !!rec && rec.c !== coin);
  if (current !== '' && !untouched && !coinChanged) return null;
  writeKept(key, JSON.stringify({ c: coin, v: live }));
  return live;
}
