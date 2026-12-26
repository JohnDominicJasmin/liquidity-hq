/* ONE CVD, ONE RULE, EVERYWHERE (row 225, PM 2026-12-26).

   The site's "CVD" used to be the net of the LAST 200 TRADES - about a minute of trading on BTC - compared over five browser polls with a
   0.3% price gate, and Telegram's check paired SPOT hourly candles with FUTURES taker volume over a different hour. Three numbers called
   the same thing, none of them the hour they were read as. Now there are two named readings, both from the same 15-minute candles of ONE
   venue per read (Binance futures, or Binance spot when futures cannot be reached), so price and volume always cover the same minutes:

   - THE HOURLY DIVERGENCE: the last 4 CLOSED candles. Price from the first open to the last close against the hour's net taker volume
     (taker buys minus taker sells, in quote currency). Bearish when the hour is up at least 1.5% while takers sold on balance; bullish the
     mirror. Every CVD chip, score, sound and the Telegram CVD alert read this.
   - SELLERS INTO STRENGTH: the last 48 closed candles (12 hours). Price up at least 1% while takers sold on balance. Only the distribution
     pattern reads it, on the site and in the Telegram distribution alert.

   UNKNOWN IS UNKNOWN: a candle without a taker split (Bybit's candles have none; the converted rows carry '') or a window that is not
   complete gives null, never a zero or "no divergence". The health grade counts a null CVD as unread (lib/marketStore.ts headroom). */

import { BINANCE_SYMS } from './coins.ts';
import { fmtUsdCompactBody } from './fmtUsdCompact.ts';

/** WHETHER A COIN CAN HAVE A CVD AT ALL (PM 2026-12-26): only a coin with a Binance symbol has candles with a taker split. A coin without one
 *  (today PEPE, BONK and XAU; Binance lists the first two only as 1000-unit contracts) shows "unavailable" and is never counted as missing it. Decided by the coin, never by what the last
 *  read returned: a Binance coin whose read failed, or came through the Bybit fallback, is still missing it and stays partial. */
export function cvdSourceExists(coin: string): boolean {
  return BINANCE_SYMS[coin] !== undefined;
}

export const CVD_HOUR_CANDLES = 4;          // 4 x 15 min = the last closed hour
export const CVD_HOUR_THRESHOLD_PCT = 1.5;
export const SELLERS_WINDOW_CANDLES = 48;   // 48 x 15 min = the last closed 12 hours
export const SELLERS_THRESHOLD_PCT = 1;

/** A Binance-shaped kline row: [openTime, open, high, low, close, volume, closeTime, quoteVolume, trades, takerBuyBase, takerBuyQuote, ...]. */
type KlineRow = ArrayLike<unknown>;

export interface TakerWindow {
  /** Taker buys minus taker sells over the window, in quote currency (USD for a USDT pair). */
  net: number;
  /** Price change over the window, first open to last close, in percent. */
  pricePct: number;
}

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/** The window of the last `n` CLOSED candles. `rows` is oldest first and its newest row is the one still forming, so it is left out.
 *  Null when there are not enough rows or any row in the window lacks a price or a taker split. */
export function takerWindow(rows: readonly KlineRow[] | null | undefined, n: number): TakerWindow | null {
  if (!Array.isArray(rows) || rows.length < n + 1) return null;
  const win = rows.slice(-n - 1, -1);
  let net = 0;
  for (const k of win) {
    const quote = num(k[7]), takerBuy = num(k[10]);
    if (!Number.isFinite(quote) || !Number.isFinite(takerBuy)) return null;
    net += 2 * takerBuy - quote;
  }
  const open = num(win[0][1]), close = num(win[win.length - 1][4]);
  if (!(open > 0) || !Number.isFinite(close)) return null;
  return { net, pricePct: (close / open - 1) * 100 };
}

/** The hourly divergence of a window: 'bearish' (price up >= 1.5%, takers net selling), 'bullish' (down >= 1.5%, net buying), else null. */
export function hourDivergence(w: TakerWindow): 'bullish' | 'bearish' | null {
  if (w.pricePct >= CVD_HOUR_THRESHOLD_PCT && w.net < 0) return 'bearish';
  if (w.pricePct <= -CVD_HOUR_THRESHOLD_PCT && w.net > 0) return 'bullish';
  return null;
}

/** Sellers into strength over a window: price up >= 1% while takers net selling. */
export function sellersIntoStrength(w: TakerWindow): boolean {
  return w.pricePct >= SELLERS_THRESHOLD_PCT && w.net < 0;
}

/** The hour's net taker volume for the AI text and the chat: compact dollars with a sign, "-$52.3M", "+$840K" (quote volume is USD for a USDT pair). */
export function cvdUsdText(net: number): string {
  if (!Number.isFinite(net)) return '-';
  return (net >= 0 ? '+' : '-') + '$' + fmtUsdCompactBody(Math.abs(net), { b: 2, m: 1, k: 1 });
}

/** The hourly divergence in words for the AI, stating the rule; '-' when the hour was not read, 'None' when it was read and showed none. */
export function cvdDivergenceText(div: 'bullish' | 'bearish' | null | undefined, cvdKnown: boolean): string {
  if (div === 'bullish') return `BULLISH DIVERGENCE - price down ${CVD_HOUR_THRESHOLD_PCT}% or more over the last closed hour while takers were net buyers`;
  if (div === 'bearish') return `BEARISH DIVERGENCE - price up ${CVD_HOUR_THRESHOLD_PCT}% or more over the last closed hour while takers were net sellers`;
  return cvdKnown ? 'None' : '-';
}

export interface CvdReadings {
  /** The last closed hour's net taker volume (quote currency); null = unknown. */
  cvd: number | null;
  /** The hourly divergence; null when there is none OR it is unknown (read `cvd` to tell the two apart). */
  cvdDivergence: 'bullish' | 'bearish' | null;
  /** Sellers into strength over the last closed 12 hours; null = unknown. */
  sellers12h: boolean | null;
}

/** Both readings from one series of 15-minute candles (oldest first, newest still forming). */
export function cvdReadings(rows: readonly KlineRow[] | null | undefined): CvdReadings {
  const hour = takerWindow(rows, CVD_HOUR_CANDLES);
  const half = takerWindow(rows, SELLERS_WINDOW_CANDLES);
  return {
    cvd: hour ? hour.net : null,
    cvdDivergence: hour ? hourDivergence(hour) : null,
    sellers12h: half ? sellersIntoStrength(half) : null,
  };
}
