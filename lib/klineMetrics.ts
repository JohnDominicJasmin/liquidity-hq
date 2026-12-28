import { computeRSI14 } from './rsi.ts';
import { detectPatterns } from './patterns.ts';
import { notEnoughMovement } from './deadSeries.ts';
import { cvdReadings } from './cvdRule.ts';

/* Everything MarketProvider used to derive from a coin's 15-minute candles,
 * lifted out verbatim so app/api/market/snapshot can compute it once on the
 * server instead of every visitor computing it in their own browser.
 *
 * Pure: klines in, numbers out. No fetching, no React, no store. That is the
 * whole reason it can live in both places without drifting - the previous
 * version of this problem (computeRSI14) was two copies of the same maths, and
 * a one-line difference there would have moved coins across the 30/70 badge
 * thresholds silently.
 *
 * Binance kline array indices, since they are otherwise unreadable:
 *   [1] open  [2] high  [3] low  [4] close
 *   [5] base volume     [7] quote volume     [9] taker buy base volume     [10] taker buy quote volume
 */

export interface KlineMetrics {
  volRatio: number;
  ma20: number;
  rsi14: number | null;
  poc: number;
  vah: number;
  val: number;
  vwap: number | null;
  takerBuyRatio: number | null;
  chartPattern: string | null;
  /** Row 225 (lib/cvdRule.ts): the last closed hour's net taker volume in quote currency, its divergence, and the 12-hour
   *  "sellers into strength" reading, all from these same candles. Null = unknown (a Bybit candle has no taker split). */
  cvd: number | null;
  cvdDivergence: 'bullish' | 'bearish' | null;
  sellers12h: boolean | null;
}

/** Volume-profile resolution. 60 buckets over the high-low range. */
const BUCKETS = 60;
/** Value area = the price band holding this share of traded volume. */
const VALUE_AREA_SHARE = 0.70;
/** Taker buy/sell window: 8 candles at 15m is about two hours. */
const TAKER_WINDOW = 8;
/** Pattern detection reads the most recent candles only. */
const PATTERN_WINDOW = 25;

/** Needs at least 15 closes for RSI14; fewer and the whole set is unreliable. */
export const MIN_KLINES = 15;

/** The newest this many klines feed every metric except RSI, exactly as before #1626 C (callers now fetch 121 so the RSI gets 120 closed). */
export const METRIC_WINDOW = 100;

