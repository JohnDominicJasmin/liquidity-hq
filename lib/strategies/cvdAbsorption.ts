import { atrArr, type OHLCV } from '../strategyCore.ts';
import { nearestLevel, srPrices, tradeCall } from './shared.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyResult } from './types.ts';

/* CVD ABSORPTION (owner decision 2026-11-17, #1263; new rule: owner's yes 2026-12-28, PM's build order). Closed candles plus per-candle TAKER volume
 * (Binance klines only), supplied as ctx.taker. A Sell mirrors a Buy.
 *  Taker delta per candle = taker buy volume - taker sell volume. THE WINDOW is 8 candles; its summed delta is compared with the 100 rolling 8-candle sums
 *  that end before it: z = (window sum - their mean) / their standard deviation.
 *  BUY: z <= -1.0 (sellers hit the bid), AND price HELD: the window's lowest low is no more than 0.2 ATR below the lowest low of the 20 candles before the
 *    window, and its net change (last close - first open) is at least -0.3 ATR. THE TRIGGER may be any of the 3 candles after the window, the first one
 *    only: a close above the previous candle's high. A low under the window's lowest low before that voids it. After a signal the next needs more than
 *    3 candles. Stop: the lowest low from the window's first candle to the trigger.
 *  The trigger candle is the last closed candle. Entry = its close. Target = the first support / resistance level at least one risk distance away, else
 *  none. ATR is ATR(14) (lib/strategyCore.ts atrArr). A coin without the taker split (Bybit-only) answers wait with "needs taker data".
 *  Signals, not predictions: this says what the flow and the candles did. */

export const MIN_CANDLES = 132;
const WINDOW = 8, HISTORY = 100, Z_MIN = 1.0, HOLD_ATR = 0.2, NET_ATR = 0.3, PRIOR = 20, TRIGGER_WITHIN = 3, GAP = 3, FIRST_END = 130;

type Dir = 1 | -1;

export function detectCvdAbsorption(candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const taker = ctx.taker;
  if (!taker || taker.size === 0) return { ...WAIT, params: { noTaker: true } };
  const delta = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const t = taker.get(candles[i].time);
    delta[i] = t ? t.buy - t.sell : NaN;
  }
  /* The newest window must be readable: a gap in the taker data there says so, as before. */
  for (let i = n - 1 - TRIGGER_WITHIN - WINDOW; i < n; i++) if (i >= 0 && !Number.isFinite(delta[i])) return { ...WAIT, params: { noTaker: true } };
  const W = delta.map((_, i) => { if (i < WINDOW - 1) return NaN; let s = 0; for (let j = i - WINDOW + 1; j <= i; j++) s += delta[j]; return s; });
  const z = W.map((v, i) => {
    if (i < HISTORY + WINDOW) return NaN;
    let m = 0; for (let j = i - HISTORY; j < i; j++) m += W[j]; m /= HISTORY;
    let q = 0; for (let j = i - HISTORY; j < i; j++) q += (W[j] - m) ** 2;
    const sd = Math.sqrt(q / HISTORY);
    return sd > 0 ? (v - m) / sd : 0;
  });
  const a = atrArr(candles as OHLCV[], 14), k = n - 1;
  for (const d of [1, -1] as const) {
    const L = (i: number) => (d === 1 ? candles[i].low : -candles[i].high), H = (i: number) => (d === 1 ? candles[i].high : -candles[i].low);
    const minL = (p: number, q: number) => { let v = Infinity; for (let i = p; i <= q; i++) v = Math.min(v, L(i)); return v; };
    /* Walked over the whole view, as PM's reference does, so "more than 3 candles after a signal" sees the signals before the newest one. */
    let last = -9, hit: { e: number; j: number } | null = null;
    for (let e = FIRST_END; e < k; e++) {
      if (!(d * z[e] <= -Z_MIN)) continue;
      const lo = minL(e - WINDOW + 1, e);
      if (lo < minL(e - WINDOW - PRIOR + 1, e - WINDOW) - HOLD_ATR * a[e] || d * (candles[e].close - candles[e - WINDOW + 1].open) < -NET_ATR * a[e]) continue;
      for (let j = e + 1; j <= Math.min(e + TRIGGER_WITHIN, k); j++) {
        if (L(j) < lo) break;
        if (d * candles[j].close > H(j - 1)) { if (j - last > GAP) { last = j; if (j === k) hit = { e, j }; } break; }
      }
    }
    if (!hit) continue;
    const x = candles[k], entry = x.close, stop = d * minL(hit.e - WINDOW + 1, k), risk = d * (entry - stop);
    if (!(risk > 0)) continue;
    const dir = d === 1 ? 'long' : 'short';
    const params: Record<string, number> = d === 1
      ? { n: WINDOW, low: stop, trigger: candles[k - 1].high, sigma: Math.round(z[hit.e] * 100) / 100 }
      : { n: WINDOW, high: stop, trigger: candles[k - 1].low, sigma: Math.round(z[hit.e] * 100) / 100 };
    return tradeCall({ ts: x.time, dir, entry, stop, target: nearestLevel(srPrices(candles, entry), entry, dir, risk), params });
  }
  return WAIT;
}

export const CVD_ABSORPTION: StrategyDef = {
  id: 'cvd_absorption',
  nameKey: 'STRAT_CVD_NAME',
  descKey: 'STRAT_CVD_DESC',
  reasonBuyKey: 'STRAT_CVD_BUY',
  reasonSellKey: 'STRAT_CVD_SELL',
  reasonWaitKey: 'STRAT_CVD_WAIT',
  reasonKeyFor: r => (r.params.noTaker ? 'STRAT_CVD_NO_TAKER' : null),
  needsTaker: true,
  minCandles: MIN_CANDLES,
  chips: [],
  logTfs: ['15m', '1h', '4h'],
  detect: detectCvdAbsorption,
};
