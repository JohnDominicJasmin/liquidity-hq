import { readFileSync } from 'fs';
import { join } from 'path';
import type { Page, Route } from '@playwright/test';
// The SAME deterministic generator the server-side stub uses (qa/server-intercept.mjs), so the
// browser socket and the server REST cannot drift. See qa/syntheticMarket.mjs.
import { synthCombinedFrame } from '../syntheticMarket.mjs';

/* Emit synthetic Binance combined-stream `@ticker` frames onto the price WebSocket, instead of
 * closing it. This is what lets a spec show deterministic live PRICES with no Binance from a US
 * runner (the direct browser socket is refused there), and it is reused by installMarketFixtures's
 * `socket: 'synthetic'` mode.
 *
 * The symbols come from the stream URL the app subscribed to (`streams=btcusdt@ticker/...`), so we
 * only emit what it asked for. The handler runs AFRESH for every socket the page opens, so when a
 * spec drops the socket and the app reconnects, the new socket is served and keeps emitting - which
 * is what makes the reconnect specs deterministic without a real venue.
 *
 * `priceOverride(symbolUpper)` lets a caller force a value (the market-scenarios sentinel) while
 * everything else stays generated. */
export async function installSyntheticSocket(
  page: Page,
  opts: { priceOverride?: (symUpper: string) => string | undefined; everyMs?: number; startDelayMs?: number } = {},
): Promise<void> {
  const everyMs = opts.everyMs ?? 1000;
  await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, (ws) => {
    let symbols: string[] = [];
    try {
      const streams = new URL(ws.url()).searchParams.get('streams') ?? '';
      symbols = streams.split('/').filter(s => s.includes('@ticker')).map(s => s.split('@')[0].toUpperCase()).filter(Boolean);
    } catch { /* fall through to the default below */ }
    if (symbols.length === 0) symbols = ['BTCUSDT', 'ETHUSDT'];
    const emit = () => {
      const now = Date.now();
      for (const sym of symbols) {
        let frame = synthCombinedFrame(sym, now);
        const override = opts.priceOverride?.(sym);
        if (override !== undefined) {
          const parsed = JSON.parse(frame) as { stream: string; data: Record<string, unknown> };
          parsed.data.c = override;
          frame = JSON.stringify(parsed);
        }
        try { ws.send(frame); } catch { /* socket gone between ticks */ }
      }
    };
    /* startDelayMs: the first frame (so the first price) comes this late, as when the live feed is slow to connect: the page's head must not move when the price lands. */
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => { emit(); timer = setInterval(emit, everyMs); };
    const first = opts.startDelayMs ? setTimeout(start, opts.startDelayMs) : (start(), undefined);
    const stop = () => { if (first) clearTimeout(first); if (timer) clearInterval(timer); };
    ws.onClose(stop);
    page.once('close', stop);   /* a socket whose page is closed with the context may never report onClose: its timer then ran on in the worker for the rest of the run (+3 timers per test, seen 2026-12-23) */
  });
}

/* Controllable market data — the thing `qa/TEST_GAPS.md` §1 says the suite has
 * never had.
 *
 * Every test in this suite runs against whatever the live market is doing, so
 * the product's own domain logic has never been asserted against a KNOWN input.
 * A green run means "nothing crashed given today's prices".
 *
 * This intercepts at the THIRD-PARTY boundary where it can, because Binance and
 * Bybit publish their payload shapes and we do not change them. Our own `/api`
 * shapes are ours to refactor, and pinning tests to them would turn every
 * internal change into a test failure. `/api/funding` is stubbed as well because
 * it is served from a route handler — the browser never sees the upstream call,
 * so there is no third-party request to intercept for that one.
 *
 * Recorded from production 2026-08-08. See `qa/FIXTURES.md` for the full
 * endpoint enumeration and why only some are recorded so far.
 */

const DIR = join(process.cwd(), 'qa', 'fixtures');

/** Filename for a recorded `/api/*` response.
 *
 *  EXPORTED SO THE RECORDER AND THE SERVER SHARE ONE FUNCTION. Two copies of a
 *  key-derivation rule drift invisibly: the recorder writes `proxy-fng.json`,
 *  the installer looks up `fng.json`, every lookup misses, and the suite goes
 *  quietly back to live data with nothing red to show for it. That is the same
 *  failure `_design-tokens.ts` avoids by importing the palette instead of
 *  transcribing it, and it is the failure this whole file is being rewritten to
 *  fix — so it does not get to reappear in the fix.
 *
 *  `/api/proxy?type=fng` → `proxy-fng`; `/api/market/snapshot` →
 *  `market-snapshot`; `/api/cmc?type=global` → `cmc-global`. */
