/**
 * Server-side proxy for CORS-restricted external APIs.
 * Replaces client-side corsproxy.io calls - no CORS issues server-side.
 *
 * GET /api/proxy?type=coinglass-flow     → Coinglass BTC exchange net flow
 * GET /api/proxy?type=coinglass-liq      → Coinglass BTC liquidation levels
 * GET /api/proxy?type=etf                → SoSoValue BTC + ETH ETF net flows
 */

import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { cached, cachedPeek, cachedRefresh, cachedAt } from '@/lib/apiCache';
import { etfFlowDays, etfFlowMillions, type EtfFlowDay } from '@/lib/etfFlows';
import { reportHealth } from '@/lib/apiHealth';
import { polledCacheControl } from '@/lib/cacheHeaders';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { HttpStatusError } from '@/lib/pool';
import { trimBybitTickersToOurs, trimDeribitBook, trimLlamaStables, trimPremiumIndex, trimToRequestedSymbols } from '@/lib/payloadTrim';
import { COIN_UNIVERSE } from '@/lib/coinUniverse.generated';
import { BINANCE_SYMS, BINANCE_SPOT_SYMS, BYBIT_SYMS } from '@/lib/coins';
import { waitOutBybitPause } from '@/lib/bybitPauseWait';

// Google Trends' 7-day bitcoin score barely moves hour to hour, and the
// unofficial endpoint blocks aggressively under repeated hits - cache long.

/* Shared edge cache (#177) - this route fans out to several third-party APIs
   and was calling them again for every visitor.

   `ok` is a parameter rather than assumed because two of the paths below can
   return a 200 that is really a failure: Coinglass forwards its error bodies
   verbatim, and the trends path deliberately converts an upstream block into an
   empty 200 so the page degrades quietly. Caching either would hold a dead
   response at the edge for five minutes. Only genuine payloads get the header. */
const PROXY_CACHE = { 'Cache-Control': polledCacheControl(300) };
const proxyCache = (ok: boolean) => (ok ? PROXY_CACHE : undefined);

/* PASSTHROUGH TYPES (#238).
 *
 * #200 moved every SWEEP - one request per symbol across the whole coin list -
 * behind cached routes, and stopped at 117 calls on the grounds that the rest
 * were too small to be worth a route each. QA corrected that framing and was
 * right: the titled problem is "the browser calls Binance and Bybit directly",
 * so 117 is a smaller instance of the same problem rather than a different one.
 * The finish line is ZERO, not a lower number.
 *
 * These are not sweeps. Each is one call for one thing - a single symbol, or a
 * global figure - so a fan-out is the wrong shape. What they need is a proxy,
 * and this route already is one: allowlisted, cached, rate-limited, and carrying
 * the proxyCache(ok) guard that refuses to cache an upstream error as a success.
 *
 * A TABLE RATHER THAN FIFTEEN BRANCHES, because fifteen near-identical if-blocks
 * is where a copy-paste error hides.
 *
 * PARAMS ARE ALLOWLISTED PER ENTRY, which is a cache-key decision as much as a
 * security one: an unbounded param space means unbounded keys in a Map that
 * never evicts (#199), and a free-text passthrough would turn this route into an
 * open proxy to two exchanges.
 */
interface PassEntry {
  url: string;
  params: readonly string[];
  ttlMs: number;
  /** On a failed refresh, answer with the last good body up to this old (marked `x-data-stale: 1`) instead of a 502. For slow-moving
   *  figures only (owner sweep 2026-11-18: Fear & Greed answered 502 after one 5 s timeout and the card stayed empty). */
  serveStaleMs?: number;
  /** Stale-while-revalidate: past `ttlMs` and up to this much longer the held body is answered AT ONCE (marked `x-data-stale: 1` with its true age in `x-data-age-ms`) while ONE refresh runs in the background (lib/apiCache.ts cachedRefresh). For a read that is slow when cold and only moves slowly. */
  swrMs?: number;
  fixed?: Record<string, string>;
  /** X1: the only values a parameter may take (Binance's open-interest periods, Bybit's intervals); anything else is refused with 400 before any upstream call. */
  allow?: Readonly<Record<string, readonly string[]>>;
  /** #1651: keeps only the fields this entry's one caller reads, applied to the primary body BEFORE it is cached and serialised. */
  trim?: (body: unknown, params: URLSearchParams) => unknown;
  /* #1237 (#1077 split): a per-entry Bybit retry when the primary upstream
   * fails. Optional and rare (only `binance-24hr` and `depth` have one) -
   * this is a generic passthrough table, and most entries either already
   * point at Bybit or have no equivalent worth building (a global figure
   * like premiumIndex/oi-hist/lsr-*, #1238's scope, not this one).
   *
   * `buildUrl` reads the ALREADY-VALIDATED request params (the same ones
   * the primary URL was built from) and returns the Bybit URL to try, or
   * `null` when this specific request shape has no Bybit path (e.g.
   * binance-24hr's single-`symbol` mode - only the `symbols` batch mode,
   * the one real caller uses, is covered; see the entry's own comment).
   * `convert` reshapes a successful Bybit body into this entry's OWN
   * primary response shape, so the passthrough's callers never have to
   * know a fallback happened - the same principle #1240's klines route
   * established, signalled the same way (an `X-Data-Source` header, since
   * this route's bodies are raw passthroughs with no room for a body
   * field the way #1233's agg-trades added one). Returns `null` on a
   * malformed/empty body - #1249's rule applies here too: never let an
   * empty success get cached as real data. */
  bybitFallback?: {
    buildUrl: (req: NextRequest) => string | null;
    convert: (body: unknown) => unknown | null;
  };
}

