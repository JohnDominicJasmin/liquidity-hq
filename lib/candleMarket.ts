/* ONE MARKET PER COIN FOR EVERY CANDLE READER (row 366): the chart's history and live candle, its Buy / Sell marks and the strategy card,
   the strategies on the server, the signal log, the alerts and their preview, and the AI read's candles all take their venue order from here,
   so the same closed candle is the same candle everywhere.

   THE MARKET IS THE PERPETUAL, for every coin: Binance futures, then Bybit linear, then OKX swap; a coin Binance does not list reads Bybit
   linear, then OKX swap. Spot was considered and left: on many of our coins the spot market has long runs of candles with no trade at all on
   the short timeframes, so the chart turns into dashes and the ATR-based rules (the 0.3 ATR gap, the 4 ATR chase limit) lose their meaning
   there. The perpetual is also the market of the liquidation levels, the funding and the open interest shown beside the chart.

   The market comes from the fixed coin list (lib/coins.ts), never from which request happened to answer; a fallback answer says its own venue. */
import { BINANCE_SYMS, BYBIT_SYMS, OKX_SYMS, coinRow } from './coins.ts';

export type CandleVenue = 'binance-futures' | 'bybit' | 'okx';

/** The venues to ask, in order, for this coin's candles. */
export function candleVenues(coin: string): readonly CandleVenue[] {
  return venueSymbol(coin, 'binance-futures') ? ['binance-futures', 'bybit', 'okx'] : ['bybit', 'okx'];
}

/** The symbol of `coin` on `venue`, or undefined when the venue does not list it. A coin outside the curated list takes its universe row. */
export function venueSymbol(coin: string, venue: CandleVenue): string | undefined {
  const universe = BINANCE_SYMS[coin] || BYBIT_SYMS[coin] ? undefined : coinRow(coin);
  if (venue === 'binance-futures') return BINANCE_SYMS[coin] ?? universe?.binance ?? undefined;
  if (venue === 'bybit') return BYBIT_SYMS[coin] ?? universe?.bybit ?? undefined;
  return OKX_SYMS[coin];
}
