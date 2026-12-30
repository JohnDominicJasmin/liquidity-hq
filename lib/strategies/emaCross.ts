import { emaArr, atrArr, type OHLCV } from '../strategyCore.ts';
import { nearestLevel, srPrices, tradeCall } from './shared.ts';
import { WAIT, type OverlayLine, type StrategyContext, type StrategyDef, type StrategyResult } from './types.ts';

/* GOLDEN / DEATH CROSS, EMA 50 / 200 (owner's yes, 2026-12-28, PM's build order). Closed candles only; a Sell mirrors a Buy. ATR = ATR(14).
 *  AT THE CROSS: on the candle where the 50 EMA closes above the 200 EMA (and was not above it on the candle before), the signal is given at once when the
 *    close is above the 50 EMA by at most 1 ATR. Stop: the lowest low of the last 20 candles ending at the cross.
 *  ELSE IT WAITS FOR A PULLBACK: the first candle within 50 candles of the cross whose low reaches the EMA 20, while the 50 stays above the 200; then, within
 *    6 candles of that touch, a close above the EMA 20 and above the previous candle's high is the signal if it is at most 2 ATR above the EMA 20 (a close
 *    further away ends it without a signal). The 50 falling back under the 200 ends the wait. One signal per cross.
 *    Stop: the lowest low since the touch, or the EMA 50 if that is lower.
 *  Target = the first support / resistance level in the trade's direction (the levels the chart draws) that is at least one risk distance away; none means
 *  no target. The EMAs are SMA-seeded (lib/strategyCore.ts emaArr) on the reader's 1,000 candles; the signal is on the last closed candle. */

export const MIN_CANDLES = 601;   // the EMA 200 settles after 600 candles (3 x its length); a shorter view says wait (QA real-data audit, 2026-11-19)
export const CANDLE_LIMIT = 1000;
const STOP_WINDOW = 20;
const EMA_BARS = 120; // how many of the latest bars each drawn average covers
const PULL_WITHIN = 50, TOUCH_WAIT = 6, SCAN_FROM = 601;

type Dir = 1 | -1;

/** The signal on the last candle for direction d: its stop and whether it came from a pullback; null when none. */
/* `far` is set when a rule met every condition on the last candle except its distance limit (the cross candle's close more than 1 ATR above the 50 EMA,
   or the pullback's close more than 2 ATR from the 20 EMA): text only, so the wait can say the signal was skipped (PM, item J 6). */
function crossSignalAt(c: readonly OHLCV[], cl: number[], e20: number[], e50: number[], e200: number[], a: number[], d: Dir, far?: { v: boolean }): { stop: number; pullback: boolean } | null {
  const n = c.length, k = n - 1;
  const C = (i: number) => d * cl[i], up = (i: number) => d * e50[i] > d * e200[i];
  const L = (i: number) => (d === 1 ? c[i].low : -c[i].high), H = (i: number) => (d === 1 ? c[i].high : -c[i].low);
  for (let i = Math.max(SCAN_FROM, k - PULL_WITHIN - TOUCH_WAIT); i <= k; i++) {
    if (!up(i) || up(i - 1)) continue;
    if (i === k && C(i) - d * e50[i] > a[i] && far) far.v = true;   // the cross on the last candle, its close too far beyond the 50 EMA
    if (C(i) > d * e50[i] && C(i) - d * e50[i] <= a[i]) {
      if (i !== k) continue;
      let ext = Infinity;
      for (let j = i - STOP_WINDOW + 1; j <= i; j++) ext = Math.min(ext, L(j));
      return { stop: d * ext, pullback: false };
    }
    let touch = -1;
    for (let j = i + 1; j <= k; j++) {
      if (!up(j)) break;
      if (touch < 0) { if (j - i > PULL_WITHIN) break; if (L(j) <= d * e20[j]) touch = j; }
      if (touch >= 0) {
        if (j - touch > TOUCH_WAIT) break;
        if (C(j) > d * e20[j] && C(j) > H(j - 1)) {
          if (j === k && C(j) - d * e20[j] <= 2 * a[j]) {
            let ext = Infinity;
            for (let q = touch; q <= j; q++) ext = Math.min(ext, L(q));
            return { stop: d * Math.min(ext, d * e50[j]), pullback: true };
          }
          if (j === k && far) far.v = true;
          break;
        }
      }
    }
  }
  return null;
}

export function detectEmaCross(candles: readonly OHLCV[], _ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const cl = candles.map(c => c.close);
  const e20 = emaArr(cl, 20), e50 = emaArr(cl, 50), e200 = emaArr(cl, 200), k = n - 1;
  const a = atrArr(candles as OHLCV[], 14);
  /* The two averages it reads are DRAWN, whatever the verdict and whatever the chart's own EMA ribbon is set to (owner, 2026-12-10). */
  const line = (arr: number[], period: number): OverlayLine => ({ points: candles.slice(-EMA_BARS).map((c, j, w) => ({ ts: c.time, price: arr[n - w.length + j] })).filter(p => Number.isFinite(p.price)), role: 'ref', labelKey: 'STRAT_OV_EMA', labelParams: { n: String(period) } });
  const lines = [line(e50, 50), line(e200, 200)];
  const wait = { ...WAIT, overlay: { levels: [], zones: [], lines, marker: null } };
  let found: { d: Dir; stop: number; pullback: boolean } | null = null;
  const far = { v: false };
  for (const d of [1, -1] as const) { const r = crossSignalAt(candles, cl, e20, e50, e200, a, d, far); if (r) found = { d, ...r }; }
  /* `chased`: no call, and a rule was refused only by its distance limit, so the wait reads "Signal skipped: the price had already moved too far"
     (lib/strategies/chaseGate.ts reasonKeyFor) instead of the plain wait. Text only. */
  if (!found) return far.v ? { ...wait, params: { chased: true } } : wait;
  const dir = found.d === 1 ? 'long' : 'short';
  const entry = candles[k].close, stop = found.stop;
  if (dir === 'long' ? !(stop < entry) : !(stop > entry)) return wait;   // no stop on the losing side
  const target = nearestLevel(srPrices(candles, entry), entry, dir, Math.abs(entry - stop));
  return tradeCall({ ts: candles[k].time, dir, entry, stop, target, params: { ema20: e20[k], ema50: e50[k], ema200: e200[k], pullback: found.pullback }, lines });
}

export const EMA_CROSS: StrategyDef = {
  id: 'ema_cross',
  nameKey: 'STRAT_CROSS_NAME',
  descKey: 'STRAT_CROSS_DESC',
  reasonBuyKey: 'STRAT_CROSS_BUY',
  reasonSellKey: 'STRAT_CROSS_SELL',
  reasonWaitKey: 'STRAT_CROSS_WAIT',
  reasonKeyFor: r => (r.params.pullback === true ? (r.verdict === 'buy' ? 'STRAT_CROSS_BUY_PULLBACK' : r.verdict === 'sell' ? 'STRAT_CROSS_SELL_PULLBACK' : null) : null),
  minCandles: MIN_CANDLES,
  candleLimit: CANDLE_LIMIT,
  chips: [],
  lineOnlyPeriods: [50, 200],
  logTfs: ['1h', '4h'],
  detect: detectEmaCross,
};
