import { emaArr, atrArr, type OHLCV } from '../strategyCore.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';

/* EMA 20 / 50 / 100 / 200 (owner's yes, 2026-12-28, PM's build order). Two ways to signal, closed candles only; a Sell mirrors a Buy. ATR = ATR(14).
 *  PULLBACK (checked first): the trend is EMA 20 above EMA 50 with the close above EMA 100 and EMA 200. It is ARMED once the trend has held 5+ candles in a
 *    row and a close is at least 1 ATR above the EMA 20. A TOUCH is an armed candle whose low reaches the EMA 20. Within 6 candles of the touch, a close
 *    above the EMA 20 and above the previous candle's high, with the trend still true, is the signal, if it is at most 2 ATR above the EMA 20. The EMA 20
 *    crossing back under the EMA 50 resets it; after such a close (shown or too far) or 6 candles without one, it must arm again.
 *    Stop: the lowest low since the touch, or the EMA 50 if that is lower.
 *  BREAK: the first close above all four EMAs after 10 candles in a row that did not close above all four, with the EMA 20 higher than 3 candles before
 *    and the close at most 1 ATR above the highest of the four. Stop: the lowest low of the last 6 candles.
 *  The signal is on the last closed candle. The four EMAs are SMA-seeded (lib/strategyCore.ts emaArr) on the reader's 1,000 candles.
 *  Signals, not predictions: this says how price sits against the averages, not where it goes next. */
export const MIN_CANDLES = 601;
export const CANDLE_LIMIT = 1000;
const EMA_BARS = 120; // how many of the latest bars each drawn EMA line covers
/* The OLD rule's two numbers, no longer read by the rule. Kept exported only so __tests__/strategy3EmaStack.test.mts (QA's, pinning the old rule) still
   compiles until QA replaces it; remove both with that test. */
export const FRESH_BARS = 3;
export const MIN_UNSTACKED = 10;
const SCAN_FROM = 600, LEAD_IN = 30, HOLD = 5, TOUCH_WAIT = 6, QUIET = 10;

type Dir = 1 | -1;

/** The pullback signal on the last candle for direction d, with its stop; null when none. */
/* `far` is set when the rule met every condition on the last candle except its distance limit (the close more than 2 ATR from the EMA 20): text only,
   so the wait can say the signal was skipped for being too far (PM, item J 6). It never changes what is returned. */
function pullbackAt(c: readonly OHLCV[], cl: number[], e20: number[], e50: number[], e100: number[], e200: number[], a: number[], d: Dir, far?: { v: boolean }): { stop: number } | null {
  const n = c.length;
  let held = 0, armed = false, touch = -1, hit: { stop: number } | null = null;
  for (let i = SCAN_FROM - LEAD_IN; i < n; i++) {
    const C = d * cl[i], E20 = d * e20[i], E50 = d * e50[i];
    const L = d === 1 ? c[i].low : -c[i].high;
    const trend = E20 > E50 && C > d * e100[i] && C > d * e200[i];
    held = trend ? held + 1 : 0;
    if (i < SCAN_FROM) continue;
    if (!(E20 > E50)) { armed = false; touch = -1; continue; }
    if (touch < 0) { if (armed && L <= E20) touch = i; else if (held >= HOLD && C >= E20 + a[i]) armed = true; }
    if (touch >= 0) {
      if (i - touch > TOUCH_WAIT) { touch = -1; armed = false; continue; }
      const pH = d === 1 ? c[i - 1].high : -c[i - 1].low;
      if (trend && C > E20 && C > pH) {
        if (i === n - 1 && C - E20 <= 2 * a[i]) {
          let ext = Infinity;
          for (let j = touch; j <= i; j++) ext = Math.min(ext, d === 1 ? c[j].low : -c[j].high);
          hit = { stop: d * Math.min(ext, E50) };
        } else if (i === n - 1 && far) far.v = true;
        touch = -1; armed = false;
      }
    }
  }
  return hit;
}

/** The break signal on the last candle for direction d, with its stop; null when none. */
function breakAt(c: readonly OHLCV[], cl: number[], E: number[][], a: number[], d: Dir, far?: { v: boolean }): { stop: number } | null {
  const n = c.length, k = n - 1;
  const out = (i: number) => E.every(e => d * cl[i] > d * e[i]);
  if (!out(k) || !(d * E[0][k] > d * E[0][k - 3])) return null;
  for (let i = k - QUIET; i < k; i++) if (out(i)) return null;
  if (d * cl[k] - Math.max(...E.map(e => d * e[k])) > a[k]) { if (far) far.v = true; return null; }   // only the distance limit refused it (1 ATR beyond the furthest EMA)
  let ext = Infinity;
  for (let j = k - 5; j <= k; j++) ext = Math.min(ext, d === 1 ? c[j].low : -c[j].high);
  return { stop: d * ext };
}

