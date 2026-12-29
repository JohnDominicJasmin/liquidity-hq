/* WHERE AN ALERT'S 24 h AND 48 h RESULT IS READ: THE SAME EXCHANGE AS ITS ENTRY (#1651, PM 2026-12-29).
 *
 * The result of a fired alert is the close at fired_at + 24 h / 48 h (lib/outcomePriceAt.ts). It used to be read from Binance spot, else Bybit linear,
 * for every alert, while the entry came from another market: the EMA signals and the strategies take the close of a candle from the shared candle
 * reader (lib/ribbonCandles.ts: Binance futures, then Bybit linear, then OKX), RSI and squeeze take the live Bybit price, whales the trade's own price.
 * A result read on another market than the entry adds that market's difference to every result. Now each alert type is read where its entry was read:
 *
 *   ema_signal_<tf>, strat_<id>_<tf>   the venue the row records in `source` first (the reader's own answer), then the reader's order
 *                                      (CANDLE_VENUE_ORDER); a row with no `source` takes the reader's order from the start
 *   rsi, squeeze                       Bybit spot for a coin with a Binance symbol (the symbol Bybit spot uses), Bybit linear for tao and for a coin
 *                                      with no Binance symbol: app/api/telegram/alert/route.ts bybitSpotOrLinear and its linear tickers. Keep in step.
 *   whales                             Bybit linear for a coin Bybit lists (every whale coin today, fet included), Binance futures for one it
 *                                      does not: checkWhales in the same route
 *   anything else (old rule keys)      Binance spot, then Bybit linear, as before
 *
 * RSI, squeeze and whales have one market only, as their entry does: if a coin loses its Bybit spot listing, its RSI and squeeze rows wait until the 40-day
 * limit of the resolver (MAX_PRICED_AGE_MS), so the job's health line is where that has to show.
 *
 * Only where to read changes. The target time (fired_at + 24 h / 48 h) and the price rule (lib/outcomePriceAt.ts closeAtOrBefore) do not. Pure: no network. */
import { CANDLE_VENUE_ORDER, type CandleVenue } from '@/lib/ribbonCandles';

export type ResultVenue = 'binance-futures' | 'bybit-linear' | 'okx' | 'bybit-spot' | 'binance-spot';

/** The candle reader's venue names, as written in `source`, and where a result for each is read. */
const FROM_CANDLE_VENUE: Record<CandleVenue, ResultVenue> = { 'binance-futures': 'binance-futures', bybit: 'bybit-linear', okx: 'okx' };

/** The candle reader's order, in result-venue names. */
export const READER_ORDER: readonly ResultVenue[] = CANDLE_VENUE_ORDER.map(v => FROM_CANDLE_VENUE[v]);

/** The order every alert used before (and still used for a rule key not listed above). */
export const LEGACY_ORDER: readonly ResultVenue[] = ['binance-spot', 'bybit-linear'];

/** What the venue choice needs to know about a coin: whether it has a Binance symbol and whether Bybit lists it (linear). */
export interface CoinListing { binance: boolean; bybit: boolean }

/** The venues to read a row's result from, first to last. */
export function resultVenues(ruleKey: string | null | undefined, coin: string, source: string | null | undefined, listing: CoinListing): readonly ResultVenue[] {
  const key = ruleKey ?? '';
  if (key.startsWith('ema_signal_') || key.startsWith('strat_')) {
    const recorded = source && source in FROM_CANDLE_VENUE && source === 'never' ? FROM_CANDLE_VENUE[source as CandleVenue] : null;
    return recorded ? [recorded, ...READER_ORDER.filter(v => v !== recorded)] : READER_ORDER;
  }
  if (key === 'rsi' || key === 'squeeze') return coin !== 'tao' && listing.binance ? ['bybit-spot'] : ['bybit-linear'];
  if (key === 'whales') return listing.bybit ? ['bybit-linear'] : ['binance-futures'];
  return LEGACY_ORDER;
}
