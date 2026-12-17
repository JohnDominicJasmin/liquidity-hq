/* THE PRICE AT fired_at + 24 h / 48 h, FROM CANDLES (hunt D9, PM pick 2026-12-10).
 *
 * app/api/alert-outcomes/resolve/route.ts resolved a fired alert with the price at the moment the cron RAN. After an outage of a day, rows that were 48 h old were stored as 24 h outcomes, and a
 * backlog past the 200-row limit drained slowly with the same skew. The outcome of an alert is what the price did a fixed time after it fired, so the price is read from the candle series at that
 * time, whenever the cron gets to the row. Pure on purpose (no network, no clock) so it can be tested without the route.
 *
 * `closeAtOrBefore` takes the close of the latest candle that ENDED at or before the target and no more than one step before it: the price at the target to within one step, and always
 * a CLOSED candle. A target with no such candle in the series gives null: the row is left for the next run, never given another time's price. */
export interface Kline { startMs: number; close: number }
export type KlineInterval = '5m' | '1h';
export const STEP_MS: Record<KlineInterval, number> = { '5m': 5 * 60_000, '1h': 60 * 60_000 };
/** Up to three days back the 5-minute series (864 candles) is read; older targets use the hourly one (41 days in 1000 candles). */
const FIVE_MIN_REACH_MS = 3 * 24 * 60 * 60_000;

/** The moment an outcome is measured at: fired_at plus the window, or null when fired_at is not a time. */
export function outcomeTargetMs(firedAtIso: unknown, hours: number): number | null {
  const t = typeof firedAtIso === 'string' ? Date.parse(firedAtIso) : NaN;
  return Number.isFinite(t) ? t + hours * 3_600_000 : null;
}

/** Which series covers a target: the 5-minute one while it is recent enough, else the hourly one. */
export function intervalFor(nowMs: number, targetMs: number): KlineInterval {
  return nowMs - targetMs <= FIVE_MIN_REACH_MS ? '5m' : '1h';
}

/** The close of the latest candle that ended at or before `targetMs` and no more than one step before it; null when the series has none. */
export function closeAtOrBefore(klines: readonly Kline[], targetMs: number, stepMs: number): number | null {
  let best: Kline | null = null;
  for (const k of klines) {
    const end = k.startMs + stepMs;
    if (end <= targetMs && end > targetMs - stepMs && (best == null || k.startMs > best.startMs)) best = k;
  }
  return best != null && Number.isFinite(best.close) && best.close > 0 ? best.close : null;
}
