/* THE FORMING MARKER (owner, 2026-12-15, #1263): while the live candle would satisfy the rule if it closed now, the chart shows a hollow marker on it; at the close the
   rule runs on closed candles as before and the marker turns solid or goes away. Display only: verdicts, alerts and the backtest never see the live candle. */

export interface LiveBar { timestamp: number; open: number; high: number; low: number; close: number; volume?: number }
export interface FormingSignal { timestamp: number; dir: 'long' | 'short' }
interface Candle { time: number; open: number; high: number; low: number; close: number; volume: number }

/** The chart's live bar as a candle in the rule's own price unit, or null. It is taken only when the chart holds the rule's last closed candle with exactly one
 *  bar after it: a stale set, another coin or another timeframe gives nothing. A 1000x contract is charted in a different unit, so the bar is scaled by the
 *  power of ten that matches the shared candle. */
export function liveCandleFor(closed: readonly Candle[], bars: readonly LiveBar[]): Candle | null {
  const last = closed[closed.length - 1];
  if (!last || bars.length < 2) return null;
  const shared = bars[bars.length - 2];
  const live = bars[bars.length - 1];
  if (shared.timestamp !== last.time || !(shared.close > 0) || !(last.close > 0)) return null;
  const unit = 10 ** Math.round(Math.log10(last.close / shared.close));
  if (Math.abs((shared.close * unit) / last.close - 1) > 0.02) return null;
  return { time: live.timestamp, open: live.open * unit, high: live.high * unit, low: live.low * unit, close: live.close * unit, volume: live.volume ?? 0 };
}
