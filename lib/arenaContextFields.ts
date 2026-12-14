/* THE ARENA CONTEXT FIELDS THE SERVER CAN OWN, FORMATTED IN ONE PLACE SO TWO CALLERS CANNOT DIVERGE.
 *
 * #1631 item 5, step 2. `app/api/grok/route.ts` assembles the prompt server-side (that moved in
 * `b1ddff31`) but every NUMBER in it still arrives from the browser. The fix is for the server to
 * fetch these itself and overwrite them before the prompt is built.
 *
 * WHY THIS FILE EXISTS RATHER THAN A SECOND COPY OF THE FORMATTING. Each field below is not a
 * number - it is a sentence with interpretive text baked in: "68.4 (Overbought)", "ABOVE MA20
 * (+1.23% - bullish)", "price BELOW POC (bearish)". Writing a server-side version of thirteen of
 * those is thirteen chances to differ by a space or a threshold, and **a prompt that differs by a
 * space produces a different answer with nothing failing**. There is no test that catches a changed
 * adjective.
 *
 * So the formatting is not DUPLICATED and then asserted equal - it is SHARED, and divergence is
 * impossible rather than checked. One function, two callers: the Arena page passes the row from the
 * market store, the server passes a row it built from `lib/marketSnapshotData.ts` and
 * `lib/marketRsi.ts`. Same input shape, same output, by construction.
 *
 * MOVED VERBATIM FROM `app/(main)/arena/page.tsx`. Every expression here is the one that was inline
 * in the context builder, unchanged - including the `'-'` fallbacks, the threshold numbers and the
 * exact wording. This file introduces no new behaviour; it only gives the server somewhere to call.
 *
 * NOTE ON THE FALLBACK, since #1888 changed the neighbouring vocabulary. These fields fall back to
 * `'-'`, not to `UNKNOWN_NUMBER`. That is deliberate for now: `'-'` is what the browser has always
 * sent for an absent field, and changing it here would alter the prompt in the same commit that
 * moves the code - two changes, one diff, and no way to tell which one moved an answer. The
 * marker inconsistency between `'-'` here and `N/A` from `priceText` is real and tracked on #1651;
 * it is not this file's to fix quietly.
 */
import { accountRatio } from './accountRatioVenue.ts';
import { priceText } from './numberFormat.ts';
import type { CoinData } from './marketStore.ts';
import type { GrokContext } from './grok.ts';
import { ratioNote } from './crowding.ts';

/**
 * The context fields the server sources itself. **Everything NOT in this list is still the
 * browser's**, and that distinction is the whole point of having the list.
 *
 * It is an exported constant rather than a comment because a comment does not survive: the route
 * spreads exactly these keys over the client's object, so when field 14 moves the list moves with
 * it, and anything asserting against the list fails loudly instead of quietly covering less.
 */
export const ARENA_NUMBER_FIELDS = [
  'price', 'change24h', 'ma20', 'priceVsMA', 'volRatio',
  'rsi14', 'rsi1h', 'rsi4h', 'rsiDaily',
  'longShortRatio', 'vwap', 'takerRatio', 'pocLine',
] as const;

export type ArenaNumberField = (typeof ARENA_NUMBER_FIELDS)[number];

/**
 * What the ROUTE actually overwrites. Currently every field above - but it is its own list, and
 * the next time the two differ nothing has to be restructured to say so.
 *
 * TWO LISTS RATHER THAN ONE, BECAUSE "THE FORMATTER CAN PRODUCE IT" AND "THE SERVER CAN SOURCE IT"
 * ARE DIFFERENT CLAIMS, and collapsing them is how the one exception below would have gone unnoticed.
 *
 * THE TWO LISTS ARE NOW THE SAME THIRTEEN, AND THE SPLIT STAYS. It is not scaffolding left behind:
 * `longShortRatio` was excluded when step 2 landed, and the reason is the shape of the NEXT
 * exclusion rather than a closed ticket.
 *
 * WHAT THE EXCLUSION WAS. The formatter reads `coin.longRatio` / `coin.shortRatio`, which
 * `lib/marketStore.ts:35-36` documents as the **Bybit account ratio over 1h**. The obvious
 * server-side source was `lsr.bnLongRatio` from the market snapshot - `marketStore.ts:37`, the
 * **Binance global account ratio over 5m**. Same slot, different exchange, different window, so
 * feeding one in as the other would have printed a different number inside a sentence whose
 * thresholds were written for the first. **The string changes value and nothing fails** - this
 * module's own hazard, arriving through the INPUT instead of through duplicated formatting.
 * Sharing a formatter makes divergence impossible only while both callers feed it the same quantity.
 *
 * HOW IT WAS CLOSED, AND THE NEAR-MISS INSIDE IT. `lib/accountRatioData.ts` resolves this field the
 * way the PAGE resolves it - the scheduled snapshot row first, then the live fan-out - because
 * `app/api/market/account-ratio/route.ts` does not simply call Bybit. **Sourcing only the live path
 * would have diverged from the page just as `bnLongRatio` would**: not by exchange, but by reading
 * a fresh fan-out while the page read an hour-old stored bucket. The live path is the one that
 * looks like "the source", and it is the one the page usually does not use.
 */
export const SERVER_SOURCED_FIELDS = [
  'price', 'change24h', 'ma20', 'priceVsMA', 'volRatio',
  'rsi14', 'rsi1h', 'rsi4h', 'rsiDaily',
  'longShortRatio', 'vwap', 'takerRatio', 'pocLine',
] as const;

export type ServerSourcedField = (typeof SERVER_SOURCED_FIELDS)[number];

