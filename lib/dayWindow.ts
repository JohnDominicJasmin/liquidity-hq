/* THE SECOND PAGE OF A WINDOW THAT MUST REACH 00:00 UTC (VWAP reclaim at 1m, PM 2026-12-24).
 *
 * Bybit serves at most 1000 candles per call. The newest 1000 reach 00:00 UTC until 16:40; after that the start of the day is older than the first page, so ONE more call is needed. It is a FIXED window, not "everything before the oldest candle held": from 00:00 UTC for 500
 * candles. Its end does not move with the clock, so from 16:40 on it is closed history and the SAME request for every visitor and every minute (one cache key, one upstream call a coin for the whole evening), where "ends just before the oldest candle held" made a new key every minute.
 * It overlaps the newest 1000 (at 23:59 the first page starts 07:20 and the window ends 08:19), so the two parts are merged by candle time without doubles, and the merged run is checked for a missing candle: a hole means the start of the day is UNKNOWN, so the older part is dropped and the strategy waits. */
export interface DayWindow { start: number; end: number; limit: number }

const DAY = 86_400_000;
export const DAY_WINDOW_CANDLES = 500;

/** The fixed window: 00:00 UTC of the day `nowMs` is in, for DAY_WINDOW_CANDLES candles of `tfMs` (the last millisecond is the last candle's open). */
export function dayWindow(tfMs: number, nowMs: number): DayWindow {
  const start = Math.floor(nowMs / DAY) * DAY;
  return { start, end: start + DAY_WINDOW_CANDLES * tfMs - 1, limit: DAY_WINDOW_CANDLES };
}

/** True when the newest page already reaches back to the start of the day (or the venue ran out of candles first): no second page is asked for. */
export function needsDayWindow(newestFirstOpen: number, pageSize: number, pageLength: number, tfMs: number, nowMs: number): boolean {
  if (pageLength < pageSize) return false;   // the venue gave all it has: a short page is the end of its history
  return newestFirstOpen >= dayWindow(tfMs, nowMs).start + tfMs;
}

/** Merge the window with the newest page by candle time (oldest first, no doubles), from 00:00 UTC on. Null when a candle is missing between two neighbours: the caller then keeps the newest page alone. */
export function mergeDayWindow<T extends { time: number }>(newest: readonly T[], window: readonly T[], tfMs: number, nowMs: number): T[] | null {
  const start = dayWindow(tfMs, nowMs).start;
  const byTime = new Map<number, T>();
  for (const c of window) if (c.time >= start) byTime.set(c.time, c);
  for (const c of newest) byTime.set(c.time, c);
  const out = [...byTime.values()].sort((a, b) => a.time - b.time);
  if (out.length === 0) return null;
  for (let i = 1; i < out.length; i++) if (out[i].time - out[i - 1].time !== tfMs) return null;
  return out;
}
