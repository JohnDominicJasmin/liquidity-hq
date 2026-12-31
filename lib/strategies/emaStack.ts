import { emaArr, smaArr, atrArr, type OHLCV } from '../strategyCore.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyOverlay, type StrategyResult } from './types.ts';
import type { LabelKey } from '../labelKeys.ts';

/* EMA 9 / 20 / 50 / 100 + MA 200 (owner via PM, 31 Dec 2026: one set of lines on every timeframe, see emaStackLines). Two ways to signal, closed candles
 * only; a Sell mirrors a Buy. ATR = ATR(14). On every timeframe but 4h the signal reads EMA 20, 50 and 100 and the MA 200 (the 200 SIMPLE average, the
 * line the chart draws; it was an EMA 200 until 31 Dec 2026, so a signal never reads a line that is not drawn); the EMA 9 is drawn only.
 *  PULLBACK (checked first): the trend is EMA 20 above EMA 50 with the close above EMA 100 and the MA 200. It is ARMED once the trend has held 5+ candles in a
 *    row and a close is at least 1 ATR above the EMA 20. A TOUCH is an armed candle whose low reaches the EMA 20. Within 6 candles of the touch, a close
 *    above the EMA 20 and above the previous candle's high, with the trend still true, is the signal, if it is at most 2 ATR above the EMA 20. The EMA 20
 *    crossing back under the EMA 50 resets it; after such a close (shown or too far) or 6 candles without one, it must arm again.
 *    Stop: the lowest low since the touch, or the EMA 50 if that is lower.
 *  BREAK: the first close above EMA 20, 50, 100 and the MA 200 after 10 candles in a row that did not close above all four, with the EMA 20 higher than 3
 *    candles before and the close at most 1 ATR above the highest of the four. Stop: the lowest low of the last 6 candles.
 *  The signal is on the last closed candle. The EMAs are SMA-seeded (lib/strategyCore.ts emaArr) on the reader's 1,000 candles.
 *  params.lineSet = 2 marks a reading made with this set of lines (both rules), so the fire log tells signals before and after 31 Dec 2026 apart.
 *  Signals, not predictions: this says how price sits against the averages, not where it goes next.
 *
 *  ON 4h ONLY, ANOTHER RULE (owner via PM, row 296, 30 Dec 2026; kept on 31 Dec): the signal reads EMA 9, 20 and 100; the EMA 50 and the MA 200 are drawn only.
 *    PULLBACK: the trend is EMA 20 above EMA 100 with the close above EMA 100. Armed, touch, the 6-candle wait and the 2 ATR limit as above, the pulled-back
 *      line being the EMA 20. Stop: the lowest low since the touch, or the EMA 100 if that is lower.
 *    BREAK: the first close beyond EMA 9, 20 and 100 after 10 candles in a row that were not, with the EMA 9 higher than 3 candles before and the close at
 *      most 1 ATR beyond the furthest of the three. Stop: the lowest low of the last 6 candles.
 *    The EMA 50 and the MA 200 are drawn, never a condition. The target is 3 times the stop distance (params.targetR, read by shared.ts withPositionBox).
 *    params.rule4h marks a reading made by this rule, so the texts and the fire log tell the two rules apart. */
export const MIN_CANDLES = 601;
/* THE LINES THIS STRATEGY DRAWS, PER TIMEFRAME (owner via PM, 31 Dec 2026): one table, so a timeframe can get its own set in one place. Today every
   timeframe draws the same set: EMA 9, 20, 50 and 100 and the 200 SIMPLE average (MA 200). Which of them the signal reads is the rule's business
   (see the header); the others are drawn for the picture of the trend. */
export interface EmaStackLine { readonly n: number; readonly ma: boolean }
const LINES_ALL: readonly EmaStackLine[] = [{ n: 9, ma: false }, { n: 20, ma: false }, { n: 50, ma: false }, { n: 100, ma: false }, { n: 200, ma: true }];
const LINES_BY_TF: Readonly<Record<string, readonly EmaStackLine[]>> = { '1h': [{ n: 9, ma: false }, { n: 20, ma: false }, { n: 50, ma: false }, { n: 100, ma: false }, { n: 200, ma: false }] };
/** The lines drawn on a timeframe (the same set on every one today). */
export function emaStackLines(tf?: string | null): readonly EmaStackLine[] { return (tf ? LINES_BY_TF[tf] : undefined) ?? LINES_ALL; }
/** The EMA lengths of a timeframe's set: while the EMA stack is picked, the chart's EMA ribbon draws only these of its own lengths (CC fault 3); the
 *  saved lengths are not changed, and with no strategy picked the ribbon is untouched. */
export function emaStackRibbonLengths(tf?: string | null): readonly number[] { return emaStackLines(tf).filter(l => !l.ma).map(l => l.n); }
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
/* `tag` is the pulled-back line and `slow` the line it must stay beyond (EMA 20 and 50 on 15m / 1h; EMA 20 and 100 on 4h); `filt` are the lines the close
   must be beyond (EMA 100 and 200; on 4h the EMA 100 only). */