export function fixtureKey(u: URL): string {
  const path = u.pathname.replace(/^\/api\//, '').replace(/\/+$/, '').replace(/\//g, '-');
  const type = u.searchParams.get('type');
  return type ? `${path}-${type}` : path;
}

/* Two directories, and the split is meaningful rather than historical.
 *
 * `qa/fixtures/`       — recorded from production 2026-08-08, trimmed by hand.
 * `qa/fixtures/proxy/` — captured by `_record-proxy.spec.ts`, verbatim.
 *
 * The `proxy-` prefix is what separates them, so a name can only ever resolve to
 * one file; there is no precedence rule to get wrong because the two sets cannot
 * collide. Keeping them apart also keeps the provenance readable: anything under
 * `proxy/` can be regenerated by re-running the recorder, and anything above it
 * cannot. */
const RECORDED_DIR = join(DIR, 'proxy');

function load(name: string): { _url: string; _status: number; body: unknown } {
  const dir = name.startsWith('proxy-') ? RECORDED_DIR : DIR;
  return JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
}

/** A scenario transforms a recorded payload into the market state under test. */
export type Scenario =
  | 'as-recorded' | 'funding-positive' | 'funding-negative' | 'upstream-500'
  /* Rewrites every coin's last price to a sentinel the live market cannot
   * produce. Exists ONLY so the price-pinning control can fail.
   *
   * The `as-recorded` fixture was captured from the live market on the day it
   * was recorded, so "the recorded BTC price is on screen" was ALSO true of a
   * completely unfixtured run that day — a control that could not fail yet, and
   * would only have become decisive once the market moved. That is a test which
   * has never been tested, dressed as a passing one. */
  | 'price-sentinel';

type FundingBody = { data: Array<{ coin: string; binance: number; bybit: number; nextFundingMs: number }>; ts: number };

/** Flip every funding rate negative, preserving magnitude and shape.
 *
 *  Magnitude is preserved deliberately: a scenario that also changes how LARGE
 *  the number is tests two things at once, and a failure would not say which. */
function fundingSigned(body: FundingBody, sign: -1 | 1): FundingBody {
  return {
    ...body,
    data: body.data.map(d => ({
      ...d,
      binance: sign * (Math.abs(d.binance) || 0.0001),
      bybit: sign * (Math.abs(d.bybit) || 0.0001),
    })),
  };
}

type BinanceFundingRow = { symbol: string; fundingTime: number; fundingRate: string; markPrice: string; rateType: string };
type PremiumIndexRow = { symbol: string; markPrice: string; lastFundingRate: string; nextFundingTime: number };

/* premiumIndex is what actually reaches the screen.
 *
 * Three controls proved it: transforming `/api/funding` changed nothing, and
 * even forcing every `fapi/v1/fundingRate` row positive left all 18 rendered
 * rates negative. This endpoint was the one skipped during recording because it
 * returns 857 symbols at 190KB - so the gap sat exactly where the shortcut was
 * taken. Trimmed to the 48 symbols the app displays: 10KB. */
function premiumIndexSigned(rows: PremiumIndexRow[], sign: -1 | 1): PremiumIndexRow[] {
  return rows.map(r => {
    const mag = Math.abs(parseFloat(r.lastFundingRate)) || 0.0001;
    return { ...r, lastFundingRate: (sign * mag).toFixed(8) };
  });
}

/** Binance's own funding history, negated.
 *
 *  This is the one that actually reaches the screen. `/api/funding` is a
 *  different surface, and transforming only that produced a `funding-negative`
 *  scenario where the rendered rates were unchanged — the test passed against
 *  the recorded payload's own mix of signs (9 of 42 rows are already negative)
 *  and proved nothing. Caught by a negative control, not by the test. */
function binanceFundingSigned(rows: BinanceFundingRow[], sign: -1 | 1): BinanceFundingRow[] {
  return rows.map(r => {
    const mag = Math.abs(parseFloat(r.fundingRate)) || 0.0001; // never 0: sign must be observable
    return { ...r, fundingRate: (sign * mag).toFixed(8) };
  });
}

type BybitFundingBody = { retCode: number; retMsg: string; result: { category: string; list: Array<{ symbol: string; fundingRate: string; fundingRateTimestamp: string }> } };

/* THE endpoint the /funding page actually renders. Found by tracing every
 * request the page makes and diffing against what was intercepted — after four
 * wrong guesses (`/api/funding`, `fapi/v1/fundingRate`, `premiumIndex`, and a
 * non-symmetric transform). `/api/funding` is not even requested by this page.
 *
 * The lesson is cheaper than the four attempts: when a controlled input does not
 * reach the screen, enumerate what the page requests. Do not reason about which
 * endpoint it "should" be. */
function bybitFundingSigned(body: BybitFundingBody, sign: -1 | 1): BybitFundingBody {
  return {
    ...body,
    result: {
      ...body.result,
      list: body.result.list.map(r => {
        const mag = Math.abs(parseFloat(r.fundingRate)) || 0.0001;
        return { ...r, fundingRate: (sign * mag).toFixed(8) };
      }),
    },
  };
}

type BybitTickersBody = { result: { list: Array<{ symbol: string; fundingRate: string }> } };

/* THE funding source. `components/MarketProvider.tsx` `fetchBybit()` calls this
 * endpoint and sets `fundingRate` from each ticker; `useMarket()` serves that to
 * /funding.
 *
 * Skipped during recording for size (805 symbols, 600KB). Trimmed to the 49 the
 * app uses it is 37KB - and the trim is complete: all 49 symbols `BYBIT_SYMS`
 * expects are present, none missing.
 *
 * Found by blocking all 200 intercepted requests and observing the page was
 * unchanged, which ruled out every intercepted route at once. Five prior guesses
 * at "which endpoint" each cost a run and proved nothing. */
function bybitTickersSigned(body: BybitTickersBody, sign: -1 | 1): BybitTickersBody {
  return {
    ...body,
    result: {
      ...body.result,
      list: body.result.list.map(r => {
        const mag = Math.abs(parseFloat(r.fundingRate)) || 0.0001;
        return { ...r, fundingRate: (sign * mag).toFixed(8) };
      }),
    },
  };
}

/** Serve recorded market data instead of the live market.
 *
 *  Returns `count` (routes fulfilled) and `byKey` (which ones), so a spec can
 *  FAIL when the endpoint UNDER TEST was not intercepted. `count > 0` alone is
 *  not enough: it was satisfied by an unrelated route while the values on screen
 *  still came from elsewhere. */
export async function installMarketFixtures(
  page: Page,
  scenario: Scenario = 'as-recorded',
  opts: { socket?: 'closed' | 'synthetic' } = {},
) {
  /* PER-SCENARIO SOCKET MODE (PM ruling, 2026-11-12). `closed` keeps the historical behaviour: the
     price socket is closed so the app falls to restPoll - which is the path the sentinel test exists
     to prove, so its `proxy-binance-24hr > 0` assertion is NOT weakened to fit the fixture.
     `synthetic` emits generator frames instead, for specs that need live prices on screen (and for
     the reconnect specs). Default stays `closed` so every existing caller is unchanged. */
  const socketMode = opts.socket ?? 'closed';
  const served: { count: number; byKey: Record<string, number> } = { count: 0, byKey: {} };

  const fulfil = async (route: Route, name: string, transform?: (b: unknown) => unknown) => {
    const fx = load(name);
    served.count++;
    served.byKey[name] = (served.byKey[name] ?? 0) + 1;
    if (scenario === 'upstream-500') {
      // Upstream failure is a first-class scenario: TEST_GAPS §1 notes the app's
      // behaviour when its data source fails has never been tested, and it is
      // the failure most likely to happen in public.
      return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"upstream"}' });
    }
    const body = transform ? transform(fx.body) : fx.body;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  };

  /* CLOSE THE PRICE SOCKET. Without this line the function's name is a lie.
   *
   * `MarketProvider.tsx:90` fills `store.coins` from
   * `wss://stream.binance.com:9443/stream?streams=…`, and `page.route` cannot
   * see a WebSocket. So every run that called itself fixtured has been taking
   * LIVE prices — and everything derived from them — while controlling only the
   * secondary HTTP endpoints. Seven spec files, since this file was written.
   *
   * Closing it moves the app onto `restPoll()`, which IS interceptable and is
   * now served from `proxy-binance-24hr`. The app treats that as its documented
   * backup feed rather than as an error state, so this pins the data without
   * putting the page into a failure mode.
   *
   * `!forceOrder@arr` (line 1208) is the liquidation stream and is closed for
   * the same reason: unclosed, it keeps pushing live events into a run that
   * claims to be deterministic. */
  /** Implausible on purpose: no real BTC print rounds to this. */
  const SENTINEL_PRICE = '11111.11';

  if (socketMode === 'synthetic') {
    /* The sentinel scenario forces the price through the socket too, so it reaches the screen the
       same deterministic way every other coin does. */
    await installSyntheticSocket(page, scenario === 'price-sentinel' ? { priceOverride: () => SENTINEL_PRICE } : {});
  } else {
    await page.routeWebSocket(/stream\.binance\.com|fstream\.binance\.com/, ws => ws.close());
  }

  const sign: -1 | 1 | null =
    scenario === 'funding-negative' ? -1 : scenario === 'funding-positive' ? 1 : null;

  await page.route('**/api/funding**', r =>
    fulfil(r, 'lhq-funding', sign ? (b) => fundingSigned(b as FundingBody, sign) : undefined));
  await page.route('**/api/market/rsi**', r => fulfil(r, 'lhq-market-rsi'));

  /* `/api/market/funding-rate` — the source /funding actually charts, and the
   * one this file missed entirely until 2026-08-11.
   *
   * `app/funding/page.tsx:40` fetches it on mount and charts the result. It was
   * invisible while the page ALSO called Bybit directly and that call dominated
   * what rendered; #242 moved the direct call behind the proxy, and the moment it
   * stopped competing, this route's LIVE data showed through untouched. The
   * `funding-negative` scenario then rendered 39 positive rates and said so.
   *
   * The header of this file says our own `/api` shapes are ours to refactor and
   * pinning to them turns internal changes into test failures. That still holds -
   * which is why this does NOT serve a recorded fixture. It fetches the real
   * response and negates every `fundingRate` in place, so the shape stays
   * whatever the route currently returns and cannot drift.
   *
   * Only intercepted when a sign scenario is active. `as-recorded` wants real
   * data and `upstream-500` is about third-party failure, not ours. */
  if (sign) {
    await page.route('**/api/market/funding-rate**', async (route) => {
      const res = await route.fetch();
      const json = await res.json() as { data?: Record<string, Array<{ fundingRate: string; fundingTime: number }>> };
      const data: Record<string, Array<{ fundingRate: string; fundingTime: number }>> = {};
      for (const [sym, rows] of Object.entries(json.data ?? {})) {
        data[sym] = rows.map(r => {
          const mag = Math.abs(parseFloat(r.fundingRate)) || 0.0001;  // never 0: the sign must be observable
          return { ...r, fundingRate: (sign * mag).toFixed(8) };
        });
      }
      served.count++;
      served.byKey['lhq-market-funding-rate'] = (served.byKey['lhq-market-funding-rate'] ?? 0) + 1;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...json, data }) });
    });
  }
  /* THE SNAPSHOT SEED IS WHAT SETS THE FIRST ON-SCREEN PRICE, so the sentinel has to ride it too.
     `MarketProvider` seeds `coins[id].price` from THIS response's `ticker` at mount (before the
     socket or restPoll), and its `price == null` guard means once seeded, nothing else - including
     restPoll's sentinel on proxy-binance-24hr - ever overwrites it. So rewriting only the 24hr proxy
     left the recorded snapshot price winning and the sentinel never showed. Rewrite the snapshot's
     own ticker prices for the sentinel scenario as well, through the SAME path that sets the price. */
  await page.route('**/api/market/snapshot**', r => fulfil(r, 'lhq-market-snapshot',
    scenario === 'price-sentinel'
      ? (b) => {
          const body = b as { ticker?: Record<string, { price?: number } | null> };
          for (const v of Object.values(body.ticker ?? {})) if (v && v.price != null) v.price = Number(SENTINEL_PRICE);
          return body;
        }
      : undefined));
  await page.route('**fapi.binance.com/fapi/v1/fundingRate**', r =>
    fulfil(r, 'binance-fundingRate', sign ? (b) => binanceFundingSigned(b as BinanceFundingRow[], sign) : undefined));
  await page.route('**fapi.binance.com/fapi/v1/premiumIndex**', r =>
    fulfil(r, 'binance-premiumIndex', sign ? (b) => premiumIndexSigned(b as PremiumIndexRow[], sign) : undefined));
  await page.route('**api.bybit.com/v5/market/funding/history**', r =>
    fulfil(r, 'bybit-funding-history', sign ? (b) => bybitFundingSigned(b as BybitFundingBody, sign) : undefined));
  await page.route('**/v5/market/tickers**', r =>
    fulfil(r, 'bybit-tickers', sign ? (b) => bybitTickersSigned(b as BybitTickersBody, sign) : undefined));
  await page.route('**api.bybit.com/v5/market/kline**', r => fulfil(r, 'bybit-kline'));
  await page.route('**api.bybit.com/v5/market/open-interest**', r => fulfil(r, 'bybit-open-interest'));

  /* The remaining third-party surface. Enumerated by measuring all 32 routes in
   * ROUTES: 17 distinct endpoints, and 29 of 32 routes call at least one -
   * MarketProvider mounts on every page, so /about and /privacy are as chatty as
   * /arena. There is no "static routes only" subset.
   *
   * Pass-through, no transform: these exist so the contrast sweep stops
   * depending on live market state, not to assert anything about their values.
   * Large payloads are trimmed to the first 40-60 entries - shape is what the
   * app parses, volume is not. */
  await page.route('**/v5/market/account-ratio**', r => fulfil(r, 'bybit-account-ratio'));
  await page.route('**/v5/market/recent-trade**', r => fulfil(r, 'bybit-recent-trade'));
  /* THE CVD SWEEP NOW ASKS OUR OWN ROUTE FOR A SUMMARY (#2422, #1651): GET /api/market/agg-trades?limit=200&shape=summary, and reads data[SYM] = { buyVol, sellVol, maxId, whales: [{ a, m, q, p }] }
     (the raw trades are still served without shape=summary, for an older tab). A fixed literal here, NOT computed from the trades with the app's own summariser: a stand-in that runs the code under test can
     only agree with it. Symbols are the sweep's Binance set. */
  await page.route('**/api/market/agg-trades**', route => {
    served.count++;
    served.byKey['agg-trades-summary'] = (served.byKey['agg-trades-summary'] ?? 0) + 1;
    if (scenario === 'upstream-500') return route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"upstream"}' });
    if (!/[?&]shape=summary/.test(route.request().url())) return route.fallback();
    const sym = (buyVol: number, sellVol: number, maxId: number) => ({ buyVol, sellVol, maxId, whales: [] as Array<{ a: number; m: boolean; q: number; p: number }> });
    const data = { BTCUSDT: sym(120.5, 98.25, 1_000_200), ETHUSDT: sym(2_400, 2_150, 900_200), SOLUSDT: sym(31_000, 29_500, 800_200), BNBUSDT: sym(410, 390, 700_200), XRPUSDT: sym(910_000, 880_000, 600_200),
      DOGEUSDT: sym(3_100_000, 3_000_000, 500_200), ADAUSDT: sym(540_000, 520_000, 400_200), AVAXUSDT: sym(9_800, 9_100, 300_200), LINKUSDT: sym(21_000, 20_000, 200_200) };
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data, ok: Object.keys(data).length, total: Object.keys(data).length, ts: Date.now() }) });
  });
  await page.route('**api.binance.com/api/v3/aggTrades**', r => fulfil(r, 'binance-aggTrades'));
  await page.route('**api.binance.com/api/v3/klines**', r => fulfil(r, 'binance-klines'));
  await page.route('**api.binance.com/api/v3/depth**', r => fulfil(r, 'binance-depth'));
  await page.route('**fapi.binance.com/fapi/v1/klines**', r => fulfil(r, 'binance-fapi-klines'));
  await page.route('**futures/data/openInterestHist**', r => fulfil(r, 'binance-oi-hist'));
  await page.route('**futures/data/globalLongShortAccountRatio**', r => fulfil(r, 'binance-global-lsr'));
  await page.route('**futures/data/topLongShortPositionRatio**', r => fulfil(r, 'binance-top-lsr'));
  await page.route('**alternative.me/fng**', r => fulfil(r, 'alternative-fng'));
  await page.route('**deribit.com/api/v2/public/get_book_summary_by_currency**', r => fulfil(r, 'deribit-book-summary'));

  /* ── EVERY PATTERN ABOVE MATCHES A CALL THE BROWSER NO LONGER MAKES ─────────
   *
   * #238/#242 moved all of it behind `/api/proxy?type=...`, and the upstream
   * fetch now happens SERVER-SIDE where `page.route` cannot reach. So the
   * browser requests `/api/proxy?type=bybit-tickers`, nothing above matches, and
   * the fixture never fires.
   *
   * That is how it surfaced: `market-scenarios` failed with
   *
   *     bybit tickers was not intercepted - the rates on screen are live data
   *     served.byKey['bybit-tickers'] = 0
   *
   * The spec's own control caught it. Without that guard these would have gone
   * on "passing" against whatever the live market happened to be doing, which is
   * the failure this file exists to prevent.
   *
   * The patterns above are KEPT rather than replaced. They are now a tripwire: if
   * any of them ever fires again, a direct browser->exchange call has come back
   * and #238 has regressed. `byKey` names which one, so the regression arrives
   * labelled.
   *
   * Fixture bodies need no change. `/api/proxy` is a passthrough - it returns
   * `r.json()` from the upstream verbatim - so the recorded exchange payload is
   * exactly what the proxy would have served. */
  const PROXY_FIXTURES: Array<[type: string, key: string, transform?: (b: unknown) => unknown]> = [
    ['bybit-tickers',   'bybit-tickers',         sign ? (b) => bybitTickersSigned(b as BybitTickersBody, sign) : undefined],
    ['funding-history', 'bybit-funding-history', sign ? (b) => bybitFundingSigned(b as BybitFundingBody, sign) : undefined],
    ['funding-rate-1',  'binance-fundingRate',   sign ? (b) => binanceFundingSigned(b as BinanceFundingRow[], sign) : undefined],
    ['premium-index',   'binance-premiumIndex',  sign ? (b) => premiumIndexSigned(b as PremiumIndexRow[], sign) : undefined],
    ['open-interest-1', 'bybit-open-interest'],
    ['account-ratio-1', 'bybit-account-ratio'],
    ['recent-trade',    'bybit-recent-trade'],
    ['depth',           'binance-depth'],
    ['oi-hist',         'binance-oi-hist'],
    ['lsr-global',      'binance-global-lsr'],
    ['lsr-top',         'binance-top-lsr'],
    ['fng',             'alternative-fng'],
    ['deribit-book',    'deribit-book-summary'],

    /* ── THE FOUR THAT WERE GOING LIVE, AND THE ONE THAT MATTERS ──────────────
     *
     * Computed rather than eyeballed: browser-called proxy types minus
     * intercepted ones came to exactly four — `binance-24hr`, `etf`,
     * `llama-stables`, `trends`.
     *
     * `binance-24hr` IS #439. It is `restPoll()` in `MarketProvider.tsx:169`,
     * the fallback that fills `store.coins` when the price WebSocket is down —
     * which in CI it always is. Unintercepted, it went to the live network,
     * failed, left `store.coins` empty, and the Arena evidence grid (a pure
     * function over `CoinData`) rendered nothing. I spent five attempts blaming
     * `lib/arenaEvidence.ts` for a value that never arrived.
     *
     * Recorded with the socket deliberately blocked, because that is the state
     * CI runs in — see the header of `_record-proxy.spec.ts`. */
    ['binance-24hr',    'proxy-binance-24hr',
      scenario === 'price-sentinel'
        ? (b) => (b as Array<Record<string, string>>).map(r => ({ ...r, lastPrice: SENTINEL_PRICE }))
        : undefined],
    ['etf',             'proxy-etf'],
    ['llama-stables',   'proxy-llama-stables'],

    /* `trends` IS STILL LIVE, DELIBERATELY LISTED AS ABSENT RATHER THAN OMITTED.
     *
     * It never fired during three recording runs across `/`, `/arena`,
     * `/dashboard`, `/markets` and `/funding`, so there is nothing on disk to
     * serve and I will not hand-write one — a fixture typed from reading the
     * route asserts my reading of the route, which is the error this file spent
     * the day recovering from.
     *
     * Named here so the gap is visible in the list it is missing from. An
     * endpoint that is silently absent looks exactly like one that is covered. */
  ];

  for (const [type, key, transform] of PROXY_FIXTURES) {
    /* Anchored on a `&` or end-of-string so `type=funding-history` cannot be
       satisfied by `type=funding-rate-1` or vice versa - the two share a prefix
       and a loose pattern would silently serve the wrong fixture. */
    await page.route(
      new RegExp(`/api/proxy\\?(?:[^#]*&)?type=${type}(?:&|$)`),
      r => fulfil(r, key, transform),
    );
  }

  return served;
}

