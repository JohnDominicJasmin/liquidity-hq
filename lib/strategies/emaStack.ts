import { emaArr, smaArr, atrArr, emaFastSignalAt, emaStrictSignalAt, type OHLCV } from '../strategyCore.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';
import type { LabelKey } from '../labelKeys.ts';

/* EMA 9 / 20 / 50 / 100 + MA 200 (owner via PM, 31 Dec 2026: one set of lines on every timeframe, see emaStackLines). ONE RULE ON EVERY TIMEFRAME, AND
 * THE SAME AS THE RIBBON'S (row 364, PM 1 Jan 2027): lib/strategyCore.ts emaFastSignalAt, so the same closed candle gives the same signal on the ribbon
 * and on this strategy. A Buy: a close above the EMA 9 and the EMA 20, the EMA 9 higher than 2 candles before, and the EMA 9 or the close at least
 * RIBBON_MIN_GAP_ATR ATR(14) above the EMA 20; a Sell the mirror. The EMA 50, EMA 100 and MA 200 are drawn: they show the larger trend and do not decide.
 *  A Buy after a run of more than RIBBON_CHASE_LIMIT_ATR from the 12-candle low is skipped by the chase gate (lib/strategies/chaseGate.ts), the ribbon's
 *    limit; a skipped close is not counted as given (lib/strategyAlternate.ts), so the next close within the limit can be the signal.
 *  A Buy is shown only after a Sell (or none), a Sell the mirror. Stop: the lowest low of the last 6 candles (a Sell: the highest high). On 4h the target
 *    stays 3 times the stop distance (params.targetR, row 296). What is the strategy's own: its five lines and its call box.
 *  params.lineSet = 3 marks a reading made with this rule, so the fire log tells it apart from the earlier ones.
 *  Signals, not predictions: this says how price sits against the averages, not where it goes next. */
/* The rule reads the EMA 9 and 20 (the EMA 50 is drawn), so 60 candles are enough and 1W and 1M get signals (1M has about 90 candles per coin); a line
   without enough candles is simply not drawn. */
export const MIN_CANDLES = 60;
/* THE LINES THIS STRATEGY DRAWS, PER TIMEFRAME (owner via PM, 31 Dec 2026): one table, so a timeframe can get its own set in one place. Today every
   timeframe draws the same set: EMA 9, 20, 50 and 100 and the 200 SIMPLE average (MA 200). Which of them the signal reads is the rule's business
   (see the header); the others are drawn for the picture of the trend. */
export interface EmaStackLine { readonly n: number; readonly ma: boolean }
const LINES_ALL: readonly EmaStackLine[] = [{ n: 9, ma: false }, { n: 20, ma: false }, { n: 50, ma: false }, { n: 100, ma: false }, { n: 200, ma: true }];
const LINES_BY_TF: Readonly<Record<string, readonly EmaStackLine[]>> = {};
/** The lines drawn on a timeframe (the same set on every one today). */
export function emaStackLines(tf?: string | null): readonly EmaStackLine[] { return (tf ? LINES_BY_TF[tf] : undefined) ?? LINES_ALL; }
/** The EMA lengths of a timeframe's set: while the EMA stack is picked, the chart's EMA ribbon draws only these of its own lengths (CC fault 3); the
 *  saved lengths are not changed, and with no strategy picked the ribbon is untouched. */
export function emaStackRibbonLengths(tf?: string | null): readonly number[] { return emaStackLines(tf).filter(l => !l.ma).map(l => l.n); }
export const CANDLE_LIMIT = 1000;
const EMA_BARS = 120; // how many of the latest bars each drawn EMA line covers

type Dir = 1 | -1;

/** The signal on the last candle for direction d, with its stop; null when none. The ribbon's rule: its fast one (emaFastSignalAt), or with the reader's
 *  stricter-signals switch on its strict one (emaStrictSignalAt, row 388), so the switch gives the same marks on the ribbon and on this strategy. */
