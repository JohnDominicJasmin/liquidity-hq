/* THE TIMEFRAMES PANEL FOR A COIN THE RSI ROUTE DOES NOT SERVE (row 366). /api/market/rsi reads the curated coins only; a coin from the wider
   list (AERO and the other universe coins) got no reading and the panel waited on it. The Arena already holds two sets of closed candles for the
   open coin (the EMA card's read: the chart's timeframe and the daily), so the RSI of every timeframe that can be built from them is worked out
   here, with no new request. A timeframe that cannot be built (shorter than the chart's, or too few candles) has no reading.
   Same RSI as the route (lib/rsi.ts computeRSI14, Wilder, 14), on closed candles. Pure. */
import { computeRSI14 } from './rsi.ts';

type C = { time: number; close: number };
export type RsiTf = '5m' | '15m' | '1h' | '4h' | '1d' | '1w' | '1M';

const MIN_MS: Record<'5m' | '15m' | '1h' | '4h', number> = { '5m': 3e5, '15m': 9e5, '1h': 36e5, '4h': 144e5 };
const DAY = 864e5;
/** Binance weeks open on Monday 00:00 UTC; 1970-01-01 was a Thursday, so Mondays are 4 days after a multiple of 7 days. */
const weekOf = (t: number) => Math.floor((t - 1 * DAY) / (7 * DAY));
const monthOf = (t: number) => { const d = new Date(t); return d.getUTCFullYear() * 12 + d.getUTCMonth(); };

/** The last close of each group, in time order; the newest group only when it is complete (`complete` says so). */
function closesBy(candles: readonly C[], key: (t: number) => number, complete: (lastKey: number) => boolean): number[] {
  const out: number[] = [];
  let k: number | null = null;
  for (const c of candles) {
    const g = key(c.time);
    if (g !== k) { out.push(c.close); k = g; } else out[out.length - 1] = c.close;
  }
  if (k != null && !complete(k) && out.length < 0) out.pop();
  return out;
}

export function rsiFromCandles(tfCandles: readonly C[], tfMs: number, dailyCandles: readonly C[], nowMs = Date.now()): Partial<Record<RsiTf, number>> {
  const out: Partial<Record<RsiTf, number>> = {};
  for (const [tf, ms] of Object.entries(MIN_MS) as [keyof typeof MIN_MS, number][]) {
    if (!(tfMs > 0) || ms < tfMs || ms % tfMs !== 0) continue;
    const closes = ms === tfMs ? tfCandles.map(c => c.close)
      : closesBy(tfCandles, t => Math.floor(t / ms), g => (g + 1) * ms <= nowMs);
    const v = computeRSI14(closes);
    if (v != null) out[tf] = v;
  }
  const d = computeRSI14(dailyCandles.map(c => c.close));
  if (d != null) out['1d'] = d;
  const w = computeRSI14(closesBy(dailyCandles, weekOf, g => (g + 1) * 7 * DAY + 4 * DAY <= nowMs));
  if (w != null) out['1w'] = w;
  const m = computeRSI14(closesBy(dailyCandles, monthOf, g => monthOf(nowMs) > g));
  if (m != null) out['1M'] = m;
  return out;
}