/* THE NEWS BAR AS A VISITOR SEES IT (PM 2026-12-24: two faults in the new Arena, the bar over the top of the page and the toolbar over Quick Research, were not caught because no spec made the bar appear).
 * The bar (components/NewsTicker) shows when a red (2 h) or amber (1 h) news row exists; the page reads the news table from the database's REST host, so the read is answered here with ONE red row
 * published two minutes ago (the same interception news-ticker-buttons-3527 uses). Nothing is written anywhere. `delayMs` holds the answer back so the bar ARRIVES after the page has painted.
 * Needs the app's database host in the page (a local build): on a deployed site the read goes to a host this cannot name, so a spec using it skips there. Call it BEFORE the first goto. */
export async function installNewsBar(page: Page, opts: { delayMs?: number; headline?: string; dismissed?: boolean } = {}): Promise<() => number> {
  const row = { dedup_key: 'qa-news-bar-fixture-1', headline: opts.headline ?? 'Bitcoin ETF outflows deepen as Fed holds rates, liquidations top $400M', source: 'QA Fixture', published_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(), severity: 'red', cat: 'markets', link: null, image: null };
  /* dismissed: the visitor closed the bar earlier (a dismissal stamp newer than the row), so the data is there but the bar must not show and the page must be as if there were none. */
  await page.addInitScript((d) => { try { if (d) localStorage.setItem('lhq_ticker_dismissed_ts', '99999999999'); else localStorage.removeItem('lhq_ticker_dismissed_ts'); } catch { /* private */ } }, !!opts.dismissed);
  let hits = 0;
  await page.route((u) => u.href.includes('/rest/v1/') && /\/(?:lhq_(?:dev_)?)?news$/.test(u.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    hits++;
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row]) });
  });
  return () => hits; /* how many news reads were answered: 0 means the interception never matched (a red then says so instead of "no bar") */
}

