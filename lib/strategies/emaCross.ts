import type { OHLCV } from '../strategyCore.ts';
import { emaSeeded, nearestLevel, srPrices, tradeCall } from './shared.ts';
import { WAIT, type OverlayLine, type StrategyContext, type StrategyDef, type StrategyResult } from './types.ts';

/* GOLDEN / DEATH CROSS, EMA 50 / 200 (owner decision 2026-11-17, #1263). Closed candles only.
 *  BUY:  on the last closed candle the 50 EMA is above the 200 EMA and on the candle before it was not (a golden cross).
 *  SELL: the reverse (a death cross).
 *  Entry  = that candle's close.
 *  Stop   = the lowest low (BUY) / highest high (SELL) of the last 20 candles ending at it.
 *  Target = the first support / resistance level in the trade's direction (the levels the chart draws) that is at least one risk distance (entry to stop) away; none means no target and no R:R.
 *  The EMAs use the standard 2/(n+1) smoothing seeded with the first close, so the cross lands on the same candle as QA's oracle. The seed still weighs about 5% in the EMA 200 after 300 candles, so the caller fetches CANDLE_LIMIT = 1000 candles and the strategy needs 601 closed ones; with fewer it says wait (a cross read on an unsettled average lands a candle or more off). Signals, not predictions: this says what the averages did. */

export const MIN_CANDLES = 601;   // the EMA 200 is seeded with the first close; after 600 candles (3 x its length) that seed has faded to nothing, so a shorter view says wait (QA real-data audit, 2026-11-19)
export const CANDLE_LIMIT = 1000;
const STOP_WINDOW = 20;
const EMA_BARS = 120; // how many of the latest bars each drawn average covers

export function detectEmaCross(candles: readonly OHLCV[], _ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const cl = candles.map(c => c.close);
  const e50 = emaSeeded(cl, 50), e200 = emaSeeded(cl, 200), k = n - 1;
  /* The two averages it reads are DRAWN, whatever the verdict and whatever the chart's own EMA ribbon is set to (owner, 2026-12-10). */
  const line = (arr: number[], period: number): OverlayLine => ({ points: candles.slice(-EMA_BARS).map((c, j, a) => ({ ts: c.time, price: arr[n - a.length + j] })).filter(p => Number.isFinite(p.price)), role: 'ref', labelKey: 'STRAT_OV_EMA', labelParams: { n: String(period) } });
  const lines = [line(e50, 50), line(e200, 200)];
  const up = e50[k] > e200[k] && !(e50[k - 1] > e200[k - 1]);
  const dn = e50[k] < e200[k] && !(e50[k - 1] < e200[k - 1]);
  if (!up && !dn) return { ...WAIT, overlay: { levels: [], zones: [], lines, marker: null } };
  const dir = up ? 'long' : 'short';
  const entry = candles[k].close;
  const win = candles.slice(k - STOP_WINDOW + 1, k + 1);
  const stop = up ? Math.min(...win.map(c => c.low)) : Math.max(...win.map(c => c.high));
  if (up ? !(stop < entry) : !(stop > entry)) return { ...WAIT, overlay: { levels: [], zones: [], lines, marker: null } };   // a flat window has no stop on the losing side
  const target = nearestLevel(srPrices(candles, entry), entry, dir, Math.abs(entry - stop));
  return tradeCall({ ts: candles[k].time, dir, entry, stop, target, params: { ema50: e50[k], ema200: e200[k] }, lines });
}

export const EMA_CROSS: StrategyDef = {
  id: 'ema_cross',
  nameKey: 'STRAT_CROSS_NAME',
  descKey: 'STRAT_CROSS_DESC',
  reasonBuyKey: 'STRAT_CROSS_BUY',
  reasonSellKey: 'STRAT_CROSS_SELL',
  reasonWaitKey: 'STRAT_CROSS_WAIT',
  minCandles: MIN_CANDLES,
  candleLimit: CANDLE_LIMIT,
  chips: [],
  lineOnlyPeriods: [50, 200],
  logTfs: ['1h', '4h'],
  detect: detectEmaCross,
};