function pullbackAt(c: readonly OHLCV[], cl: number[], e20: number[], e50: number[], filt: readonly number[][], a: number[], d: Dir, far?: { v: boolean }): { stop: number } | null {
  const n = c.length;
  let held = 0, armed = false, touch = -1, hit: { stop: number } | null = null;
  for (let i = SCAN_FROM - LEAD_IN; i < n; i++) {
    const C = d * cl[i], E20 = d * e20[i], E50 = d * e50[i];
    const L = d === 1 ? c[i].low : -c[i].high;
    const trend = E20 > E50 && filt.every(e => C > d * e[i]);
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
  if (ctx?.tf === '4h') return detectEmaStack4h(candles);
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const closes = candles.map(c => c.close);
  const e20 = emaArr(closes, 20), e50 = emaArr(closes, 50), e100 = emaArr(closes, 100), ma200 = smaArr(closes, 200);
  const a = atrArr(candles as OHLCV[], 14);
  /* The timeframe's set of lines (emaStackLines), drawn whatever the verdict (owner, 2026-12-10; one set, 31 Dec 2026). */
  const lines = drawnLines(candles, closes, ctx?.tf);
  const k = n - 1;
  /* PM's reference (quiet/pic-alt.mts): the pullback rule first, then the break; of the two directions the later one checked (Sell) stands if both fire. */
  let found: { d: Dir; stop: number; pullback: boolean } | null = null;
  const far = { v: false };
  for (const d of [1, -1] as const) { const p = pullbackAt(candles, closes, e20, e50, [e100, ma200], a, d, far); if (p) found = { d, stop: p.stop, pullback: true }; }
  if (!found) for (const d of [1, -1] as const) { const b = breakAt(candles, closes, [e20, e50, e100, ma200], a, d, far); if (b) found = { d, stop: b.stop, pullback: false }; }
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
    /* `chased` (no call at all, and a rule was refused only by its distance limit): the wait reads "Signal skipped: the price had already moved too far",
       the same line S/R flip and FVG give (lib/strategies/chaseGate.ts reasonKeyFor). Text only: no call, stop or target changes. */
    return { ...WAIT, params: { lineSet: 2, order, ...(orderSince != null ? { orderSince } : {}), ...(!found && far.v ? { chased: true } : {}) }, overlay: { levels: [], zones: [], lines, marker: null } };
  }
  const dir = found.d === 1 ? 'long' : 'short';
  const ts = candles[k].time;
  return {
    verdict: found.d === 1 ? 'buy' : 'sell', signalTimestamp: ts, signalDir: dir,
    /* ema200 carries the MA 200's value ONLY so a label row still holding the old text ({ema200}, kept up to 10 minutes by lib/labelsServer.ts after the
       deploy) finds a number until 20261231p arrives. No text, line, wait or rule reads it. Remove with the next release. */
    params: { lineSet: 2, pullback: found.pullback, tag: 20, ema20: e20[k], ema50: e50[k], ema100: e100[k], ma200: ma200[k], stop: found.stop, inv: found.stop },
    overlay: { levels: [{ price: found.stop, role: 'invalid', fromTs: ts, labelKey: 'STRAT_OV_INVALID' }], zones: [], lines, marker: { ts, dir } },
  };
}

/** The 4h rule (see the header): EMA 9, 20, 100; the EMA 50 and the MA 200 drawn only. Same output shape as the other timeframes, with params.rule4h set. */
function detectEmaStack4h(candles: readonly OHLCV[]): StrategyResult {
  const n = candles.length;
  if (n < MIN_CANDLES) return WAIT;
  const closes = candles.map(c => c.close);
  const e9 = emaArr(closes, 9), e20 = emaArr(closes, 20), e100 = emaArr(closes, 100), ma200 = smaArr(closes, 200);
  const a = atrArr(candles as OHLCV[], 14);
  const lines = drawnLines(candles, closes, '4h');
  const k = n - 1;
  let found: { d: Dir; stop: number; pullback: boolean } | null = null;
  const far = { v: false };
  for (const d of [1, -1] as const) { const p = pullbackAt(candles, closes, e20, e100, [e100], a, d, far); if (p) found = { d, stop: p.stop, pullback: true }; }
  if (!found) for (const d of [1, -1] as const) { const b = breakAt(candles, closes, [e9, e20, e100], a, d, far); if (b) found = { d, stop: b.stop, pullback: false }; }
  if (!found || !Number.isFinite(found.stop)) {
    /* order on 4h: 1 = the EMA 20 and the close above the EMA 100, -1 = both below, 0 = they do not agree */
    const ord = (i: number): 1 | -1 | 0 => {
      if (![e20[i], e100[i], closes[i]].every(Number.isFinite)) return 0;
      return e20[i] > e100[i] && closes[i] > e100[i] ? 1 : e20[i] < e100[i] && closes[i] < e100[i] ? -1 : 0;
    };
    const order = ord(k);
    let first = 0;
    while (first < n && ![e20[first], e100[first]].every(Number.isFinite)) first++;
    let j = k;
    if (order !== 0) while (j > first && ord(j - 1) === order) j--;
    const orderSince = order !== 0 && j > first ? candles[j].time : null;
    return { ...WAIT, params: { rule4h: true, lineSet: 2, order, ...(orderSince != null ? { orderSince } : {}), ...(!found && far.v ? { chased: true } : {}) }, overlay: { levels: [], zones: [], lines, marker: null } };
  }
  const dir = found.d === 1 ? 'long' : 'short';
  const ts = candles[k].time;
  return {
    verdict: found.d === 1 ? 'buy' : 'sell', signalTimestamp: ts, signalDir: dir,
    params: { rule4h: true, lineSet: 2, targetR: 3, pullback: found.pullback, tag: 20, ema9: e9[k], ema20: e20[k], ema100: e100[k], ma200: ma200[k], stop: found.stop, inv: found.stop },
    overlay: { levels: [{ price: found.stop, role: 'invalid', fromTs: ts, labelKey: 'STRAT_OV_INVALID' }], zones: [], lines, marker: { ts, dir } },
  };
}

