import { symbolFanout } from './bybitFanout.ts';
import { BINANCE_SYMS, BINANCE_SYM_TO_COIN, BYBIT_SYMS } from './coins.ts';
import { recentRows } from './fundingHistory.ts';

/* THE FUNDING HISTORY OF EVERY COIN, for /api/market/funding-rate and for the warm-up at server start (instrumentation.ts): cold after a
   deploy or a restart, the first visitor to /funding waited for the whole fan-out. Both callers share one cache entry per limit. */
const SYMBOLS = Object.entries(BINANCE_SYMS)
  .map(([, sym]) => sym);

/* The page's longest range is 14 days; rows older than that (and a day of slack) are not sent, so an 8-hour contract's 200 rows do not
   travel as 66 days of history. */
const KEEP_DAYS = 15;

/* #1234 (#1077 split): Bybit's funding-history endpoint as the per-symbol
 * fallback, same shape of change as #1233's agg-trades. Confirmed live
 * (this project's own standard - measured, not assumed) rather than from
 * memory:
 *
 *   curl '.../v5/market/funding/history?category=linear&symbol=BTCUSDT&limit=3'
 *   -> newest-first, {fundingRate, fundingRateTimestamp (ms, string)}
 *
 *   curl '.../fapi/v1/fundingRate?symbol=BTCUSDT&limit=3'
 *   -> oldest-first, {fundingRate, fundingTime (ms, number), markPrice, ...}
 *
 * Same oldest/newest asymmetry app/api/proxy/route.ts's own PASSTHROUGH
 * comment already names for Bybit generally. Doesn't matter here either way:
 * FundingTerminal.tsx's fetchAllBinanceFR sorts by ts itself (:45), so this
 * fallback returns Bybit's list in whatever order it came in.
 *
 * NO PRICE FACTOR NEEDED, unlike #1233's agg-trades: a funding rate is a
 * percentage of position value, not a token price - bybitPriceFactor's 1000x
 * meme-coin correction has nothing to apply to here. (Moot anyway: same as
 * agg-trades, no coin reachable via BINANCE_SYMS has a 1000x BYBIT_SYMS
 * entry.) Only `fundingRate` and `fundingTime` are populated - the two
 * fields the consumer reads (FundingTerminal.tsx:39) - rather than
 * fabricating Binance-only fields (markPrice, rateType) nothing here has a
 * source for.
 *
 * SETTLEMENT INTERVAL IS NOT ASSUMED, AND IT VARIES - checked live rather
 * than assumed a fixed 8h: DOGEUSDT/AVAXUSDT settle every 8h on both
 * exchanges, but TIAUSDT settles every 4h on BOTH. So a per-symbol interval
 * genuinely differs, and in principle Binance and Bybit could disagree on it
 * for the SAME symbol (exchanges set this independently), which would make a
 * Bybit-fallback series read as a different cadence than what a caller might
 * expect from Binance's usual 8h. This still can't produce a silently wrong
 * number here because `fundingTime`/`fundingRateTimestamp` are the REAL
 * per-point settlement time either exchange gave, carried through verbatim -
 * FundingTerminal.tsx's only consumer of this route sorts and plots by that
 * real timestamp (:45) and never assumes fixed spacing between points. Never
 * spliced either way: one symbol's array is entirely Binance or entirely
 * Bybit for a given request, chosen atomically the same way #1240's klines
 * failover chose one exchange per request, not per point. */
const BB_FUNDING_URL = 'https://api.bybit.com/v5/market/funding/history';

function bybitFundingToBinanceShape(
  body: unknown,
): Array<{ fundingRate: string; fundingTime: number }> | null {
  const list = (body as { result?: { list?: Array<{ fundingRate: string; fundingRateTimestamp: string }> } })
    ?.result?.list;
  // An empty list is a miss, so the other venue is asked.
  if (!Array.isArray(list) || list.length === 0) return null;
  return recentRows(list.map(t => ({ fundingRate: t.fundingRate, fundingTime: Number(t.fundingRateTimestamp) })), r => r.fundingTime, KEEP_DAYS);
}

export function fundingRates(limit: number) {
  return symbolFanout(
    SYMBOLS,
    `binance:funding-rate:${limit}`,
    900_000,
    (sym) => {
      const coin = BINANCE_SYM_TO_COIN[sym];
      const bbSymbol = coin ? BYBIT_SYMS[coin] : undefined;
      // fet has no Bybit linear perp (lib/coins.ts): throwing is a per-symbol miss, so Binance is asked for it below.
      if (!bbSymbol) throw new Error(`no Bybit symbol for ${sym}`);
      return `${BB_FUNDING_URL}?category=linear&symbol=${bbSymbol}&limit=${limit}`;
    },
    bybitFundingToBinanceShape,
    {
      buildUrl: (sym) => `https://fapi.binance.com/fapi/v1/fundingRate?symbol=${sym}&limit=${limit}`,
      /* Binance's rows as sent (the old ones dropped); /funding maps and sorts them itself. */
      pick: (body) => (Array.isArray(body) ? recentRows(body as Array<{ fundingTime: number }>, r => r.fundingTime, KEEP_DAYS) : null),
    },
  );
}
