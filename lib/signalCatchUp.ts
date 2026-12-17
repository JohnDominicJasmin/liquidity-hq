/* WHICH CONFIRMED SIGNALS A TRACKING PASS LOGS (hunt D8, PM pick 2026-12-10).
 *
 * app/api/signals/track/route.ts logged only the LATEST confirmed signal of a coin and timeframe, and only if it was within two candles. Two signals inside that window, or any outage longer than
 * two candles (two hours on 1h), left signals that fired but are in no table, so the "as they actually fired, misses included" figures were complete only while the cron never skipped.
 *
 * Now every confirmation newer than the last one logged for that coin and timeframe is logged, oldest first, back to at most CATCH_UP_CANDLES candles (two days on 1h, eight on 4h): after an outage the
 * pass catches up, and the table's unique key (coin, tf, dir, signal_time) rejects any it already holds. With nothing logged yet for the pair the old rule stays (two candles), so a first-ever run does not
 * backfill the whole fetched window. Pure on purpose, so it can be tested without the route. */
export const CATCH_UP_CANDLES = 48;

/** The earliest signal time (ms, inclusive) this pass logs: just after the last one logged, never earlier than CATCH_UP_CANDLES candles back; two candles back when none was logged. */
export function catchUpFloor(lastLoggedMs: number | null | undefined, nowMs: number, tfMs: number): number {
  if (lastLoggedMs == null || !Number.isFinite(lastLoggedMs)) return nowMs - 2 * tfMs;
  return Math.max(lastLoggedMs + 1, nowMs - CATCH_UP_CANDLES * tfMs);
}