/* The reason keys of the 4h rule, by the default key they stand in for (texts only; 15m and 1h keep theirs). */
const KEYS_4H: Readonly<Record<string, LabelKey>> = {
  STRAT_EMASTACK_BUY: 'STRAT_EMASTACK_BUY_4H', STRAT_EMASTACK_SELL: 'STRAT_EMASTACK_SELL_4H', STRAT_EMASTACK_WAIT: 'STRAT_EMASTACK_WAIT_4H',
  STRAT_EMASTACK_BUY_PULLBACK: 'STRAT_EMASTACK_BUY_PULLBACK_4H', STRAT_EMASTACK_SELL_PULLBACK: 'STRAT_EMASTACK_SELL_PULLBACK_4H',
  STRAT_EMASTACK_WAIT_MIXED: 'STRAT_EMASTACK_WAIT_MIXED_4H', STRAT_EMASTACK_WAIT_BULL: 'STRAT_EMASTACK_WAIT_BULL_4H', STRAT_EMASTACK_WAIT_BEAR: 'STRAT_EMASTACK_WAIT_BEAR_4H',
  STRAT_EMASTACK_STILL_BULL: 'STRAT_EMASTACK_STILL_BULL_4H', STRAT_EMASTACK_STILL_BEAR: 'STRAT_EMASTACK_STILL_BEAR_4H',
};

/** The 15m / 1h reason key (unchanged), or null for the default key. */
function reasonKey(r: StrategyResult, lastDir?: 'long' | 'short' | null): LabelKey | null {
  return r.params.pullback === true ? (r.verdict === 'buy' ? 'STRAT_EMASTACK_BUY_PULLBACK' : r.verdict === 'sell' ? 'STRAT_EMASTACK_SELL_PULLBACK' : null)
    /* THE WAIT SAYS WHAT IS TRUE BESIDE THE LAST SIGNAL (PM 2026-12-28), with no time of its own (the last-signal line carries the one time): the order
       still matching the last signal says "still"; an order against it, or with none, names what the next signal needs. */
    : r.verdict === 'wait' ? (r.params.order === 0 ? 'STRAT_EMASTACK_WAIT_MIXED'
      : r.params.order === -1 ? (lastDir === 'short' ? 'STRAT_EMASTACK_STILL_BEAR' : 'STRAT_EMASTACK_WAIT_BEAR')
      : r.params.order === 1 ? (lastDir === 'long' ? 'STRAT_EMASTACK_STILL_BULL' : 'STRAT_EMASTACK_WAIT_BULL')
      : null)
    : null;
}

export const EMA_STACK: StrategyDef = {
  id: 'ema_stack',
  nameKey: 'STRAT_EMASTACK_NAME',
  descKey: 'STRAT_EMASTACK_DESC',
  reasonBuyKey: 'STRAT_EMASTACK_BUY',
  reasonSellKey: 'STRAT_EMASTACK_SELL',
  reasonWaitKey: 'STRAT_EMASTACK_WAIT',
  /* On 4h (params.rule4h) every key, the default ones included, is the 4h text: a reading of the other rule never reaches the 4h keys, nor the reverse. */
  reasonKeyFor: (r, lastDir) => {
    const k = reasonKey(r, lastDir);
    if (r.params.rule4h !== true) return k;
    const base = k ?? (r.verdict === 'buy' ? 'STRAT_EMASTACK_BUY' : r.verdict === 'sell' ? 'STRAT_EMASTACK_SELL' : 'STRAT_EMASTACK_WAIT');
    return KEYS_4H[base] ?? null;
  },
  /* One name on every timeframe (owner via PM, 31 Dec 2026); on 4h only the description and the menu tip differ, because the 4h signal reads other lines. */
  tfKeys: { '4h': { descKey: 'STRAT_EMASTACK_DESC_4H', tipKey: 'STRAT_TIP_EMASTACK_4H' } },
  minCandles: MIN_CANDLES,
  candleLimit: CANDLE_LIMIT,
  chips: [],
  lineOnlyPeriods: [20, 50, 100, 200],
  lineOnlyMa: emaStackLines().filter(l => l.ma).map(l => l.n),
  logTfs: ['15m', '1h', '4h'],
  detect: detectEmaStack,
};