export function computeKlineMetrics(allKlines: string[][]): KlineMetrics | null {
  if (!Array.isArray(allKlines) || allKlines.length < MIN_KLINES) return null;
  const klines = allKlines.length > METRIC_WINDOW ? allKlines.slice(-METRIC_WINDOW) : allKlines;

  const closes = klines.map(k => parseFloat(k[4]));
  const highs  = klines.map(k => parseFloat(k[2]));
  const lows   = klines.map(k => parseFloat(k[3]));
  const vols   = klines.map(k => parseFloat(k[7]));   // quote volume

  /* Volume ratio: the last CLOSED candle against the average of everything
     before it. Index -2, not -1, because the final candle is still forming and
     would always look low. */
  const current = vols[vols.length - 2];
  const avg = vols.slice(0, -1).reduce((a, b) => a + b, 0) / (vols.length - 1);

  const ma20Slice = closes.slice(-20);
  const ma20 = ma20Slice.reduce((a, b) => a + b, 0) / ma20Slice.length;

  // #1626 C: standard Wilder RSI on every CLOSED kline given (up to 120; the final one is still forming, the same reason volRatio reads -2).
  const rsi14 = computeRSI14(allKlines.slice(0, -1).map(k => parseFloat(k[4])));

  /* ── Volume profile: POC and value area ── */
  const allPrices = [...highs, ...lows];
  const minP = Math.min(...allPrices);
  const maxP = Math.max(...allPrices);
  const bSize = (maxP - minP) / BUCKETS;
  const buckets = new Array<number>(BUCKETS).fill(0);

  klines.forEach((_k, i) => {
    const h = highs[i], l = lows[i], v = vols[i];
    const lo = Math.max(0, Math.floor((l - minP) / bSize));
    const hi = Math.min(BUCKETS - 1, Math.floor((h - minP) / bSize));
    const span = Math.max(1, hi - lo + 1);
    for (let b = lo; b <= hi; b++) buckets[b] += v / span;
  });

  let maxVol = 0, pocBucket = 0;
  buckets.forEach((v, i) => { if (v > maxVol) { maxVol = v; pocBucket = i; } });
  const poc = minP + (pocBucket + 0.5) * bSize;

  /* Expand outward from the POC, always taking the heavier neighbour, until
     VALUE_AREA_SHARE of volume is inside. */
  const totalVol = buckets.reduce((a, b) => a + b, 0);
  let lo = pocBucket, hi = pocBucket, captured = buckets[pocBucket];
  while (captured < totalVol * VALUE_AREA_SHARE && (lo > 0 || hi < BUCKETS - 1)) {
    const addLo = lo > 0 ? buckets[lo - 1] : 0;
    const addHi = hi < BUCKETS - 1 ? buckets[hi + 1] : 0;
    if (addLo >= addHi && lo > 0) { lo--; captured += buckets[lo]; }
    else if (hi < BUCKETS - 1)    { hi++; captured += buckets[hi]; }
    else                           { lo--; captured += buckets[lo]; }
  }
  const val = minP + lo * bSize;
  const vah = minP + (hi + 1) * bSize;

  /* Taker buy/sell aggression over the recent window.
     >0.55 = buyers lifting offers, <0.45 = sellers hitting bids.

     #1236: k[9] (taker buy base volume) is a Binance-only field - Bybit's
     public kline endpoint has no equivalent breakdown, so a Bybit-sourced
     fallback candle array leaves it as '' rather than fabricate a number.
     `parseFloat('')` is NaN, and NaN propagating through the sum below would
     silently produce a NaN ratio - fine ONLY by the accident that
     `JSON.stringify` turns a NaN into `null`, which nothing here should
     depend on staying true. Checked explicitly instead: if any candle in the
     window lacks a parseable k[9], the ratio is unknowable for this window
     and this returns null on purpose, the same "absent beats a fabricated
     number" rule this file already applies to `vwap` and `takerBuyRatio`'s
     other branch. */
  const window = klines.slice(-TAKER_WINDOW);
  const hasTakerData = window.every(k => Number.isFinite(parseFloat(k[9])));
  let totalBuyVol = 0, totalBaseVol = 0;
  if (hasTakerData) {
    window.forEach(k => {
      totalBuyVol  += parseFloat(k[9]);
      totalBaseVol += parseFloat(k[5]);
    });
  }
  const takerBuyRatio = hasTakerData && totalBaseVol > 0 ? totalBuyVol / totalBaseVol : null;

  /* VWAP on BASE volume, not quote. Quote volume biases the average toward
     high-price candles and does not give a true VWAP. */
  let sumTPV = 0, sumVol = 0;
  klines.forEach((k, i) => {
    const tp = (highs[i] + lows[i] + closes[i]) / 3;
    const baseVol = parseFloat(k[5]);
    sumTPV += tp * baseVol;
    sumVol += baseVol;
  });
  const vwap = sumVol > 0 ? sumTPV / sumVol : null;

  /* CLOSED BARS ONLY (S7): the newest kline is still forming (RSI and the volume ratio above already leave it out). A Doji, Hammer or Engulfing judged on a candle that is seconds old flips on the next tick, and the Telegram
     alert sends the first pattern. The window is the PATTERN_WINDOW bars BEFORE the forming one. */
  const patternCandles = klines.slice(-PATTERN_WINDOW - 1, -1).map(k => ({
    o: parseFloat(k[1]), h: parseFloat(k[2]), l: parseFloat(k[3]), c: parseFloat(k[4]),
  }));
  // No pattern is named on a series that did not move (#1651): a stuck price would read as a tight consolidation.
  const dead = notEnoughMovement(allKlines.slice(0, -1).map(k => ({ close: parseFloat(k[4]), volume: parseFloat(k[5]) })));
  const patterns = dead ? [] : detectPatterns(patternCandles);

  return {
    volRatio: avg > 0 ? current / avg : 1,
    ma20, rsi14, poc, vah, val, vwap, takerBuyRatio,
    chartPattern: patterns.length > 0 ? patterns.join('; ') : null,
    // Every candle given (up to 121), not the 100-candle metric window: the 12-hour reading needs 48 closed ones.
    ...cvdReadings(allKlines),
  };
}

/* Bybit's kline row is `[start, open, high, low, close, volume, turnover]` -
 * 7 fields against Binance's 12, newest-first against Binance's oldest-first
 * (same asymmetry app/api/market/klines/route.ts's own comment documents,
 * confirmed there live). Reshaped into a Binance-shaped 12-field row so the
 * EXISTING computeKlineMetrics can consume it unmodified - only the fields
 * that function actually reads are populated:
 *   [1-4] OHLC, priceFactor-scaled (real price, unlike RSI)
 *   [5]   base volume, unconverted (a count of tokens, not a price)
 *   [7]   quote volume (turnover), unconverted - already USD-denominated
 *         regardless of what one "contract" means on either exchange
 *   [9]   taker buy base volume - Bybit's public kline has no such
 *         breakdown, left as '' rather than fabricated. lib/klineMetrics.ts
 *         treats a missing k[9] as "unknowable", not zero. */
export function bybitKlineToBinanceShape(body: unknown, priceFactor: number): string[][] | null {
  const list = (body as { result?: { list?: string[][] } })?.result?.list;
  if (!Array.isArray(list)) return null;
  const oldestFirst = [...list].reverse();
  return oldestFirst.map(row => {
    const [start, open, high, low, close, volume, turnover] = row;
    return [
      start,
      String(Number(open)  * priceFactor),
      String(Number(high)  * priceFactor),
      String(Number(low)   * priceFactor),
      String(Number(close) * priceFactor),
      volume, '', turnover, '', '',
    ];
  });
}