/* LIQUIDATION ROWS SO THE CHART'S LIQ BUTTON IS THERE, AS ON THE LIVE SITE (PM 2026-12-24: the local database has none, so the Liq button, one of the toolbar's widest, never showed in any run, and a toolbar that fits without it may not fit with it).
 * The page reads stored liquidation events from the database REST host (components/LiqFeed readStored: coin, side, usd, price, source, ts, per_token); the read is answered here with 40 rows for BTC and ETH over the last 20 hours,
 * spread around the synthetic price, so the Liq button shows. `delayMs` holds the answer back so the button ARRIVES after the page has painted (a toolbar that goes from one row to two when it does shows up as layout shift).
 * Returns a counter of the reads answered (0 means the interception never matched). Call BEFORE the first goto. Nothing is written anywhere. */
export async function installLiqRows(page: Page, opts: { delayMs?: number } = {}): Promise<() => number> {
  const now = Date.now();
  const rows = Array.from({ length: 40 }, (_, i) => ({ coin: i % 4 === 3 ? 'ETH' : 'BTC', side: i % 2 ? 'long' : 'short', usd: 40_000 + ((i * 37_000) % 900_000), price: i % 4 === 3 ? 2_300 + ((i * 17) % 200) : 44_000 + ((i * 197) % 7_000), source: i % 3 ? 'BN' : 'BB', ts: now - (i + 1) * 28 * 60 * 1000 }));
  let hits = 0;
  await page.route((u) => u.href.includes('/rest/v1/') && /\/(?:lhq_(?:dev_)?)?liq_events$/.test(u.pathname), async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    hits++;
    if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));
    const offset = Number(new URL(route.request().url()).searchParams.get('offset') ?? 0);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(offset > 0 ? [] : rows) });
  });
  return () => hits;
}