/* The overwrite list must stay a SUBSET of what the formatter produces. Without this, dropping a
   field from ARENA_NUMBER_FIELDS while leaving it here would spread an undefined over a real
   context value - a field silently blanked rather than loudly missing. */
type _OverwriteIsSubset = ServerSourcedField extends ArenaNumberField ? true : never;
const _subsetHolds: _OverwriteIsSubset = true;
void _subsetHolds;

/* Every name above must be a real GrokContext key. A typo would otherwise add a field the prompt
   builder ignores, and the overwrite would silently cover one field fewer than the list claims. */
type IsContextKey<T extends keyof GrokContext> = T;
const _fieldsAreReal: IsContextKey<ArenaNumberField> = 'price';
void _fieldsAreReal;

/**
 * Format the thirteen fields from a market-store row.
 *
 * Takes a `Partial<CoinData>` because the server builds its row from two feeds and will not always
 * have every key - and because every expression below already guards with `!= null`, a partial row
 * degrades to `'-'` per field exactly as a missing value from the store does.
 */
export function arenaNumberFields(
  coinRow: Partial<CoinData> | undefined,
  /** The Arena's price unit for this coin (arenaPriceUnit in lib/coins.ts): 1000 for 1000PEPE and its kin, so the AI quotes the scale the screen shows. 1 for every other coin. */
  unit = 1,
): Pick<GrokContext, ArenaNumberField> {
  const coin: Partial<CoinData> | undefined = coinRow && unit !== 1
    ? { ...coinRow, ...(['price', 'ma20', 'poc', 'vah', 'val', 'vwap'] as const).reduce<Partial<CoinData>>((o, k) => (typeof coinRow[k] === 'number' ? { ...o, [k]: (coinRow[k] as number) * unit } : o), {}) }
    : coinRow;
  /* Multi-TF RSI. Note `toFixed(0)` here against `toFixed(1)` for rsi14 below - that difference is
     in the original and is kept; the 14-period reading is quoted more precisely than the
     per-timeframe ones. */
  const fmt = (v: number | null | undefined) => v != null
    ? v.toFixed(0) + (v >= 70 ? ' (Overbought)' : v <= 30 ? ' (Oversold)' : ' (Neutral)')
    : '-';

  const takerBuy = coin?.takerBuyRatio;

  return {
    price: coin?.price ? priceText(coin.price) : '-',
    change24h: coin?.change != null ? (coin.change >= 0 ? '+' : '') + coin.change.toFixed(2) + '%' : '-',

    rsi14: coin?.rsi14 != null
      ? coin.rsi14.toFixed(1) + (coin.rsi14 >= 70 ? ' (Overbought)' : coin.rsi14 <= 30 ? ' (Oversold)' : ' (Neutral)')
      : '-',
    ma20: coin?.ma20 != null ? priceText(coin.ma20) : '-',
    /* PLAIN READINGS, NOT PRE-STAMPED VERDICTS (path 19): "bullish" / "bearish" beside a distance is a conclusion the model should draw under its own rules. */
    priceVsMA: coin?.price && coin?.ma20
      ? 'price ' + Math.abs((coin.price / coin.ma20 - 1) * 100).toFixed(2) + '% ' + (coin.price > coin.ma20 ? 'above' : 'below') + ' the MA20'
      : '-',
    volRatio: coin?.volRatio != null
      ? coin.volRatio.toFixed(2) + 'x the average'
      : '-',
    /* THE SAME ACCOUNT RATIO THE SCREEN SHOWS, with its venue named (#1651, PM 2026-11-17): Binance (all accounts, 1h), or Bybit for a coin Binance does not list, so the AI and the page agree and the model knows what the figure is. */
    longShortRatio: (() => {
      const ar = accountRatio(coin);
      return ar
        ? `${ar.venue}, accounts, 1h: Long ` + (ar.long * 100).toFixed(1) + '% / Short ' + (ar.short * 100).toFixed(1) + '%'
          /* The ratio too (QA review of #2559): every rule threshold in the prompt is an L/S RATIO, and a model comparing 33% to 0.55 gets
             it wrong; with the ratio written out it compares like with like. The words beside it follow the same rule (lib/crowding.ts). */
          + ratioNote(ar.long, ar.short)
        : '-';
    })(),

    rsi1h: fmt(coin?.rsi1h),
    rsi4h: fmt(coin?.rsi4h),
    rsiDaily: fmt(coin?.rsiDaily),

    pocLine: coin?.poc != null
      ? priceText(coin.poc)
        + (coin.vah != null ? ' | VAH ' + priceText(coin.vah) : '')
        + (coin.val != null ? ' | VAL ' + priceText(coin.val) : '')
        + (coin.price && coin.poc ? ' - price ' + Math.abs((coin.price / coin.poc - 1) * 100).toFixed(2) + '% ' + (coin.price > coin.poc ? 'above' : 'below') + ' the POC' : '')
      : '-',

    /* THE WINDOW IS NAMED (path 19): the prompt said "last 5h". Binance-listed coins read 8 x 15m candles (about 2 hours); a Bybit-only coin reads its last 500 trades, a sample of seconds to minutes. */
    takerRatio: takerBuy != null
      ? `Buy ${Math.round(takerBuy * 100)}% / Sell ${Math.round((1 - takerBuy) * 100)}%`
        + (coin?.takerBasis === 'trades' ? ' (the last 500 trades only: a short sample, seconds to minutes)' : ' (the last 2 hours of 15m candles)')
      : '-',

    vwap: coin?.vwap != null
      ? priceText(coin.vwap)
        + (coin.price ? ' - price ' + Math.abs((coin.price / coin.vwap - 1) * 100).toFixed(2) + '% ' + (coin.price > coin.vwap ? 'above' : 'below') + ' the 25-hour VWAP' : '')
      : '-',
  };
}
