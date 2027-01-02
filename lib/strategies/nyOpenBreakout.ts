import type { OHLCV } from '../strategyCore.ts';
import { nyOpenUtcMs } from '../sessionClock.ts';
import { getHoliday } from '../session.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';

/* NEW YORK OPEN BREAKOUT (owner-requested, 2026-11-14). Deterministic rules, closed candles only.
 *
 *  The NEW YORK OPEN is 09:30 New York time on a weekday: 13:30 UTC while the US is on daylight time, 14:30 UTC on standard time. It is computed from the date
 *  (never fixed), so it moves with the clocks.
 *  The OPENING RANGE is the high and low of the first RANGE_MIN minutes from that open. It exists only once those candles have all closed.
 *  BUY:  after the range, the first candle that closes ABOVE the range high.
 *  SELL: the first candle that closes BELOW the range low.
 *  Only the FIRST close outside the range counts that session, and it is current only while it is one of the last FRESH_BARS closed candles. Before the range
 *  is complete, after a session's first breakout has gone stale, or on a day with no open (weekend) the answer is wait. Needs candles of RANGE_MIN or finer
 *  that divide it evenly (5m, 15m, 30m); on anything coarser it says wait.
 *  Signals, not predictions: this says what the candles did, not what price will do. */

export const RANGE_MIN = 30;
export const FRESH_BARS = 2;
const SESSION_MS = 6 * 3_600_000; // look for the break within 6 h of the open

/** UTC ms of 09:30 New York on the UTC calendar day that contains `ms`, or null when that is not a weekday there. The daylight-saving rule lives in lib/sessionClock.ts. */
export function nyOpenUtc(ms: number): number | null {
  /* ROW 399 (PM, 3 Jan 2027): NO NEW YORK OPEN ON A US MARKET HOLIDAY. Crypto trades on Thanksgiving, but New York does not open, so there is no opening range
     to break: a plain wait, and the chart draws no NY open (lib/strategies/chartDrawings.ts reads this too). The list is the market's own (lib/session.ts, NYSE's
     published calendar, by New York's calendar date); a half day is open, and its first 30 minutes are the same range. */
  const open = nyOpenUtcMs(ms);
  return open != null && getHoliday('NY', new Date(open)) ? null : open;
}

export function detectNyOpenBreakout(candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  const tfMs = ctx.tfMs;
  const rangeMs = RANGE_MIN * 60_000;
  if (n < 10 || !(tfMs > 0) || tfMs > rangeMs || rangeMs % tfMs !== 0) return WAIT;
  const last = candles[n - 1];
  // The session is the one containing the latest closed candle; if that is before today's open, the previous UTC day's session is the one that counts.
  let open: number | null = null;
  for (const back of [0, 1]) {
    const o = nyOpenUtc(last.time - back * 86_400_000);
    if (o != null && o <= last.time) { open = o; break; }
  }
  if (open == null || last.time >= open + SESSION_MS) return WAIT;
  const rangeEnd = open + rangeMs;
  const inRange = candles.filter(c => c.time >= open! && c.time < rangeEnd);
  if (inRange.length !== rangeMs / tfMs) return WAIT; // range incomplete or the data has a gap
  if (last.time < rangeEnd) return WAIT;
  const hi = Math.max(...inRange.map(c => c.high));
  const lo = Math.min(...inRange.map(c => c.low));
  /* The chart shows the NY open price and the opening range for as long as the session is live: the range edges are what this strategy is watching. A break turns the broken edge solid and the other edge into the
     "wrong if" line, and puts the arrow on the signal candle. */
  const watch: StrategyOverlay = { levels: [
    { price: inRange[0].open, role: 'ref', fromTs: open, labelKey: 'STRAT_OV_NY_OPEN' },
    { price: hi, role: 'watch', fromTs: open, labelKey: 'STRAT_OV_RANGE_HIGH' },
    { price: lo, role: 'watch', fromTs: open, labelKey: 'STRAT_OV_RANGE_LOW' },
  ], zones: [], lines: [], marker: null };
  for (let i = 0; i < n; i++) {
    const c = candles[i];
    if (c.time < rangeEnd) continue;
    if (c.close > hi || c.close < lo) {
      if (i < n - FRESH_BARS) return { ...WAIT, overlay: watch }; // the first break is old news
      const up = c.close > hi;
      return { verdict: up ? 'buy' : 'sell', signalTimestamp: c.time, signalDir: up ? 'long' : 'short', params: { hi, lo, inv: up ? lo : hi, breakAt: up ? hi : lo }, overlay: { levels: [
        { price: inRange[0].open, role: 'ref', fromTs: open, labelKey: 'STRAT_OV_NY_OPEN' },
        { price: up ? hi : lo, role: 'confirm', fromTs: open, labelKey: up ? 'STRAT_OV_RANGE_HIGH' : 'STRAT_OV_RANGE_LOW' },
        { price: up ? lo : hi, role: 'invalid', fromTs: open, labelKey: 'STRAT_OV_INVALID' },
      ], zones: [], lines: [], marker: { ts: c.time, dir: up ? 'long' : 'short' } } };
    }
  }
  return { ...WAIT, overlay: watch };
}

export const NY_OPEN_BREAKOUT: StrategyDef = {
  id: 'ny_open_breakout',
  nameKey: 'STRAT_NYOPEN_NAME',
  descKey: 'STRAT_NYOPEN_DESC',
  reasonBuyKey: 'STRAT_NYOPEN_BUY',
  reasonSellKey: 'STRAT_NYOPEN_SELL',
  reasonWaitKey: 'STRAT_NYOPEN_WAIT',
  minCandles: 10,
  chips: [],
  logTfs: ['5m', '15m'],
  detect: detectNyOpenBreakout,
};
