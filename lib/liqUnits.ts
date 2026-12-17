/* LIQUIDATION PRICES ARE PER-TOKEN, WHATEVER THE VENUE LISTS (PM, 2026-11-20, #1651: "liquidation events in mixed contract units").
 *
 * The exchanges quote 1000x contracts per 1000 tokens (1000PEPEUSDT) and some coins differently on each venue: sats is 10000x on Bybit and 1000x on Binance, tag / toshi / turbo are 1000x on Bybit and per-token on Binance. A liquidation row keeps the price the venue reported, so one coin's rows (and
 * its clusters) mixed two scales. Every price is converted to PER-TOKEN at the point it enters the browser's liquidation feed: a live message by its own symbol (symbolDenominationFactor), a stored row (lhq_liq_events keeps the raw price, the coin and the venue) by the coin's listing on that venue.
 * The Arena then converts clusters to the chart's unit where it draws them (arenaPriceUnit, lib/coins.ts).
 *
 * STORED ROWS ARE PER-TOKEN SINCE MIGRATION 20261211x (PM, 2026-12-09, #1651): the collector converts a row by the symbol the venue sent before it writes it and marks it `per_token`; the migration converted the rows already stored and marked them too. A row without the mark (written by a collector that predates it) still holds the venue's raw price, and storedPerToken converts it by the coin's listing on that venue as before. */
import { coinRow, symbolDenominationFactor } from './coins.ts';

/** The multiplier that takes a STORED liquidation row's price to per-token: the denomination of the symbol the coin has on the venue that reported it ('BB' Bybit, 'BN' Binance). 1 when the coin or the symbol is unknown. */
export function liqPerTokenFactor(coin: string, source: string): number {
  const row = coinRow(coin.toLowerCase());
  const sym = source === 'BB' ? row?.bybit : source === 'BN' ? row?.binance : null;
  return sym ? symbolDenominationFactor(sym) : 1;
}

/** A STORED row's per-token price: a row marked `per_token` is already per-token, an unmarked one holds the venue's raw price and is converted by the coin's listing on that venue. */
export function storedPerToken(r: { coin: string; source: string; price: number; per_token?: boolean | null }): number {
  return r.per_token ? r.price : r.price * liqPerTokenFactor(r.coin, r.source);
}