/* Params whose presence makes a request UNCACHEABLE, whatever the entry says.
 *
 * These are cursors. QA found that /api/proxy?type=funding-history&startTime=1&
 * endTime=2 returned 200 and was therefore cached under a key containing those
 * timestamps - and lib/apiCache.ts holds a Map with no eviction, no cap and no
 * TTL sweep, so every distinct pair is a permanent allocation for the life of
 * the instance. Unbounded keys, exactly the leak #199 warns about.
 *
 * The comment below already promised this and no entry implemented it. Third
 * time today a comment of mine described a defence the code did not have, so it
 * is enforced HERE, in one place, rather than as a per-entry field somebody has
 * to remember to set.
 *
 * PER-REQUEST, NOT PER-ENTRY, and that distinction matters: /funding calls
 * funding-history with just symbol+limit and SHOULD stay cached - it is the same
 * request for every visitor. Only the paginating caller passes cursors. Marking
 * the whole entry uncacheable would throw away the cache for the common case to
 * fix the rare one. */
const CURSOR_PARAMS = ['startTime', 'endTime', 'start', 'end'] as const;

/** What a passthrough parameter's VALUE may be (#1649): symbols and JSON symbol lists (`["BTCUSDT","ETHUSDT"]`), numbers, and short codes
 *  such as 5m, 5min, BTC, option, true. Anything else is a 400 from us before any upstream call. */
/** How long a passthrough read with a Bybit fallback waits on its primary before the fallback starts. */
const FALLBACK_AFTER_MS = 3_000;

