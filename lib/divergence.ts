// RSI divergence - a possible-reversal warning, distinct from the EMA ribbon's
// trend-continuation signal. The ribbon signal is a LAGGING confirmation (it
// waits for price to prove itself); divergence is a LEADING exhaustion read
// (momentum fading while price still pushes to a new extreme). The two are
// meant to complement each other, not replace one another.
import { atrArr, type OHLCV } from './strategyCore.ts';
import { wilderRsiSeries } from './rsi.ts';

/** Wilder RSI series - the app's one RSI (lib/rsi.ts, #1626 C). Kept under this name for its callers. */
/** The RSI length RSI divergence is read on, whatever length the chart's RSI pane is set to (row 236, PM 2026-12-28). */
export const RSI_DIVERGENCE_LENGTH = 14;

export function rsiArr(closes: number[], period = 14): number[] {
  return wilderRsiSeries(closes, period);
}

interface Swing { index: number; price: number; rsi: number }

export interface DivergenceEvent {
  index:       number;   // candle index of the second (confirming) swing
  timestamp:   number;
  anchorPrice: number;   // the swing extreme itself - marker placement
  dir:         'bullish' | 'bearish'; // bullish = possible reversal UP, bearish = possible reversal DOWN
  priorSwingIndex: number;
}

const SWING_LOOKBACK = 3; // bars either side - matches computeSRLevels' swing-pivot convention

/** Local swing highs and lows over the whole candle array, each tagged with its RSI reading. */
function findSwings(candles: OHLCV[], rsi: number[]): { highs: Swing[]; lows: Swing[] } {
  const highs: Swing[] = [], lows: Swing[] = [];
  for (let i = SWING_LOOKBACK; i < candles.length - SWING_LOOKBACK; i++) {
    if (!isFinite(rsi[i])) continue;
    const hi = candles[i].high, lo = candles[i].low;
    const isHigh = candles.slice(i - SWING_LOOKBACK, i).every(b => b.high <= hi)
      && candles.slice(i + 1, i + SWING_LOOKBACK + 1).every(b => b.high <= hi);
    const isLow = candles.slice(i - SWING_LOOKBACK, i).every(b => b.low >= lo)
      && candles.slice(i + 1, i + SWING_LOOKBACK + 1).every(b => b.low >= lo);
    if (isHigh) highs.push({ index: i, price: hi, rsi: rsi[i] });
    if (isLow)  lows.push({ index: i, price: lo, rsi: rsi[i] });
  }
  return { highs, lows };
}

/**
 * Compares each swing to the PREVIOUS swing of the same type:
 * - Bearish divergence: price makes a higher high, RSI makes a lower high - upside momentum fading.
 * - Bullish divergence: price makes a lower low, RSI makes a higher low - downside momentum fading.
 * One event per confirmed pair, at the later (confirming) swing.
 */
export function detectRSIDivergence(candles: OHLCV[], period = RSI_DIVERGENCE_LENGTH): DivergenceEvent[] {
  if (candles.length < period + SWING_LOOKBACK * 2 + 2) return [];
  const closes = candles.map(c => c.close);
  const rsi = rsiArr(closes, period);
  const { highs, lows } = findSwings(candles, rsi);

  const events: DivergenceEvent[] = [];

  for (let i = 1; i < highs.length; i++) {
    const prev = highs[i - 1], cur = highs[i];
    if (cur.price > prev.price && cur.rsi < prev.rsi) {
      events.push({
        index: cur.index, timestamp: candles[cur.index].time,
        anchorPrice: cur.price, dir: 'bearish', priorSwingIndex: prev.index,
      });
    }
  }
  for (let i = 1; i < lows.length; i++) {
    const prev = lows[i - 1], cur = lows[i];
    if (cur.price < prev.price && cur.rsi > prev.rsi) {
      events.push({
        index: cur.index, timestamp: candles[cur.index].time,
        anchorPrice: cur.price, dir: 'bullish', priorSwingIndex: prev.index,
      });
    }
  }

  return events.sort((a, b) => a.index - b.index);
}

/* T16 (owner, option A, 2026-12-25): THE CHART'S REVERSAL MARKERS ARE THE CLEAR DIVERGENCES ONLY. detectRSIDivergence has no minimum size, so tiny swings
   counted (about 6 markers per 300 candles). A marker needs RSI to differ by at least 3 points between the two swings, price by at least 0.25 ATR(14) taken at
   the later swing, and 5 to 60 candles between the swings. Used for the chart's markers and the Confluence penalty only: the RSI divergence STRATEGY
   (lib/strategies/rsiDivergence.ts) keeps calling detectRSIDivergence as it is. Fewer markers, not more accurate ones. */
export const CLEAR_DIV_MIN_RSI = 3;
export const CLEAR_DIV_MIN_ATR = 0.25;
export const CLEAR_DIV_MIN_BARS = 5;
export const CLEAR_DIV_MAX_BARS = 60;
export function clearDivergences(candles: OHLCV[], events: readonly DivergenceEvent[], period = RSI_DIVERGENCE_LENGTH): DivergenceEvent[] {
  if (!events.length) return [];
  const rsi = rsiArr(candles.map(c => c.close), period);
  const atr = atrArr(candles, 14);
  return events.filter(e => {
    const dist = e.index - e.priorSwingIndex;
    if (dist < CLEAR_DIV_MIN_BARS || dist > CLEAR_DIV_MAX_BARS) return false;
    const prior = candles[e.priorSwingIndex];
    if (!prior) return false;
    const priorPrice = e.dir === 'bearish' ? prior.high : prior.low;
    const a = atr[e.index], r1 = rsi[e.index], r0 = rsi[e.priorSwingIndex];
    if (!Number.isFinite(a) || a <= 0 || !Number.isFinite(r1) || !Number.isFinite(r0)) return false;
    return Math.abs(r1 - r0) >= CLEAR_DIV_MIN_RSI && Math.abs(e.anchorPrice - priorPrice) / a >= CLEAR_DIV_MIN_ATR;
  });
}