function signalAt(c: readonly OHLCV[], cl: number[], e9: number[], e20: number[], e50: number[], a: number[], d: Dir, strict: boolean): { stop: number } | null {
  const k = c.length - 1;
  if (!(strict ? emaStrictSignalAt(cl, e9, e20, e50, k, d) : emaFastSignalAt(cl, e9, e20, a, k, d))) return null;
  let ext = Infinity;
  for (let j = Math.max(0, k - 5); j <= k; j++) ext = Math.min(ext, d === 1 ? c[j].low : -c[j].high);
  return { stop: d * ext };
}

/** The drawn lines of a timeframe's set (emaStackLines), the last EMA_BARS of each, labelled at their right end, whatever the verdict. */
function drawnLines(candles: readonly OHLCV[], closes: number[], tf: string | null | undefined): StrategyOverlay['lines'] {
  const n = candles.length;
  return emaStackLines(tf).map(({ n: period, ma }) => {
    const arr = ma ? smaArr(closes, period) : emaArr(closes, period);
    return {
      points: candles.slice(-EMA_BARS).map((c, k, w) => ({ ts: c.time, price: arr[n - w.length + k] })).filter(p => Number.isFinite(p.price)),
      role: 'ref' as const, labelKey: ma ? 'STRAT_OV_MA' as const : 'STRAT_OV_EMA' as const, labelParams: { n: String(period) },
    };
  });
}

export function detectEmaStack(candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const closes = candles.map(c => c.close);
  const e9 = emaArr(closes, 9), e20 = emaArr(closes, 20), e50 = emaArr(closes, 50), e100 = emaArr(closes, 100), ma200 = smaArr(closes, 200);
  const a = atrArr(candles as OHLCV[], 14);
  /* The timeframe's set of lines (emaStackLines), drawn whatever the verdict (owner, 2026-12-10; one set, 31 Dec 2026). */
  const lines = drawnLines(candles, closes, ctx?.tf);
  const k = n - 1;
  /* of the two directions the later one checked (Sell) stands if both fire (they cannot both: the close is above or below the EMA 20) */
  let found: { d: Dir; stop: number } | null = null;
  const strict = ctx?.strict === true;   // row 388: the reader's stricter-signals switch; params.strict = 1 marks the reading, so its texts name the strict rule
  for (const d of [1, -1] as const) { const b = signalAt(candles, closes, e9, e20, e50, a, d, strict); if (b) found = { d, stop: b.stop }; }
  if (!found || !Number.isFinite(found.stop)) {
    /* THE WAIT SAYS WHICH IS TRUE NOW (PM 2026-12-28: "EMAs mixed, or the stack formed too long ago" while the four lines stood in clean bearish order):
       the four in bullish order (EMA 20 > 50 > 100 > MA 200) or bearish order (the reverse) on the last candle, and the candle that order began on, read back
       while it holds; otherwise mixed. An order that began before the four EMAs exist on these candles gives no time (the plain wait text). Text only:
       the call is not touched. */
    /* order: 1 = bullish (EMA 20 > 50 > 100 > MA 200), -1 = bearish (the reverse), 0 = mixed (params hold numbers and booleans only) */
    const ord = (i: number): 1 | -1 | 0 => {
      const v = [e20[i], e50[i], e100[i], ma200[i]];
      if (!v.every(Number.isFinite)) return 0;
      return v[0] > v[1] && v[1] > v[2] && v[2] > v[3] ? 1 : v[0] < v[1] && v[1] < v[2] && v[2] < v[3] ? -1 : 0;
    };
    const order = ord(k);
    /* the first candle on which all four lines exist: a run that reaches it began at an unknown moment, so it gets no time (QA, 28 Dec) */
    let first = 0;
    while (first < n && ![e20[first], e50[first], e100[first], ma200[first]].every(Number.isFinite)) first++;
    let j = k;
    if (order !== 0) while (j > first && ord(j - 1) === order) j--;
    const orderSince = order !== 0 && j > first ? candles[j].time : null;
    return { ...WAIT, params: { lineSet: 3, order, ...(orderSince != null ? { orderSince } : {}), ...(strict ? { strict: 1 } : {}) }, overlay: { levels: [], zones: [], lines, marker: null } };
  }
  const dir = found.d === 1 ? 'long' : 'short';
  const ts = candles[k].time;
  return {
    verdict: found.d === 1 ? 'buy' : 'sell', signalTimestamp: ts, signalDir: dir,
    params: { lineSet: 3, ema9: e9[k], ema20: e20[k], ema50: e50[k], ema100: e100[k], ma200: ma200[k], stop: found.stop, inv: found.stop, ...(ctx?.tf === '4h' ? { targetR: 3 } : {}), ...(strict ? { strict: 1 } : {}) },
    overlay: { levels: [{ price: found.stop, role: 'invalid', fromTs: ts, labelKey: 'STRAT_OV_INVALID' }], zones: [], lines, marker: { ts, dir } },
  };
}