const PASSTHROUGH_VALUE = /^[A-Za-z0-9_.,:\-[\]"]{1,1000}$/;

/* A SYMBOL MUST BE ONE THE APP TRACKS. Every Bybit and Binance symbol in the coin universe (the same list the client reads); anything else is a 400 from us before any upstream call, and a 400 is never cached. */
const TRACKED_SYMBOLS: ReadonlySet<string> = new Set(
  [
    ...COIN_UNIVERSE.flatMap(r => [r.bybit, r.binance]),
    ...Object.values(BINANCE_SYMS), ...Object.values(BINANCE_SPOT_SYMS), ...Object.values(BYBIT_SYMS),
  ].filter((s): s is string => typeof s === 'string' && s.length > 0).map(s => s.toUpperCase()),
);
/** `symbol` is one symbol; `symbols` is a JSON array (["BTCUSDT","ETHUSDT"]) or a comma list. true when every symbol named is tracked. */
function symbolsTracked(raw: string): boolean {
  let list: unknown;
  if (raw.trim().startsWith('[')) {
    try { list = JSON.parse(raw); } catch { return false; }
  } else {
    list = raw.split(',');
  }
  if (!Array.isArray(list) || list.length === 0 || list.length > 200) return false;
  return list.every(s => typeof s === 'string' && TRACKED_SYMBOLS.has(s.trim().toUpperCase()));
}

const PASSTHROUGH: Record<string, PassEntry> = {
  /* Bybit. Note for anyone slicing these later: Bybit returns NEWEST-first and
     Binance OLDEST-first - the bug qa/e2e/klines-route.spec.ts now guards. */
  'recent-trade':    { url: 'https://api.bybit.com/v5/market/recent-trade',
                       params: ['symbol', 'limit'], fixed: { category: 'linear' }, ttlMs: 30_000 },
  'bybit-tickers':   { url: 'https://api.bybit.com/v5/market/tickers',
                       params: [], fixed: { category: 'linear' }, ttlMs: 30_000, trim: trimBybitTickersToOurs },
  'account-ratio-1': { url: 'https://api.bybit.com/v5/market/account-ratio',
                       params: ['symbol', 'period', 'limit'], fixed: { category: 'linear' }, ttlMs: 120_000 },
  'open-interest-1': { url: 'https://api.bybit.com/v5/market/open-interest',
                       params: ['symbol', 'intervalTime', 'limit'], fixed: { category: 'linear' }, ttlMs: 120_000,
                       allow: { intervalTime: ['5min', '15min', '30min', '1h', '4h', '1d'] } },
  'funding-history': { url: 'https://api.bybit.com/v5/market/funding/history',
                       params: ['symbol', 'limit', 'startTime', 'endTime'], fixed: { category: 'linear' }, ttlMs: 900_000, serveStaleMs: 6 * 60 * 60_000 },

  /* Binance spot and futures */
  /* FUTURES 24h ticker for a NAMED LIST of symbols - the universe rows Bybit does not list (Binance-only
   * TradFi). Always call it WITH `symbols`: unfiltered it returns the whole futures market, about 330 KB.
   * The only caller (components/MarketProvider.tsx) sends the 18 symbols from UNIVERSE_BINANCE_ONLY. BINANCE IGNORES `symbols` ON THIS ENDPOINT (it takes one `symbol`) and answers the whole market, 817 items, 302 KB (QA, prod 2026-11-23): `trim` keeps only the requested symbols before the body is cached. */
  /* A 429 FROM BINANCE ANSWERED 502 (QA, #1651, 16 tokenized symbols): the page then had nothing for these rows until the next poll. Now the last good body answers, up to 60 minutes old, marked `x-data-stale` with `x-data-age-ms`, same as the slow types below. The page shows that age under the price (PM, #2783), so a number that old is honest, and the exchange breaker can hold Binance off past 10 minutes on a repeat ban. Older than 60 minutes it is a 502 again. The cache key includes the symbols list, so only that one list is ever served. */
  'binance-futures-24hr': { url: 'https://fapi.binance.com/fapi/v1/ticker/24hr',
                       params: ['symbols'], ttlMs: 30_000, serveStaleMs: 60 * 60_000, trim: trimToRequestedSymbols },
  'binance-24hr':    { url: 'https://api.binance.com/api/v3/ticker/24hr',
                       params: ['symbols', 'symbol'], ttlMs: 30_000,
                       bybitFallback: {
                         /* Only the `symbols` (batch) mode has a fallback -
                          * the only mode MarketProvider.tsx's one real
                          * caller actually uses (confirmed by reading it,
                          * not assumed). The single-`symbol` mode returns
                          * null here and stays Binance-only; nothing calls
                          * it today, so building it would be untested
                          * reach rather than coverage. */
                         buildUrl: (req) => {
                           const symbolsParam = req.nextUrl.searchParams.get('symbols');
                           if (!symbolsParam) return null;
                           return 'https://api.bybit.com/v5/market/tickers?category=linear';
                         },
                         /* Bybit's bulk tickers response, reshaped into
                          * Binance's ticker/24hr ARRAY shape - the exact
                          * fields components/MarketProvider.tsx's restPoll
                          * reads (symbol, lastPrice, priceChangePercent,
                          * highPrice, lowPrice, quoteVolume), nothing else
                          * fabricated. `price24hPcnt` is a FRACTION on
                          * Bybit (confirmed live, 2026-09-12) against
                          * Binance's already-scaled percentage - hence
                          * `* 100`, the same conversion #1236's snapshot
                          * route fallback already established. `turnover24h`
                          * (quote-currency volume) maps to `quoteVolume`,
                          * not `volume24h` (base-coin units - the wrong
                          * field, same distinction #1236 made). No coin
                          * this route is ever asked about has a 1000x
                          * Bybit symbol (pepe/bonk aren't Binance-listed),
                          * so no price factor is needed here. */
                         convert: (body) => {
                           const list = (body as { result?: { list?: Array<{
                             symbol: string; lastPrice: string; price24hPcnt: string;
                             highPrice24h: string; lowPrice24h: string; turnover24h: string;
                           }> } })?.result?.list;
                           if (!Array.isArray(list) || list.length === 0) return null;
                           return list.map(t => ({
                             symbol: t.symbol,
                             lastPrice: t.lastPrice,
                             priceChangePercent: String(Number(t.price24hPcnt) * 100),
                             highPrice: t.highPrice24h,
                             lowPrice: t.lowPrice24h,
                             quoteVolume: t.turnover24h,
                           }));
                         },
                       } },
  'depth':           { url: 'https://api.binance.com/api/v3/depth',
                       params: ['symbol', 'limit'], ttlMs: 15_000,
                       bybitFallback: {
                         buildUrl: (req) => {
                           const symbol = req.nextUrl.searchParams.get('symbol');
                           if (!symbol) return null;
                           const limit = req.nextUrl.searchParams.get('limit') ?? '50';
                           return `https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${symbol}&limit=${limit}`;
                         },
                         /* Bybit's `b`/`a` (bids/asks) are already
                          * `[price, size]` string pairs, the identical
                          * shape Binance's `bids`/`asks` use - a rename,
                          * not a reshape. `components/MarketProvider.tsx`'s
                          * fetchOrderBook reads only these two fields. */
                         convert: (body) => {
                           const result = (body as { result?: { b?: string[][]; a?: string[][] } })?.result;
                           if (!result?.b || !result?.a) return null;
                           return { bids: result.b, asks: result.a };
                         },
                       } },
  /* #1238 (#1077 split): only the no-`symbol` (batch, every coin) mode has a
   * fallback - the only mode components/MarketProvider.tsx's fetchPremiumIndex
   * (its one real caller) uses. A `symbol` request returns null and stays
   * Binance-only.
   *
   * NOT a reconstruction of Binance's own next-funding FORMULA (mark/index
   * basis + a clamped interest-rate leg) - PM caught in review that setting
   * a fake `interestRate` to zero the clamp would quietly change what the
   * number means (Binance's real formula adds roughly a 0.01% interest
   * leg, so near-zero premiums would read systematically lower with
   * nothing saying so). Bybit already PUBLISHES its own predicted-funding
   * figure (`fundingRate` - confirmed live across BTC/ETH/TAO/GMT, all
   * populated) rather than requiring a client-side estimate the way
   * Binance's premiumIndex does. So this maps it to `lastFundingRate` - a
   * REAL field on Binance's own premiumIndex shape that this route's one
   * consumer happens not to read today - and the consumer is updated
   * (components/MarketProvider.tsx) to use that field directly instead of
   * running its formula whenever the response is fallback-sourced
   * (`X-Data-Source` header), rather than have this route lie about having
   * an interest-rate input it does not. */
  'premium-index':   { url: 'https://fapi.binance.com/fapi/v1/premiumIndex',
                       params: ['symbol'], ttlMs: 60_000, trim: trimPremiumIndex, swrMs: 4 * 60_000,
                       bybitFallback: {
                         buildUrl: (req) => {
                           const symbol = req.nextUrl.searchParams.get('symbol');
                           if (symbol) return null; // single-symbol mode has no caller today
                           return 'https://api.bybit.com/v5/market/tickers?category=linear';
                         },
                         convert: (body) => {
                           const list = (body as { result?: { list?: Array<{
                             symbol: string; markPrice: string; indexPrice: string;
                             fundingRate: string; nextFundingTime: string;
                           }> } })?.result?.list;
                           if (!Array.isArray(list) || list.length === 0) return null;
                           return list.map(t => ({
                             symbol: t.symbol,
                             markPrice: t.markPrice,
                             indexPrice: t.indexPrice,
                             lastFundingRate: t.fundingRate,
                             nextFundingTime: Number(t.nextFundingTime),
                           }));
                         },
                       } },
  'oi-hist':         { url: 'https://fapi.binance.com/futures/data/openInterestHist',
                       params: ['symbol', 'period', 'limit'], ttlMs: 120_000,
                       allow: { period: ['5m', '15m', '30m', '1h', '2h', '4h', '1d'] },
                       bybitFallback: {
                         /* lib/useOI1h.ts (the only consumer this route's OI
                          * types feed) already routes each coin to exactly
                          * one source via a static per-coin map - no
                          * side-by-side comparison exists to corrupt the way
                          * lsr-global's does (see that entry's own comment
                          * for why THAT one stays Binance-only). Safe to
                          * fail over per #1240's established shape. */
                         buildUrl: (req) => {
                           const symbol = req.nextUrl.searchParams.get('symbol');
                           if (!symbol) return null;
                           /* O3: THE PERIOD ASKED FOR, NOT ALWAYS 5 MINUTES: Binance's period mapped to Bybit's intervalTime, and the limit capped at Bybit's 200. A period Bybit does not have gives no fallback. */
                           const intervalTime = ({ '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1h', '4h': '4h', '1d': '1d' } as Record<string, string>)[req.nextUrl.searchParams.get('period') ?? '5m'];
                           if (!intervalTime) return null;
                           const asked = Number(req.nextUrl.searchParams.get('limit') ?? '13');
                           const limit = Number.isFinite(asked) && asked > 0 ? Math.min(200, Math.floor(asked)) : 13;
                           return `https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${symbol}&intervalTime=${intervalTime}&limit=${limit}`;
                         },
                         /* Reshaped into Binance's openInterestHist array
                          * shape - only `sumOpenInterest` (this route's own
                          * consumers only ever read that field, confirmed by
                          * reading lib/useOI1h.ts and app/api/telegram's
                          * checkOISpike). `sumOpenInterestValue` (the USD
                          * notional) is NOT fabricated - Bybit's
                          * open-interest response has no directly
                          * equivalent field, and useOI1h.ts's own Bybit
                          * branch already treats plain `openInterest` as the
                          * value it reads instead, so nothing here actually
                          * needs it. */
                         convert: (body) => {
                           const list = (body as { result?: { list?: Array<{ openInterest: string; timestamp: string }> } })?.result?.list;
                           if (!Array.isArray(list) || list.length === 0) return null;
                           // Bybit returns newest-first; Binance oldest-first.
                           return [...list].reverse().map(item => ({
                             sumOpenInterest: item.openInterest,
                             timestamp: Number(item.timestamp),
                           }));
                         },
                       } },
  /* #1238: NOT given a Bybit fallback, deliberately. components/LiqTerminal.tsx
   * already fetches Bybit's account-ratio-1 SEPARATELY and shows it as its
   * own labelled series ("Bybit") right next to this endpoint's result
   * (labelled "Retail"). Silently substituting Bybit data here during a
   * Binance outage could show the IDENTICAL number under both labels -
   * actively misleading, not merely imprecise, since a viewer reads
   * "Retail" and "Bybit" as two independent facts corroborating (or not)
   * each other. Confirmed by reading the component, not assumed. Stays
   * Binance-only; a block shows up as a normal upstream failure, same as
   * before this PR. */
  'lsr-global':      { url: 'https://fapi.binance.com/futures/data/globalLongShortAccountRatio',
                       params: ['symbol', 'period', 'limit'], ttlMs: 120_000 },
  /* #1238: no Bybit equivalent exists at all - confirmed live,
   * /v5/market/top-account-ratio and /v5/market/position-ratio both 404.
   * Bybit's only trader-positioning endpoint is account-ratio (ALL
   * accounts), not a "top trader" breakdown - the same gap #1266's
   * coverage table found for the alert engine's identical Binance
   * endpoint. Stays Binance-only; there is nothing to fail over to. */
  'lsr-top':         { url: 'https://fapi.binance.com/futures/data/topLongShortPositionRatio',
                       params: ['symbol', 'period', 'limit'], ttlMs: 120_000 },
  'funding-rate-1':  { url: 'https://fapi.binance.com/fapi/v1/fundingRate',
                       params: ['symbol', 'limit', 'startTime', 'endTime'], ttlMs: 900_000, serveStaleMs: 6 * 60 * 60_000 },

  /* Not exchanges, but the same reasoning: still the browser talking to a third
     party on every visit, and each is one global figure the whole app shares. */
  'fng':             { url: 'https://api.alternative.me/fng/',
                       params: ['limit'], ttlMs: 900_000, serveStaleMs: 24 * 60 * 60_000 },
  'deribit-book':    { url: 'https://www.deribit.com/api/v2/public/get_book_summary_by_currency',
                       params: ['currency', 'kind'], ttlMs: 60_000, serveStaleMs: 60 * 60_000, trim: trimDeribitBook },
  /* LAST GOOD BODY ON A FAILED REFRESH (PM route audit, 2026-11-20): only `fng` had this, so every other slow type answered 502 once its TTL passed and the page wrote null over what it had. Slow series only: stablecoin supply (24 h), the Deribit book (1 h), funding history (6 h). Prices and ratios stay live-or-error. The answer carries `x-data-stale` and `x-data-age-ms`. */
  'llama-stables':   { url: 'https://stablecoins.llama.fi/stablecoins',
                       params: ['includePrices'], ttlMs: 900_000, serveStaleMs: 24 * 60 * 60_000, trim: trimLlamaStables },
};

/* ROW 232: the passthrough types whose only upstream is Bybit (no fallback to another exchange). Worked out from the table itself, so a type added
   later is classified by the same rule. */
const isBybitHost = (url: string): boolean => {
  try { const h = new URL(url).hostname; return h === 'bybit.com' || h.endsWith('.bybit.com'); } catch { return false; }
};
const BYBIT_ONLY_TYPES: ReadonlySet<string> = new Set(
  Object.entries(PASSTHROUGH).filter(([, e]) => isBybitHost(e.url) && !e.bybitFallback).map(([name]) => name),
);

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  /* 600/min, not 20. The old figure suited a route four callers used a handful
     of times; #238 adds fifteen passthrough types a single page load can hit many
     times over. The same oversight on the klines route rejected 54-98 requests
     per visit with a 429 from our OWN route, and the resulting drop in outbound
     traffic looked exactly like the cache working - a rate limit masquerading as
     a saving. These responses are cache reads and cost nothing upstream, so the
     limit is there to stop a scripted flood, not to ration a normal page. */
  if (!rateLimit(`proxy:${ip}`, 600, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const type = req.nextUrl.searchParams.get('type');
  // Nothing about the caller is logged: no address, no account id.
  console.log(`[proxy] type=${type}`);

  try {
    /* ── Coinglass: BTC exchange net flow - DEAD UPSTREAM ──────────────────
     * Both coinglass-* branches below call the retired /public/v2/ API, which
     * returns HTTP 500 for every symbol even with COINGLASS_API_KEY set. The
     * v4 replacement rejects this account's tier with
     * `{"code":"401","msg":"Upgrade plan"}`, and Coinglass has no free API
     * tier. Verified 2026-07-30.
     *
     * MarketProvider no longer calls either branch. They are left here, rather
     * than deleted, so that migrating to open-api-v4.coinglass.com is a change
     * to these two URLs plus the response parsing - see pendings/PENDING.md.
     * Do NOT wire a new caller to them expecting data.
     *
     * Deliberately NOT health-tracked. They are known dead by decision, not by
     * accident, and nothing calls them - reporting would park two permanently
     * red rows on /ops for a state nobody intends to fix until there is
     * revenue, which trains the eye to ignore red. Add tracking as part of the
     * v4 migration, when the answer starts mattering again.
     */
    if (type === 'coinglass-flow') {
      const cgKey = process.env.COINGLASS_API_KEY;
      const r = await exchangeFetch(
        'https://open-api.coinglass.com/public/v2/exchange_amount_chart?symbol=BTC&time_type=h24',
        { next: { revalidate: 300 }, headers: cgKey ? { 'coinglassSecret': cgKey } : {} }
      );
      return NextResponse.json(await r.json(), { headers: proxyCache(r.ok) });
    }

    /* ── Coinglass: BTC liquidation levels ── */
    if (type === 'coinglass-liq') {
      const cgKey = process.env.COINGLASS_API_KEY;
      const r = await exchangeFetch(
        'https://open-api.coinglass.com/public/v2/liquidation_chart?symbol=BTC&time_type=h4',
        { next: { revalidate: 300 }, headers: cgKey ? { 'coinglassSecret': cgKey } : {} }
      );
      return NextResponse.json(await r.json(), { headers: proxyCache(r.ok) });
    }

    /* ── SoSoValue: BTC + ETH spot ETF net flows ── */
    if (type === 'etf') {
      /* REWRITTEN 2026-08-10 (#175). The previous version scraped an
         unauthenticated JSON path and had NEVER succeeded - 301 consecutive
         failures with last_ok_at NULL in prod's health table. Measured before
         rewriting rather than assumed:

             https://sosovalue.com/api/etf/us-btc-spot   -> HTTP 404
             https://api.sosovalue.com/etf/us-btc-spot   -> DNS does not resolve

         So it was not a 403 or a region block, which is what the old comment
         theorised and what its browser-headers workaround was solving for. The
         endpoint was gone, and its `.xyz -> .com` migration had never been
         verified against a live response.

         SoSoValue now runs an authenticated API:
           GET https://openapi.sosovalue.com/openapi/v1/etfs/summary-history
           header  x-soso-api-key
           params  symbol=BTC|ETH, country_code=US, limit

         QUOTA IS THE CONSTRAINT, and it is why this caches aggressively.
         The account is on the Demo plan: 10,000 calls/month and 10/min. Two
         calls per refresh (BTC + ETH) at one refresh per hour is 48/day, about
         1,460/month - roughly 15% of the allowance, leaving room for the other
         environments if a key is ever added to one.

         An hour is generous for the data itself: `total_net_inflow` is a DAILY
         figure and only changes after a US trading session closes. */
      const ETF_TTL_MS = 60 * 60 * 1000;

      /* #1631 A: the last three trading days WITH their dates (limit=3), not one undated number - the AI reads them as dated catalysts.
         `btc` / `eth` stay the latest day's flow for /briefing and the chat. */
      /* PM's audit of #1668: `btc` / `eth` (Briefing, the chat) stay what they always were - the NEWEST row's flow, null while that row is
         unsettled - so yesterday's number is never shown, undated, as today's. The dated days for the AI read come from the same answer. */
      async function fetchSoSoFlow(symbol: 'BTC' | 'ETH'): Promise<{ latest: number | null; days: EtfFlowDay[] | null } | null> {
        const apiKey = process.env.SOSOVALUE_API_KEY;
        /* No key: make no call and report nothing. Reporting a failure here
           would fill the health table on every environment that deliberately
           has no key, which is the noise #176 is about. Not configured is not
           unhealthy. */
        if (!apiKey) return null;

        return cached(`sosovalue:etf-days:${symbol}`, ETF_TTL_MS, async () => {
          const url = 'https://openapi.sosovalue.com/openapi/v1/etfs/summary-history'
            + `?symbol=${symbol}&country_code=US&limit=3`;
          const r = await exchangeFetch(url, {
            headers: { 'x-soso-api-key': apiKey, Accept: 'application/json' },
            signal: AbortSignal.timeout(8000),
          });
          if (!r.ok) throw new Error(`sosovalue ${symbol} HTTP ${r.status}`);
          const body = await r.json();

          /* Parsing and the unit conversion live in lib/etfFlows.ts so both are
             testable without a key or a network call - see the comment there
             for why the unit is the dangerous half. Throws on an unusable
             payload, which the caller turns into a health failure rather than
             a silent zero. */
          let latest: number | null = null, days: EtfFlowDay[] | null = null;
          try { latest = etfFlowMillions(body); } catch { /* the newest row is unsettled or unusable: unknown */ }
          try { days = etfFlowDays(body, 3); } catch { /* no dated row */ }
          // Neither usable is a failed read, reported to health like before.
          if (latest === null && days === null) throw new Error('no usable total_net_inflow in response');
          return { latest, days };
        }, { failTtlMs: 60_000 });   // a provider failure is held for 60 s, so a rate limit is not prolonged by every page load
      }

      const [btcRes, ethRes] = await Promise.allSettled([
        fetchSoSoFlow('BTC'),
        fetchSoSoFlow('ETH'),
      ]);
      const btcRead = btcRes.status === 'fulfilled' ? btcRes.value : null;
      const ethRead = ethRes.status === 'fulfilled' ? ethRes.value : null;
      const btc = btcRead?.latest ?? null, eth = ethRead?.latest ?? null;
      const btcDays = btcRead?.days ?? null, ethDays = ethRead?.days ?? null;

      /* Only report health when a key exists. Otherwise every keyless
         environment reports a failure for a call it never made. */
      if (process.env.SOSOVALUE_API_KEY) {
        // A read that answered counts, even when its newest row is not settled yet (btc/eth null, the dated days present).
        const got = [btcRead, ethRead].filter(v => v != null).length;
        const why = [btcRes, ethRes]
          .filter((x): x is PromiseRejectedResult => x.status === 'rejected')
          .map(x => String(x.reason?.message ?? x.reason)).join('; ');
        reportHealth('sosovalue:etf-flows', 'market', got === 2,
          got === 2 ? 'btc + eth' : why || (got === 1 ? 'only one of btc/eth' : 'no data'),
          got);
      }

      /* btc/eth are now plain numbers in MILLIONS, or null.

         This DID need a client change and my first comment here claimed it did
         not. MarketProvider read four nested shapes off the raw payload
         (`btc?.data?.list?.[0]?.totalNetInflow` and friends); every one of them
         is undefined on a number, so the store would silently never have been
         set and the panel would have stayed exactly as broken as before, with
         the health table now green. Updated alongside this. */
      return NextResponse.json({ btc, eth, btcDays, ethDays }, { headers: PROXY_CACHE });
    }

    /* Table-driven passthrough (#238). Placed after the hand-written branches so
       none of their behaviour changes. */
    const entry = type ? PASSTHROUGH[type] : undefined;
    if (entry) {
      /* #1649 (security review): the VALUES are checked, not only the names, before anything is sent to an exchange - including by the
         Bybit fallbacks above, which read the same parameters. An odd value can make an exchange's firewall refuse this server, and a
         request sent on a caller's behalf must not carry anything but symbol lists, numbers and short codes. */
      for (const k of entry.params) {
        const v = req.nextUrl.searchParams.get(k);
        if (v != null && v !== '' && !PASSTHROUGH_VALUE.test(v)) return NextResponse.json({ error: `invalid ${k}` }, { status: 400 });
        if ((k === 'symbol' || k === 'symbols') && v != null && v !== '' && !symbolsTracked(v)) return NextResponse.json({ error: `invalid ${k}` }, { status: 400 });
        if (v != null && v !== '' && entry.allow?.[k] && !entry.allow[k].includes(v)) return NextResponse.json({ error: `invalid ${k}` }, { status: 400 });
      }
      const u = new URL(entry.url);
      for (const [k, v] of Object.entries(entry.fixed ?? {})) u.searchParams.set(k, v);
      for (const k of entry.params) {
        const v = req.nextUrl.searchParams.get(k);
        if (v != null && v !== '') u.searchParams.set(k, v);
      }

      /* Returns `viaFallback` alongside the body, not just the body, so a
       * CACHED read of a fallback-sourced response still reports its real
       * origin - the flag travels with whatever `cached()` stored, not just
       * with the call that produced it (#1237). */
      /* `json` is the FINISHED response text, serialised once when the entry is built and served as it is on every hit; NextResponse.json(body) re-serialised the whole object on every request (#1651). */
      const go = async (): Promise<{ json: string; viaFallback: boolean }> => {
        /* A type WITH a Bybit fallback gives its primary read only FALLBACK_AFTER_MS (counted from the call, so a wait for a free slot
           is part of it). Before this the fallback started only after the primary FAILED, which could be a 15 s slot wait plus a 15 s fetch:
           a chart or ticker waiting 30 s to be told what Bybit could have said in 300 ms. A primary that times out or throws now falls to
           the same fallback as one that answers an error; with no fallback the original error is rethrown unchanged. */
        const fbUrl = entry.bybitFallback?.buildUrl(req);
        let r: Response | null = null;
        let primaryFailure: unknown = null;
        try {
          r = await exchangeFetch(u, { cache: 'no-store', ...(fbUrl ? { signal: AbortSignal.timeout(FALLBACK_AFTER_MS) } : {}) });
        } catch (e) {
          if (!fbUrl) throw e;
          primaryFailure = e;
        }
        if (r?.ok) {
          /* THE BODY CAN BE LATE EVEN WHEN THE HEADERS WERE NOT (reliability leftover, PM 2026-11-17). The 3 s signal covers reading the body too, so a primary that answered 200 and then stalled mid-body aborted HERE, outside the try above, and the request failed without ever asking Bybit. A late or unreadable body now falls to the same fallback as a late or failed primary; with no fallback the original error is rethrown unchanged. */
          try {
            const body = await r.json();
            /* ROW 232: A BYBIT REFUSAL INSIDE AN HTTP 200 IS NOT AN ANSWER. Bybit answers its rate limit as 200 with retCode 10006 or 10018, and this
               route cached that body as data for the type's whole TTL: the first request of every pause, stored and served as an empty list. Any
               retCode other than 0 is now a refusal and never cached. The rate limit is raised as the 429 it is (the guard has already paused Bybit
               on it, lib/exchangeGuard.ts), so a Bybit-only type waits out the pause and reads once more like the others; any other code is a 502.
               The Bybit fallbacks of the Binance types already refuse such a body (their `convert` returns null without a list). */
            if (isBybitHost(entry.url)) {
              const rc = (body as { retCode?: unknown } | null)?.retCode;
              if (rc !== undefined && rc !== 0) {
                if (rc === 10006 || rc === 10018) throw new HttpStatusError(429, `${type} retCode ${rc} (429)`);
                const err = new Error(`${type} retCode ${String(rc)}`);
                (err as Error & { status?: number }).status = 502;
                throw err;
              }
            }
            return { json: JSON.stringify(entry.trim ? entry.trim(body, req.nextUrl.searchParams) : body), viaFallback: false };
          } catch (e) {
            if (!fbUrl) throw e;
            primaryFailure = e;
            r = null;
          }
        }

        /* FAIL LOUDLY (#228). Throwing means cached() stores nothing, so a ban
           is retried rather than pinned, and the caller gets a status instead
           of a plausible-looking empty body. */
        const err = r
          ? new Error(`${type} upstream ${r.status}`)
          : (primaryFailure instanceof Error ? primaryFailure : new Error(`${type} upstream unreachable`));
        if (r) (err as Error & { status?: number }).status = r.status;

        /* #1237: try Bybit before giving up, same shape #1240's klines route
           established - never splice, never fabricate, fail loud if the
           fallback also has nothing. */
        if (fbUrl) {
          try {
            const fr = await exchangeFetch(fbUrl, { cache: 'no-store' });
            if (fr.ok) {
              const converted = entry.bybitFallback!.convert(await fr.json());
              // #1249's rule: an empty/malformed fallback body is a failure,
              // not a success - `convert` already returns null for that, so
              // falling through to the original error is correct, not a bug.
              if (converted != null) return { json: JSON.stringify(converted), viaFallback: true };
            }
          } catch { /* Bybit fallback also failed - fall through to the original error */ }
        }
        throw err;
      };

      try {
        /* Keyed on the FULL resolved query, so two callers with different params
           cannot share an entry. ttlMs 0 skips the cache, for callers paginating
           a time range - their cursors are timestamps and would make the key
           space unbounded (#199). */
        /* A cursor in the REQUEST disables caching for that request only. */
        const paginating = CURSOR_PARAMS.some(k => {
          const v = req.nextUrl.searchParams.get(k);
          return v != null && v !== '';
        });
        const cacheable = entry.ttlMs > 0 && !paginating;

        /* AND AN UNCACHED PATH NEEDS ITS OWN, TIGHTER LIMIT.
         *
         * Skipping the cache to avoid unbounded keys creates the opposite
         * problem: every cursor request reaches the upstream, so an attacker can
         * walk arbitrary timestamps and turn this route into an amplifier
         * pointed at Binance and Bybit FROM OUR SERVER IP. That is not
         * hypothetical - #228 was Binance returning 418 (their ban code) to the
         * qa and staging egress IP for exactly this kind of volume, and it took
         * hours to clear on its own.
         *
         * The main 600/min limit is sized for cache READS, which cost nothing
         * upstream. This path costs a real upstream call every time, so it gets a
         * separate budget two orders of magnitude smaller. The only legitimate
         * caller is backtestEngine walking a backfill, which is a handful of
         * windows per run, not hundreds per minute. */
        if (paginating && !rateLimit(`proxy-cursor:${ip}`, 30, 60_000)) {
          return NextResponse.json(
            { error: 'Rate limit exceeded for paginated requests' }, { status: 429 },
          );
        }
        const cacheKey = `proxy:${type}:${u.search}`;
        const read = async () => cacheable
          ? (entry.swrMs ? await cachedRefresh(cacheKey, entry.ttlMs, entry.swrMs, go) : await cached(cacheKey, entry.ttlMs, go))
          : await go();
        /* ROW 232: A READ ONLY BYBIT CAN SERVE WAITS OUT THE GUARD'S SHORT BYBIT PAUSE, then reads once more (lib/bybitPauseWait.ts, the same rule
           as the klines route). Only for a type whose upstream is Bybit and that has no other source; every caller of those types gives a request
           15 s or more (or no limit). A type with a Bybit fallback, and every Binance or other type, is unchanged. This route holds no failure, so
           nothing else needs shortening. If Bybit pauses again, the second read's refusal goes to the catch below as before. */
        let result: { json: string; viaFallback: boolean };
        try {
          result = await read();
        } catch (e) {
          if (!(BYBIT_ONLY_TYPES.has(String(type)) && await waitOutBybitPause(e, req.signal))) throw e;
          result = await read();
        }
        /* An answer served past its TTL while a refresh runs keeps its TRUE age: the body is the one fetched then, and the headers say so. */
        const heldAt = cacheable && entry.swrMs ? cachedAt(cacheKey) : null;
        const servedStale = heldAt !== null && Date.now() - heldAt >= entry.ttlMs;
        return new NextResponse(result.json, {
          headers: {
            'Content-Type': 'application/json',
            ...(servedStale ? { 'x-data-stale': '1', 'x-data-age-ms': String(Date.now() - (heldAt as number)) } : {}),
            /* No longer than the server keeps this type: some are held 15 to 30 s (#1651). */
            ...(cacheable ? { 'Cache-Control': polledCacheControl(Math.min(300, entry.ttlMs / 1000)) } : {}),
            // #1237: the only way a caller (or QA) can tell this answer came
            // from the fallback rather than the primary upstream - a header,
            // not a body-shape change, matching #1240's klines route.
            ...(result.viaFallback ? { 'X-Data-Source': 'bybit-fallback' } : {}),
          },
        });
      } catch (e) {
        /* The last good body, when this entry allows it and the request was a cacheable one (same key as above). */
        const stale = entry.serveStaleMs && entry.ttlMs > 0 ? cachedPeek<{ json: string; viaFallback: boolean }>(`proxy:${type}:${u.search}`, entry.serveStaleMs) : null;
        if (stale) {
          return new NextResponse(stale.data.json, {
            headers: { 'Content-Type': 'application/json', 'x-data-stale': '1', 'x-data-age-ms': String(Date.now() - stale.ts) },
          });
        }
        const status = (e as Error & { status?: number }).status;
        return apiError('proxy', e, 502, status
          ? `${type} upstream returned ${status}`
          : 'Upstream unavailable', {}, { upstream: String(type).slice(0, 40) });
      }
    }

    return NextResponse.json({ error: 'Unknown type' }, { status: 400 });
  } catch (e) {
    return apiError('proxy', e, 500, 'Proxy fetch failed');
  }
}
