/* THE US CASH SESSION, for tokenized stocks (PM, 2026-11-19). The Binance / Bybit stock perpetuals trade around the clock, the real market does not: 09:30-16:00 New York on a weekday, which is 13:30-20:00 UTC in summer time and
 * 14:30-21:00 UTC in winter time (so it is computed from the New York clock, never fixed). US market holidays are NOT modelled: on one the perp trades and this says "open". Pure. */
import { nyWall } from './sessionClock.ts';
export const US_OPEN_MIN = 9 * 60 + 30;
export const US_CLOSE_MIN = 16 * 60;

export function usCashOpen(ms: number): boolean {
  if (!Number.isFinite(ms)) return false;
  const { day, min } = nyWall(ms); // the New York clock with its daylight saving (lib/sessionClock.ts)
  if (day === 0 || day === 6) return false;
  return min >= US_OPEN_MIN && min < US_CLOSE_MIN;
}

/* WHETHER ANY PART OF A CANDLE IS IN THE CASH SESSION (row 141). A candle is open from `openMs` for `tfMs`. Asked only at its open time, the 1h candle
   that holds the 09:30 New York open (it opens at 09:00) read as "closed", so the session strategies said "US market closed" until the next 1h
   candle closed, up to an hour and a half after the open. The session opens and closes on the half hour, so looking at the open time and at every
   half hour inside the candle finds any overlap. */
export function usCashOpenDuring(openMs: number, tfMs: number): boolean {
  if (!Number.isFinite(openMs)) return false;
  const span = Number.isFinite(tfMs) && tfMs > 0 ? tfMs : 1;
  const step = 30 * 60_000;
  if (usCashOpen(openMs)) return true;
  for (let x = Math.ceil((openMs + 1) / step) * step; x < openMs + span; x += step) if (usCashOpen(x)) return true;
  return false;
}