/** The reason key for a reading, or null for the default key. */
function reasonKey(r: StrategyResult, lastDir?: 'long' | 'short' | null): LabelKey | null {
  /* ROW 388: a reading made with the stricter-signals switch names the strict rule (a text must name the rule that is used, PM 2 Jan 2027) */
  if (r.params.strict === 1) {
    return r.verdict === 'buy' ? 'STRAT_EMASTACK_BUY_STRICT' : r.verdict === 'sell' ? 'STRAT_EMASTACK_SELL_STRICT'
      : r.params.order === 0 ? 'STRAT_EMASTACK_WAIT_MIXED'
      : r.params.order === -1 ? (lastDir === 'short' ? 'STRAT_EMASTACK_STILL_BEAR' : 'STRAT_EMASTACK_WAIT_BEAR_STRICT')
      : r.params.order === 1 ? (lastDir === 'long' ? 'STRAT_EMASTACK_STILL_BULL' : 'STRAT_EMASTACK_WAIT_BULL_STRICT')
      : 'STRAT_EMASTACK_WAIT_STRICT';
  }
  /* THE WAIT SAYS WHAT IS TRUE BESIDE THE LAST SIGNAL (PM 2026-12-28), with no time of its own (the last-signal line carries the one time): the order
       still matching the last signal says "still"; an order against it, or with none, names what the next signal needs. */
  return r.verdict === 'wait' ? (r.params.order === 0 ? 'STRAT_EMASTACK_WAIT_MIXED'
      : r.params.order === -1 ? (lastDir === 'short' ? 'STRAT_EMASTACK_STILL_BEAR' : 'STRAT_EMASTACK_WAIT_BEAR')
      : r.params.order === 1 ? (lastDir === 'long' ? 'STRAT_EMASTACK_STILL_BULL' : 'STRAT_EMASTACK_WAIT_BULL')
      : null)
    : null;
}

export const EMA_STACK: StrategyDef = {
  id: 'ema_stack',
  followsStrictSwitch: true,   // row 388: the stricter-signals switch rules this strategy as it rules the ribbon
  nameKey: 'STRAT_EMASTACK_NAME',
  descKey: 'STRAT_EMASTACK_DESC',
  reasonBuyKey: 'STRAT_EMASTACK_BUY',
  reasonSellKey: 'STRAT_EMASTACK_SELL',
  reasonWaitKey: 'STRAT_EMASTACK_WAIT',
  /* One rule, one set of texts on every timeframe (row 364); the 4h keys are no longer read. */
  reasonKeyFor: (r, lastDir) => reasonKey(r, lastDir),
  minCandles: MIN_CANDLES,
  candleLimit: CANDLE_LIMIT,
  chips: [],
  lineOnlyPeriods: emaStackLines().map(l => l.n),
  lineOnlyMa: emaStackLines().filter(l => l.ma).map(l => l.n),
  callOnLongTf: true,   // row 368: the rule reads the EMA 9, the EMA 20 and the ATR only
  logTfs: ['15m', '1h', '4h'],
  detect: detectEmaStack,
};
