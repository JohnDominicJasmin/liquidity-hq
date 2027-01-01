import { atrArr, type OHLCV } from './strategyCore.ts';

/* NO CHASED SIGNAL (owner via PM, 2026-12-26). A Buy is not given once the price has already run up too far before it, and a Sell the mirror: a mark at the
   top of a pump points the reader into a move that is already spent. One pure check, shared by the ribbon (lib/strategyCore.ts detectEMASignals) and by
   every strategy (lib/strategies/index.ts withChaseGuard), so the call, the past marks, the forming mark, the fire log and the alerts cannot disagree.

   The move is measured from the 12-candle extreme to the signal candle's close: for a Buy from the lowest low of the 12 candles ending at the signal, for a
   Sell from the highest high. It is counted in ATR(14) taken BEFORE that run (the ATR at the candle just before the 12), so the run cannot inflate its own
   yardstick. Only the signal candle and the candles before it are read, never a later one. Too little history to measure: the signal is kept. */

export const CHASE_WINDOW = 12;
/** The limit, in ATR(14), past which a signal counts as chased (PM 2026-12-26, from the measurement); a strategy may have its own (lib/strategies/chaseGate.ts). */
export const CHASE_LIMIT_ATR = 3;
/** THE RIBBON'S LIMIT, AND THE EMA STACK'S (row 364, the owner's decision of 1 Jan 2027): a Buy after a run of more than this from the 12-candle low is not
 *  shown, a Sell after a fall of more than this from the 12-candle high. One number for both sides. The other strategies keep CHASE_LIMIT_ATR
 *  (lib/strategies/chaseGate.ts). */
export const RIBBON_CHASE_LIMIT_ATR = 3;
/** The ribbon's limit on a timeframe: the same on every one. */
export function ribbonChaseLimit(_tf: string): number { return RIBBON_CHASE_LIMIT_ATR; }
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

/* A LATE SIGNAL, SKIPPED THE SAME WAY (row 239, PM 2026-12-28). The 12-candle rule above misses a
   move that ran for longer: a Buy that closes at the very top of a long climb. LATE is a Buy whose close is in the top LATE_OUTER of the last LATE_WINDOW
   candles' range AND at least LATE_RUN_ATR ATR(14) above that range's low (a Sell mirrors it), the ATR taken at the candle just before those candles, so the
   run cannot inflate its own yardstick. It applies on every time frame, like the 12-candle rule. One number decides it: LATE_RUN_ATR. Too little history
   to measure: the signal is kept. */
export const LATE_WINDOW = 50;
export const LATE_OUTER = 0.1;
export const LATE_RUN_ATR = 4;

/** True when the signal at `i` closes at the far end of a long run (row 239). Reads only the signal candle and the candles before it. */
export function isLateMove(candles: readonly OHLCV[], i: number, dir: 'long' | 'short', atr?: readonly number[]): boolean {
  const start = i - LATE_WINDOW + 1, atrAt = start - 1;
  if (i < 0 || i >= candles.length || atrAt < CHASE_ATR_PERIOD) return false;
  const a = (atr ?? atrArr(candles.slice(0, atrAt + 1) as OHLCV[], CHASE_ATR_PERIOD))[atrAt];
  if (!(a > 0)) return false;
  let hi = -Infinity, lo = Infinity;
  for (let j = start; j <= i; j++) { hi = Math.max(hi, candles[j].high); lo = Math.min(lo, candles[j].low); }
  const range = hi - lo, close = candles[i].close;
  if (!(range > 0) || !Number.isFinite(close)) return false;
  return dir === 'long'
    ? close >= hi - LATE_OUTER * range && (close - lo) / a >= LATE_RUN_ATR
    : close <= lo + LATE_OUTER * range && (hi - close) / a >= LATE_RUN_ATR;
}

/** True when the signal at `i` is chased: the move into it is more than `limitAtr` ATR over the last 12 candles. */
export function isChased(candles: readonly OHLCV[], i: number, dir: 'long' | 'short', limitAtr: number, atr?: readonly number[]): boolean {
  if (!Number.isFinite(limitAtr)) return false;
  const m = chaseMoveAtr(candles, i, dir, atr);
  /* Row 239's LATE rule (isLateMove) is OFF until PM switches it on (owner's yes to the new rules, 2026-12-28). */
  return m != null && m > limitAtr;
}
