import { atrArr, type OHLCV } from './strategyCore.ts';

/* NO CHASED SIGNAL (owner via PM, 2026-12-26). A Buy is not given once the price has already run up too far before it, and a Sell the mirror: a mark at the
   top of a pump points the reader into a move that is already spent. One pure check, shared by the ribbon (lib/strategyCore.ts detectEMASignals) and by
   every strategy (lib/strategies/index.ts withChaseGuard), so the call, the past marks, the forming mark, the fire log and the alerts cannot disagree.

   The move is measured from the 12-candle extreme to the signal candle's close: for a Buy from the lowest low of the 12 candles ending at the signal, for a
   Sell from the highest high. It is counted in ATR(14) taken BEFORE that run (the ATR at the candle just before the 12), so the run cannot inflate its own
   yardstick. Only the signal candle and the candles before it are read, never a later one. Too little history to measure: the signal is kept. */

export const CHASE_WINDOW = 12;
/** The limit, in ATR(14), past which a signal counts as chased. PENDING PM's choice from the measurement (2.5 / 3 / 3.5); a strategy may get its own below. */
export const CHASE_LIMIT_ATR = 3;
/** The ribbon's limit on a timeframe (one for all until the measurement says otherwise). */
export function ribbonChaseLimit(_tf: string): number { return CHASE_LIMIT_ATR; }
export const CHASE_ATR_PERIOD = 14;

/** The move into the signal at `i`, in ATR(14) taken before the run; null when there is not enough history before it. */
export function chaseMoveAtr(candles: readonly OHLCV[], i: number, dir: 'long' | 'short', atr?: readonly number[]): number | null {
  const start = i - CHASE_WINDOW + 1, atrAt = start - 1;
  if (i < 0 || i >= candles.length || atrAt < CHASE_ATR_PERIOD) return null;
  const a = (atr ?? atrArr(candles.slice(0, atrAt + 1) as OHLCV[], CHASE_ATR_PERIOD))[atrAt];
  if (!(a > 0)) return null;
  let ext = dir === 'long' ? Infinity : -Infinity;
  for (let j = start; j <= i; j++) ext = dir === 'long' ? Math.min(ext, candles[j].low) : Math.max(ext, candles[j].high);
  const close = candles[i].close;
  if (!Number.isFinite(ext) || !Number.isFinite(close)) return null;
  return (dir === 'long' ? close - ext : ext - close) / a;
}

/** True when the signal at `i` is chased: the move into it is more than `limitAtr` ATR. */
export function isChased(candles: readonly OHLCV[], i: number, dir: 'long' | 'short', limitAtr: number, atr?: readonly number[]): boolean {
  if (!Number.isFinite(limitAtr)) return false;
  const m = chaseMoveAtr(candles, i, dir, atr);
  return m != null && m > limitAtr;
}
