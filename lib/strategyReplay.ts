/* WHICH CANDLES A STRATEGY FIRE-LOG PASS EVALUATES (hunt S2, PM pick 2026-12-10).
 *
 * app/api/strategies/track ran each detector once, over the newest closed candle only, every 15 minutes. A 5m strategy therefore saw one candle in three, and a late tick skipped a 15m candle, so a signal
 * that fired on a missed candle was never logged and the measured hit rate came from a sample. Now every closed candle inside a short look-back window is evaluated, oldest first, each by running the
 * detector over the candles up to it (the same replay the chart uses for its past arrows). Repeats are harmless: a signal is logged once, because a fire is dated at the close of the candle it was seen on and
 * the log refuses a second same-direction fire inside two candles of an earlier one.
 *
 * Stateless on purpose: the window is wide enough for a missed tick or two, and nothing has to be stored between runs. Pure, so it can be tested without the route. */

/** How far back a pass looks, in time. 45 minutes covers two missed ticks of the 15-minute schedule; for 1h and 4h that is the newest candle only, as before. */
export const REPLAY_WINDOW_MS = 45 * 60_000;

/** The indexes (oldest first) of the closed candles a pass evaluates: the last `ceil(window / tf)` of them, never fewer than the newest one, never before the detector's own minimum. */
export function replayIndexes(closedCount: number, tfMs: number, minCandles: number, windowMs: number = REPLAY_WINDOW_MS): number[] {
  if (closedCount <= 0 || !(tfMs > 0)) return [];
  const want = Math.max(1, Math.ceil(windowMs / tfMs));
  const first = Math.max(minCandles - 1, closedCount - want, 0);
  const out: number[] = [];
  for (let k = first; k < closedCount; k++) out.push(k);
  return out;
}

/** True when a fire of the same direction already stands within two candles (inclusive, like the log's own cut-off) before this one's time: the same two-candle merge the log applies, so a signal that stays current for a candle or two counts once. */
export function mergedWithEarlier(earlier: ReadonlyArray<{ dir: string; at: number }>, dir: string, at: number, tfMs: number): boolean {
  return earlier.some(e => e.dir === dir && at >= e.at && at - e.at <= 2 * tfMs);
}

/** Where the walk over the units starts this minute, so a run that is cut by its time budget does not always drop the same last units: it moves on by a fixed step every minute. */
export function rotationStart(nowMs: number, unitCount: number): number {
  if (unitCount <= 0) return 0;
  return (Math.floor(nowMs / 60_000) * 37) % unitCount;
}
