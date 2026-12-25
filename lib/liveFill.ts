/* V13 follow-up (PM's review of #3595, R1-R3): when a calculator box takes the coin's live price.
 *
 * The app writes the live price into an entry box for a coin, and it keeps a record of WHAT it wrote ({ c: coin, v: value }) beside the box's
 * kept value. The box takes the live price again only when
 *   - it is empty,
 *   - it still holds exactly what the app wrote for this coin (untouched, so it would otherwise go stale: R2), or
 *   - the coin was changed by hand on this page (not on mount, so a typed or shared entry in the address wins: R3).
 * A coin with no price yet is not marked as filled; the caller runs again when the first price arrives (R1). */
import { readKeptText, writeKept } from './useKeptChoice';

/** The value to put in the box, or null to leave it. `current` is what the box holds now; `byHand` is true when the coin changed on this page. */
export function liveFill(key: string, coin: string, live: string | null, current: string, byHand: boolean): string | null {
  if (!coin || live == null || live === '') return null;
  let rec: { c?: unknown; v?: unknown } | null = null;
  try { const raw = readKeptText(key); rec = raw ? JSON.parse(raw) : null; } catch { rec = null; }
  const untouched = !!rec && rec.c === coin && rec.v === current;
  if (current !== '' && !untouched && !byHand) return null;
  writeKept(key, JSON.stringify({ c: coin, v: live }));
  return live;
}
