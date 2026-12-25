/* range_bounce, from lib/strategies/rangeBounce.ts header. THE RANGE = the last 30 candles BEFORE the last one: highest high = range high, lowest low = range low, band w = high - low > 0 and no taller than 4 x ATR(14) (mean of the last 14 true ranges of the candles before the last one); at least 2 candles of the 30 touch EACH edge (high >= range high - 0.1 w; low <= range low + 0.1 w). The last candle does not move its own edge.
 * BUY: last candle low <= range low + 0.1 w, closes above the range low and below range low + 0.25 w. SELL: mirror (high >= range high - 0.1 w, close below the range high and above range high - 0.25 w). Entry = close; stop = min(range low, candle low) / max(range high, candle high); target = the opposite edge (always an R:R). Needs 60 candles. */
import { type Oracle, rrOf } from './types.mts';
export const oracle: Oracle = (h, win) => {
  if (win.length < 60) return { verdict: 'wait' };
  const k = h.length - 1, before = h.slice(0, k); const rng = before.slice(-30);
  const high = Math.max(...rng.map((c) => c.high)), low = Math.min(...rng.map((c) => c.low)), w = high - low;
  const tr: number[] = []; for (let i = before.length - 14; i < before.length; i++) tr.push(Math.max(before[i].high - before[i].low, Math.abs(before[i].high - before[i - 1].close), Math.abs(before[i].low - before[i - 1].close)));
  const atr = tr.reduce((a, v) => a + v, 0) / 14;
  if (!(w > 0) || w > 4 * atr) return { verdict: 'wait' };
  const tol = 0.1 * w; if (rng.filter((c) => c.high >= high - tol).length < 2 || rng.filter((c) => c.low <= low + tol).length < 2) return { verdict: 'wait' };
  const x = h[k];
  if (x.low <= low + tol && x.close > low && x.close < low + 0.25 * w) { const stop = Math.min(low, x.low); return { verdict: 'buy', ts: x.time, entry: x.close, stop, target: high, rr: rrOf(x.close, stop, high) }; }
  if (x.high >= high - tol && x.close < high && x.close > high - 0.25 * w) { const stop = Math.max(high, x.high); return { verdict: 'sell', ts: x.time, entry: x.close, stop, target: low, rr: rrOf(x.close, stop, low) }; }
  return { verdict: 'wait' };
};
