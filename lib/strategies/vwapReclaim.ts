import type { OHLCV } from '../strategyCore.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';

/* VWAP RECLAIM (owner-requested, 2026-11-14). Deterministic rules, closed candles only.
 *
 *  VWAP here is the SESSION VWAP: volume-weighted average of the typical price ((high + low + close) / 3) from 00:00 UTC of the candle's day, reset each day.
 *  BUY (reclaim): a candle CLOSES above VWAP after at least BELOW_BARS consecutive closes below it.
 *  SELL (loss):   a candle CLOSES below VWAP after at least BELOW_BARS consecutive closes above it.
 *  Current only while that candle is one of the last FRESH_BARS closed candles and the session has at least MIN_SESSION_BARS closed candles.
 *  The session must hold MIN_SESSION_BARS = 6 closed candles before the strategy answers at all, so a reclaim that happens on the 5th candle of the day is reported one candle later, on the 6th (still inside FRESH_BARS).
 *  Works on timeframes up to 1h (a 4h or daily session holds too few candles) and says wait on anything coarser.
 *  Signals, not predictions: this says which side of the day's average price paid, not where price goes next. */

export const BELOW_BARS = 3;
export const FRESH_BARS = 2;
export const MIN_SESSION_BARS = 6;
const DAY = 86_400_000;
/** HOW MANY CANDLES REACH 00:00 UTC (2026-12-24: the fixed 1000 stopped 16 h 40 min back at 1m, so from 16:40 UTC the "day's VWAP" was only the last 1000 minutes and the call and the drawn line could sit on the wrong side of the real one). The candles since the day began plus a little, never fewer than 1000 (the closed-market stock window needs them), rounded up to a hundred so a cache keyed by it does not grow every minute. At 5m and above the day fits in the 1000 and this stays 1000. */
export function vwapCandlesNeeded(tfMs: number, nowMs: number): number {
  const sinceMidnight = Math.ceil((nowMs - Math.floor(nowMs / DAY) * DAY) / tfMs) + 2;
  return Math.max(1000, Math.ceil(sinceMidnight / 100) * 100);
}

