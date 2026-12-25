/* session_sweep, from lib/strategies/sessionSweep.ts header (UTC). Asia = 00:00-08:00, London = 07:00-12:00. A session's RANGE = the lowest low and highest high of the candles that OPEN inside it on the last candle's UTC day (taken from the WHOLE history, not the app's window), and at least 80% of the session's candles must exist. The call is on the last closed candle when its UTC hour number is from the session end to end+4 (inclusive). BUY: its low is below the session low and it closes at or above the session low and below the session high. SELL: its high is above the session high and it closes at or below the session high and above the session low. ONE SWEEP PER SESSION AND DIRECTION: if an earlier candle after the session end (before this one, same day) already did that same sweep and closed back, this one is not a signal. Entry = close; stop = the candle's low (BUY) / high (SELL); target = the opposite side of the range. Only candles of 1h or finer; needs 12 candles. Asia is tried before London (12:00 is inside both windows). */
import { type Oracle, rrOf } from './types.mts';
const H = 3_600_000;
export const oracle: Oracle = (h, win, env) => {
  if (win.length < 12 || !(env.tfMs > 0) || env.tfMs > H) return { verdict: 'wait' };
  const x = h[h.length - 1]; const d = new Date(x.time); const day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); const hr = d.getUTCHours();
  for (const s of [{ a: 0, e: 8 }, { a: 7, e: 12 }]) {
    if (hr < s.e || hr > s.e + 4) continue;
    const inS = h.filter((c) => c.time >= day + s.a * H && c.time < day + s.e * H); if (inS.length < 0.8 * (((s.e - s.a) * H) / env.tfMs)) continue;
    const lo = Math.min(...inS.map((c) => c.low)), hi = Math.max(...inS.map((c) => c.high));
    const after = h.filter((c) => c.time >= day + s.e * H && c.time < x.time);
    const backLow = (c: { low: number; close: number }) => c.low < lo && c.close >= lo && c.close < hi, backHigh = (c: { high: number; close: number }) => c.high > hi && c.close <= hi && c.close > lo;
    if (backLow(x) && !after.some(backLow)) return { verdict: 'buy', ts: x.time, entry: x.close, stop: x.low, target: hi, rr: rrOf(x.close, x.low, hi) };
    if (backHigh(x) && !after.some(backHigh)) return { verdict: 'sell', ts: x.time, entry: x.close, stop: x.high, target: lo, rr: rrOf(x.close, x.high, lo) };
  }
  return { verdict: 'wait' };
};