export function detectEmaStack(candles: readonly OHLCV[], _ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const closes = candles.map(c => c.close);
  const e20 = emaArr(closes, 20), e50 = emaArr(closes, 50), e100 = emaArr(closes, 100), e200 = emaArr(closes, 200);
  const a = atrArr(candles as OHLCV[], 14);
  /* The four EMAs themselves (the last EMA_BARS of each), labelled at their right end, whatever the verdict: they are what this strategy reads (owner, 2026-12-10). */
  const emaLine = (arr: number[], period: number): StrategyOverlay['lines'][number] => ({
    points: candles.slice(-EMA_BARS).map((c, k, w) => ({ ts: c.time, price: arr[n - w.length + k] })).filter(p => Number.isFinite(p.price)),
    role: 'ref', labelKey: 'STRAT_OV_EMA', labelParams: { n: String(period) },
  });
  const lines = [emaLine(e20, 20), emaLine(e50, 50), emaLine(e100, 100), emaLine(e200, 200)];
  const k = n - 1;
  /* PM's reference (quiet/pic-alt.mts): the pullback rule first, then the break; of the two directions the later one checked (Sell) stands if both fire. */
  let found: { d: Dir; stop: number; pullback: boolean } | null = null;
  const far = { v: false };
  for (const d of [1, -1] as const) { const p = pullbackAt(candles, closes, e20, e50, e100, e200, a, d, far); if (p) found = { d, stop: p.stop, pullback: true }; }
  if (!found) for (const d of [1, -1] as const) { const b = breakAt(candles, closes, [e20, e50, e100, e200], a, d, far); if (b) found = { d, stop: b.stop, pullback: false }; }
  if (!found || !Number.isFinite(found.stop)) {
    /* THE WAIT SAYS WHICH IS TRUE NOW (PM 2026-12-28: "EMAs mixed, or the stack formed too long ago" while the four lines stood in clean bearish order):
       the four in bullish order (20 > 50 > 100 > 200) or bearish order (the reverse) on the last candle, and the candle that order began on, read back
       while it holds; otherwise mixed. An order that began before the four EMAs exist on these candles gives no time (the plain wait text). Text only:
       the call is not touched. */
    /* order: 1 = bullish (20 > 50 > 100 > 200), -1 = bearish (the reverse), 0 = mixed (params hold numbers and booleans only) */
    const ord = (i: number): 1 | -1 | 0 => {
      const v = [e20[i], e50[i], e100[i], e200[i]];
      if (!v.every(Number.isFinite)) return 0;
      return v[0] > v[1] && v[1] > v[2] && v[2] > v[3] ? 1 : v[0] < v[1] && v[1] < v[2] && v[2] < v[3] ? -1 : 0;
    };
    const order = ord(k);
    /* the first candle on which all four EMAs exist: a run that reaches it began at an unknown moment, so it gets no time (QA, 28 Dec) */
    let first = 0;
    while (first < n && ![e20[first], e50[first], e100[first], e200[first]].every(Number.isFinite)) first++;
    let j = k;
    if (order !== 0) while (j > first && ord(j - 1) === order) j--;
    const orderSince = order !== 0 && j > first ? candles[j].time : null;
    /* `chased` (no call at all, and a rule was refused only by its distance limit): the wait reads "Signal skipped: the price had already moved too far",
       the same line S/R flip and FVG give (lib/strategies/chaseGate.ts reasonKeyFor). Text only: no call, stop or target changes. */
    return { ...WAIT, params: { order, ...(orderSince != null ? { orderSince } : {}), ...(!found && far.v ? { chased: true } : {}) }, overlay: { levels: [], zones: [], lines, marker: null } };
  }
  const dir = found.d === 1 ? 'long' : 'short';
  const ts = candles[k].time;
  return {
    verdict: found.d === 1 ? 'buy' : 'sell', signalTimestamp: ts, signalDir: dir,
    params: { pullback: found.pullback, tag: 20, ema20: e20[k], ema50: e50[k], ema100: e100[k], ema200: e200[k], stop: found.stop, inv: found.stop },
    overlay: { levels: [{ price: found.stop, role: 'invalid', fromTs: ts, labelKey: 'STRAT_OV_INVALID' }], zones: [], lines, marker: { ts, dir } },
  };
}

export const EMA_STACK: StrategyDef = {
  id: 'ema_stack',
  nameKey: 'STRAT_EMASTACK_NAME',
  descKey: 'STRAT_EMASTACK_DESC',
  reasonBuyKey: 'STRAT_EMASTACK_BUY',
  reasonSellKey: 'STRAT_EMASTACK_SELL',
  reasonWaitKey: 'STRAT_EMASTACK_WAIT',
  reasonKeyFor: (r, lastDir) => (r.params.pullback === true ? (r.verdict === 'buy' ? 'STRAT_EMASTACK_BUY_PULLBACK' : r.verdict === 'sell' ? 'STRAT_EMASTACK_SELL_PULLBACK' : null)
    /* THE WAIT SAYS WHAT IS TRUE BESIDE THE LAST SIGNAL (PM 2026-12-28), with no time of its own (the last-signal line carries the one time): the order
       still matching the last signal says "still"; an order against it, or with none, names what the next signal needs. */
    : r.verdict === 'wait' ? (r.params.order === 0 ? 'STRAT_EMASTACK_WAIT_MIXED'
      : r.params.order === -1 ? (lastDir === 'short' ? 'STRAT_EMASTACK_STILL_BEAR' : 'STRAT_EMASTACK_WAIT_BEAR')
      : r.params.order === 1 ? (lastDir === 'long' ? 'STRAT_EMASTACK_STILL_BULL' : 'STRAT_EMASTACK_WAIT_BULL')
      : null)
    : null),
  minCandles: MIN_CANDLES,
  candleLimit: CANDLE_LIMIT,
  chips: [],
  lineOnlyPeriods: [20, 50, 100, 200],
  logTfs: ['15m', '1h', '4h'],
  detect: detectEmaStack,
};