export function detectVwapReclaim(candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < 10 || !(ctx.tfMs > 0) || ctx.tfMs > 3_600_000) return WAIT;
  const dayOf = (t: number) => Math.floor(t / DAY);
  const day = dayOf(candles[n - 1].time);
  /* UNKNOWN IS NOT A SIGNAL: when the first candle held is inside this UTC day but is not the day's first, the window may have been cut and the VWAP would start in the middle of the day. Only the reader can say the coin has no older candles (ctx.historyComplete: a coin listed today); without that, WAIT and draw no line. */
  if (dayOf(candles[0].time) === day && candles[0].time - day * DAY >= ctx.tfMs && ctx.historyComplete !== true) return WAIT;
  let start = n - 1;
  while (start - 1 >= 0 && dayOf(candles[start - 1].time) === day) start--;
  const session = candles.slice(start);
  const vwap: number[] = [];
  let pv = 0, vol = 0;
  for (const c of session) {
    const v = c.volume > 0 ? c.volume : 0;
    pv += ((c.high + c.low + c.close) / 3) * v;
    vol += v;
    vwap.push(vol > 0 ? pv / vol : NaN);
  }
  if (!Number.isFinite(vwap[vwap.length - 1])) return WAIT;
  /* The session VWAP line from 00:00 UTC, whatever the verdict: it is the level this strategy watches. */
  const vwapLine: StrategyOverlay['lines'][number] = { points: session.map((c, i) => ({ ts: c.time, price: vwap[i] })).filter(p => Number.isFinite(p.price)), role: 'ref', labelKey: 'STRAT_OV_VWAP' };
  /* THE PARTIAL DAY'S VWAP STILL DRAWS WHILE THE STRATEGY WAITS FOR ITS SIXTH CANDLE (QA drawings audit #1263 + PM, 2026-11-20: at 30m / 1h in the first six candles of the UTC day only past arrows and the reason showed): the line from the day open is the level it waits for, so it is drawn with 1-5 candles too. */
  /* Row 241: only in these first candles of the UTC day does the wait text add that it needs 6 candles into the day. */
  if (session.length < MIN_SESSION_BARS) return vwapLine.points.length ? { ...WAIT, params: { earlyDay: true }, overlay: { levels: [], zones: [], lines: [vwapLine], marker: null } } : { ...WAIT, params: { earlyDay: true } };
  const m = session.length;
  const side = (i: number): 1 | -1 | 0 => (!Number.isFinite(vwap[i]) ? 0 : session[i].close > vwap[i] ? 1 : session[i].close < vwap[i] ? -1 : 0);
  for (let k = m - 1; k >= Math.max(1, m - FRESH_BARS); k--) {
    const s = side(k);
    if (s === 0) continue;
    let run = 0;
    for (let i = k - 1; i >= 0 && side(i) === -s; i--) run++;
    if (run < BELOW_BARS) continue;
    /* A CALL ENDS WHEN A CLOSED CANDLE BREAKS ITS OWN LEVEL (PM 2026-12-24: 25 to 31% of this rule's calls were still shown one candle after a close back through their "wrong if" level, FRESH_BARS keeps a signal current for two candles whatever happened in between). The level is the VWAP on the signal candle (params.inv): a BUY ends on a later close below it, a SELL on a later close above it, and the strategy answers WAIT with the line still drawn. */
    let ended = false;
    for (let i = k + 1; i < m && !ended; i++) ended = s === 1 ? session[i].close < vwap[k] : session[i].close > vwap[k];
    if (ended) continue;
    return {
      verdict: s === 1 ? 'buy' : 'sell', signalTimestamp: session[k].time, signalDir: s === 1 ? 'long' : 'short',
      params: { vwap: vwap[k], countBars: run, inv: vwap[k] },
      overlay: { levels: [{ price: vwap[k], role: 'invalid', fromTs: session[k].time, labelKey: 'STRAT_OV_INVALID' }], zones: [], lines: [vwapLine], marker: { ts: session[k].time, dir: s === 1 ? 'long' : 'short' } },
    };
  }
  /* A CALL THAT ENDED SAYS SO, UNTIL THE NEXT CALL OR THE DAY'S END (PM 2026-12-24, the owner's picture): when the most recent signal of this UTC day was cut short by a closed candle that broke its own level while the call was still current (the candle after the signal, inside FRESH_BARS), the wait carries "Buy ended" / "Sell ended". A newer signal replaces it, the next UTC day starts a new session, and a day with no signal, or a signal that merely ran out its FRESH_BARS, says nothing of the kind. */
  for (let k = m - 1; k >= 1; k--) {
    const s = side(k);
    if (s === 0) continue;
    let run = 0;
    for (let i = k - 1; i >= 0 && side(i) === -s; i--) run++;
    if (run < BELOW_BARS) continue;
    let brokeWhileCurrent = false;
    for (let i = k + 1; i < m && i <= k + FRESH_BARS - 1 && !brokeWhileCurrent; i++) brokeWhileCurrent = s === 1 ? session[i].close < vwap[k] : session[i].close > vwap[k];
    if (brokeWhileCurrent) return { ...WAIT, params: s === 1 ? { endedBuy: true, endedAt: session[k].time } : { endedSell: true, endedAt: session[k].time }, overlay: { levels: [], zones: [], lines: [vwapLine], marker: null } };
    break;   /* the latest signal did not end by a break: nothing to say */
  }
  return { ...WAIT, overlay: { levels: [], zones: [], lines: [vwapLine], marker: null } };
}

export const VWAP_RECLAIM: StrategyDef = {
  id: 'vwap_reclaim',
  nameKey: 'STRAT_VWAP_NAME',
  descKey: 'STRAT_VWAP_DESC',
  reasonBuyKey: 'STRAT_VWAP_BUY',
  reasonSellKey: 'STRAT_VWAP_SELL',
  reasonWaitKey: 'STRAT_VWAP_WAIT',
  reasonKeyFor: r => (r.params.endedBuy ? 'STRAT_VWAP_ENDED_BUY' : r.params.endedSell ? 'STRAT_VWAP_ENDED_SELL' : r.params.earlyDay ? 'STRAT_VWAP_WAIT_EARLY' : null),
  minCandles: 10,
  /* 1000 CANDLES, NOT 300 (QA drawings audit R4 #1263: AAPL / TSLA at 1m had the last cash session outside the window, so the closed-market VWAP line had no candles to draw from): 1000 one-minute candles reach back about 16 hours; the session logic only reads the current UTC day and the last cash session. */
  candleLimit: 1000,
  candleLimitFor: vwapCandlesNeeded,
  chips: [],
  logTfs: ['5m', '15m', '1h'],
  detect: detectVwapReclaim,
};
