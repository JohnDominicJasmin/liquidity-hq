import { deadlineSignal } from './deadlineSignal.ts';
// Candle source for every signal the app fires on.
//
// Extracted from app/api/telegram/alert so the /alerts "Check Alerts Now"
// preview evaluates EXACTLY the same bars the alert cron does. A preview that
// sourced its candles differently would answer a subtly different question
// than the one the user is asking ("what would my alerts say right now"), and
// the disagreement would be invisible - two plausible-looking numbers with no
// way to tell which one the cron will act on.
//
// Binance-first with a Bybit fallback for Bybit-only coins (e.g. HYPE), which
// matches how the Arena chart itself sources candles (lib/useEMAStrategy.ts) -
// a gap the old Binance-only checkEMASetup silently had.
import { BINANCE_SYMS, BYBIT_SYMS, OKX_SYMS, coinRow, symbolDenominationFactor } from '@/lib/coins';
import { historyEnds } from './strategies/types.ts';
import { OKX_MAX_LIMIT, okxBarForBinanceInterval, okxCandlesParams, parseOkxCandles } from './okx.ts';
import type { OHLCV } from '@/lib/strategyCore';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { exchangeFetch, type ExchangeCaller } from './exchangeGuard.ts';
import { VISITOR_CANDLE_READ_MS } from './chartSync.ts';
/** How long a job's read of Binance futures may take before the next venue is asked; a visitor's read takes VISITOR_CANDLE_READ_MS. */
const JOB_CANDLE_READ_MS = 9_000;
import { candleVenues, type CandleVenue } from './candleMarket.ts';
import { dayWindow, mergeDayWindow, needsDayWindow } from './dayWindow.ts';

export const EMA_SIGNAL_TFS = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d'] as const;
export type EMASignalTF = typeof EMA_SIGNAL_TFS[number];

const BYBIT_TF_INTERVAL: Record<EMASignalTF, string> = {
  '1m': '1', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120', '4h': '240', '1d': 'D',
};

const TF_MS: Record<EMASignalTF, number> = {
  '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '1h': 3_600_000, '2h': 7_200_000, '4h': 14_400_000, '1d': 86_400_000,
};

/** The candles that have CLOSED by `nowMs`: one that opened at `time` closes at time + one timeframe. Binance and Bybit both return the
 *  still-forming candle last. An EMA alert built on it could fire on a close that never happened - a candle above EMA50 mid-way that
 *  then closed back below - and a sent message cannot be taken back (owner decision 2026-10-22, QA's #1651 finding 2). So alerts, and the
 *  /alerts preview that predicts them, judge closed candles only. The Arena chart still draws its live marker on the forming candle. */
export function closedCandles(candles: readonly OHLCV[], tf: EMASignalTF, nowMs = Date.now()): OHLCV[] {
  return candles.filter(c => c.time + TF_MS[tf] <= nowMs);
}

/** Coins not listed on Binance perp - use Bybit for klines, open interest and
 *  whale checks. Exported because the alert cron's OI/whale paths need the same
 *  "is this a Bybit-only coin" answer this file uses for candles. */
export const BYBIT_KLINE_SYMS: Record<string, string> = Object.fromEntries(
  Object.entries(BYBIT_SYMS).filter(([c]) => !BINANCE_SYMS[c])
);

/** Returns [] rather than throwing: one coin's feed failing must never take
 *  down a whole alert run, and the callers all treat an empty series as
 *  "nothing to say about this coin this tick".
 *
 *  That tolerance is exactly why this needs health reporting. If Binance
 *  started refusing Render's IP, every EMA and structure signal in the app
 *  would quietly stop - no error, no alert, no empty state anywhere, just a
 *  cron that reports `fired=0` forever and looks like a calm market. This is
 *  the single funnel both the alert cron and /api/alerts/preview go through,
 *  so one hook covers every signal the product fires on.
 *
 *  Reported per exchange, not per coin: a per-coin source would put ~50 rows on
 *  the /ops card that all fail together, and the question anyone actually has
 *  is "is Binance answering us". A coin with no symbol on either exchange is
 *  NOT a failure - there is nothing to ask - so it reports nothing at all. */
/** Shared Bybit fetch, used both as the primary source for Bybit-only coins
 *  and as the #1077 failover for Binance-listed coins whose Binance fetch
 *  failed. `healthSource` distinguishes the two in /ops - 'bybit:klines' for
 *  genuinely Bybit-primary coins (unchanged from before #1077), vs
 *  'bybit:klines-fallback' when this is standing in for a failed Binance -
 *  so a spike in the fallback key alone is visible as "Binance is down",
 *  never conflated with Bybit's own normal traffic. */
/** Bybit serves at most 1000 candles per call (its kline docs). */
const BYBIT_PAGE = 1000;

async function fetchFromBybit(bySym: string, tf: EMASignalTF, healthSource: string, limit = 300): Promise<OHLCV[]> {
  try {
    const page = async (n: number): Promise<Response> => exchangeFetch(
      `https://api.bybit.com/v5/market/kline?category=linear&symbol=${bySym}&interval=${BYBIT_TF_INTERVAL[tf]}&limit=${n}`,
      { cache: 'no-store', signal: deadlineSignal(9_000) }
    );
    const res = await page(Math.min(limit, BYBIT_PAGE));
    if (!res.ok) {
      reportHealth(healthSource, 'market', false, `HTTP ${res.status}`);
      return [];
    }
    const d = await res.json() as { result?: { list?: string[][] } };
    const list = [...(d.result?.list ?? [])].reverse();
    /* A WINDOW THAT MUST REACH 00:00 UTC (VWAP reclaim at 1m, up to 1442 candles) is the newest 1000 plus, only when the day's start is older than them, ONE fixed window from 00:00 UTC (lib/dayWindow.ts), the same request all evening, merged by candle time and dropped when a candle is missing between the parts: then the day's start is unknown and the strategy waits (types.ts historyEnds). Same rule as the browser reader, so the AI read and the chart build the line from the same candles. */
    const tfMs = TF_MS[tf];
    if (limit > BYBIT_PAGE && list.length > 0 && needsDayWindow(+list[0][0], BYBIT_PAGE, list.length, tfMs, Date.now())) {
      try {
        const w = dayWindow(tfMs, Date.now());
        const r2 = await exchangeFetch(
          `https://api.bybit.com/v5/market/kline?category=linear&symbol=${bySym}&interval=${BYBIT_TF_INTERVAL[tf]}&limit=${w.limit}&start=${w.start}&end=${w.end}`,
          { cache: 'no-store', signal: deadlineSignal(9_000) }
        );
        if (r2.ok) {
          const oldRows = [...(((await r2.json()) as { result?: { list?: string[][] } }).result?.list ?? [])].reverse();
          const merged = oldRows.length ? mergeDayWindow(list.map(k => ({ time: +k[0], k })), oldRows.map(k => ({ time: +k[0], k })), tfMs, Date.now()) : null;
          if (merged) list.splice(0, list.length, ...merged.map(x => x.k));
        }
      } catch { /* the first page stands */ }
    }
    // 1000PEPEUSDT / 1000BONKUSDT quote per 1000 tokens. Without this the EMA
    // and structure signals built from these candles carried entry/SL/TP and
    // swing levels 1000x the price shown everywhere else in the app - the
    // Telegram alert said PEPE entry $0.0027 while the ticker said $0.0000027 -
    // and lhq_alert_fires stored price_at_fire in whichever unit the rule
    // happened to use, so outcome maths compared different scales.
    //
    // Price fields only. Volume on a 1000x contract is in units of 1000 tokens,
    // but every use of it here is a RATIO against the same series' own average
    // (see lib/priceAction), so a constant factor cancels and rescaling it
    // would only invite confusion about what the number means.
    const pf = symbolDenominationFactor(bySym);
    const out = list.map(k => ({
      time: +k[0], open: +k[1] * pf, high: +k[2] * pf, low: +k[3] * pf, close: +k[4] * pf, volume: +k[5],
    }));
    reportHealth(healthSource, 'market', out.length > 0,
      out.length > 0 ? `${out.length} candles` : 'no candles', out.length);
    return out;
  } catch (e) {
    reportHealth(healthSource, 'market', false, healthError(e));
    return [];
  }
}

/* ── CLOSED-CANDLE CACHE (#1651) ───────────────────────────────────────────────────────────────
 *
 * WHY: the Telegram alert pass runs every 5 minutes and made 299 exchange calls each time -
 * measured on production 2026-11-08, where it tripped Bybit's rate limiter twice and the breaker
 * took every Bybit call out for 10 then 20 minutes. Three consecutive passes reported `fired=0`,
 * so a paying user's alerts were silently off for ~25 minutes with nothing but a log line saying so.
 *
 * Most of those calls could not have returned anything new. A 1h candle closes twelve times slower
 * than the pass runs, so eleven of every twelve fetches re-ask for a series that cannot have changed.
 *
 * THE KEY IS THE CANDLE BOUNDARY, NOT A TTL. `bucket` is the open time of the candle currently
 * forming, so the entry is valid for exactly as long as the closed series behind it is: when a new
 * candle closes the bucket changes and the key misses. No clock skew, no stale window to tune, and
 * `closedCandles()` filters the same way it always did.
 *
 * ONLY SAFE BECAUSE EVERY CALLER READS CLOSED CANDLES. All three - the alert route's EMA-signal and
 * structure scans and /api/alerts/preview - wrap this in `closedCandles(...)`. The alert route's
 * OTHER two exchange paths deliberately do NOT come through here and must not: the frame scan reads
 * `ohlc[ohlc.length - 1]`, the forming candle, to evaluate its %-move threshold, and the RSI scan
 * takes `price` from the live candle one line below its closed `rsi` read. Caching either would
 * change when alerts fire or quote a stale price as current. If a future caller needs the forming
 * candle, it must not use this function.
 *
 * A FAILED FETCH IS NEVER CACHED. `fetchRibbonCandles` returns [] for a refused or empty response,
 * and storing that would turn one upstream blip into a whole candle period of silence - the outage
 * this change exists to shorten, made longer and harder to see. Only a non-empty result is kept. */
/* ONE CANDLE SET PER COIN AND TIMEFRAME (#1651, PM 2026-12-24, step 1 of the candle-source plan).
 *
 * Every caller of this file - the Telegram EMA and structure scans, /api/alerts/preview, the AI read's strategy call, the strategy track record, the Grok read - used to fetch its own series
 * (its own limit, its own moment, its own venue when one failed), so two of them could look at different candles for the same coin and timeframe. Now ONE set is held per coin, timeframe and candle, and
 * each caller gets the last N of it. Within one candle the callers hold the same closed bars, from one venue. NOT STRICTLY ONE ARRAY FOR THE WHOLE CANDLE: in the first minute after a close a late bar can still replace
 * the set (a venue that had not rolled over is asked again after BAR_RETRY_MS, and a longer read can replace a shorter one), so two callers a few seconds apart can hold different sets; after that minute the set is fixed for the candle.
 *
 * SIZE GROWS ON DEMAND. The normal set asks for BASE_SET_LIMIT (499: Binance futures weight 2, memory about 45 KB a series, covers the 300 and 400 readers). A caller that needs more (ema_cross and vwap_reclaim want 1000)
 * makes ONE longer read from the SAME venue and replaces the entry, so the shorter readers get the tail of the same series. If that venue refuses or is not ready for the longer read, a FULL set is taken from the next
 * venue for everybody and the switch is recorded; two venues are never held side by side for one key, and a refused longer read is not asked again for LONG_RETRY_MS.
 *
 * VENUE ORDER IS ONE CONSTANT (CANDLE_VENUE_ORDER): Binance futures, then Bybit, then OKX (the coin's one market, lib/candleMarket.ts candleVenues, row 366), the order these callers already had (OKX is new and is asked only when both others returned nothing). Every set says which
 * venue answered. Changing the order is a one-line change here.
 *
 * THE BUCKET EDGE: in the seconds after a candle closes a venue may not have the new bar yet, or may keep serving old candles with a 200. A venue is READY for a candle only when it shows the newest closed bar AND has rolled
 * over to the new forming bar (OKX sends closed bars only). The venues are tried in order and the first READY one wins, whatever the grace. Only when none is ready does the grace matter: before it, the answer with the NEWEST bar
 * is returned but held only BAR_RETRY_MS and asked again; after BAR_GRACE_MAX_MS (half a candle on a 1m) that same best answer is final, so a bar no venue has (a market that did not trade) is not asked for all day.
 *
 * A 418 OR 429: the shared exchange guard (lib/exchangeGuard.ts) stops every call to that exchange for the time the answer names (at least 10 minutes, longer with Retry-After) and records `<exchange>:breaker` in the
 * health table; while it is open `exchangeFetch` answers 429 without touching the network. This code never asks the same venue again after a refusal: it goes to the next venue in the order, and records the refusal under
 * the venue's own health row (`binance:klines`, `bybit:klines-fallback` or `bybit:klines`, `okx:klines-fallback`). */
export type { CandleVenue };
/** The perpetual order every candle reader takes (lib/candleMarket.ts candleVenues; a coin Binance does not list skips Binance, which has no symbol for it). */
export const CANDLE_VENUE_ORDER: readonly CandleVenue[] = ['binance-futures', 'bybit', 'okx'];
/** The normal set: 499 candles, Binance futures weight 2 (100 to 499). */
export const BASE_SET_LIMIT = 499;
/** The long set, for the callers that need more than 498 closed candles. 1500 on every timeframe since the alternating Buy / Sell rule (owner's order
 *  2026-12-28, lib/strategyAlternate.ts): the longest own window (1000: the EMA stack, the cross, VWAP reclaim) plus the 500-candle walk back. Binance futures
 *  serves 1500 in one call; Bybit at most 1000 per call and OKX at most OKX_MAX_LIMIT, so on those the walk goes as far as their data. */
export const LONG_SET_LIMIT = 1500;
/** The long set of a timeframe (1500 everywhere; kept as a function for its callers). */
export const longSetLimit = (_tf: EMASignalTF): number => LONG_SET_LIMIT;
/** The most candles one venue answers for a window: Binance futures 1500 per call, Bybit 1000 per call plus the day window (lib/dayWindow.ts), OKX its own maximum. */
const VENUE_MAX: Record<CandleVenue, number> = { 'binance-futures': 1500, bybit: 1500, okx: OKX_MAX_LIMIT };
export const BAR_RETRY_MS = 15_000;
export const BAR_GRACE_MAX_MS = 60_000;
export const LONG_RETRY_MS = 60_000;

interface CandleEntry {
  candles: OHLCV[]; venue: CandleVenue; fetchedAt: number;
  /** The venue showed the newest closed bar and has rolled over to the new forming bar. */
  ready: boolean;
  /** Final for the candle: ready, or the best answer once the grace is over. */
  complete: boolean; retryAt: number;
  /** How many candles the set HOLDS (its real length when the venue gave fewer than asked). */
  limit: number; noLongUntil: number;
  /** How many candles were asked for (BASE_SET_LIMIT or the long limit). */
  asked: number;
}
const CANDLE_CACHE = new Map<string, CandleEntry>();
const CANDLE_INFLIGHT = new Map<string, Promise<CandleEntry | null>>();

/** What a caller of getClosedCandles gets: closed candles only, the venue that answered, the open time of the newest closed bar, and when it was fetched. */
export interface CandleSet {
  candles: OHLCV[]; venue: CandleVenue; lastClosedTime: number; fetchedAt: number;
  /** THE SET SAYS IT ITSELF WHEN THERE IS NO OLDER HISTORY (PM 2026-12-24): the venue that answered returned fewer closed candles than it was asked for AND what it was asked for is within that venue's own maximum. A count alone cannot say it: 498 candles after a refused long read, or 299 from OKX, are fewer than 1000 asked and still not the end of the coin's history. */
  historyEnded: boolean;
}

/** The open time of the candle currently forming: everything before it is closed and immutable. */
function bucketOf(tf: EMASignalTF, nowMs: number): number {
  return Math.floor(nowMs / TF_MS[tf]) * TF_MS[tf];
}

function venueSymbols(coin: string): { bn?: string; by?: string; ok?: string } {
  /* A COIN OUTSIDE THE 50 CURATED ONES (a tokenized stock, an ETF, a commodity: the Arena's TradFi tabs) has no entry in the editorial maps; its symbols come from its universe row (lib/coins.ts coinRow), the same rows the chart reads. */
  const universe = BINANCE_SYMS[coin] || BYBIT_SYMS[coin] ? undefined : coinRow(coin);
  return { bn: BINANCE_SYMS[coin] ?? universe?.binance ?? undefined, by: BYBIT_SYMS[coin] ?? universe?.bybit ?? undefined, ok: OKX_SYMS[coin] };
}

async function binanceFuturesSet(sym: string, tf: EMASignalTF, limit: number, caller: ExchangeCaller = 'job'): Promise<OHLCV[]> {
  try {
    const res = await exchangeFetch(`${BINANCE_KLINE_URL['binance-futures']}?symbol=${sym}&interval=${tf}&limit=${limit}`, { cache: 'no-store', signal: deadlineSignal(caller === 'visitor' ? VISITOR_CANDLE_READ_MS : JOB_CANDLE_READ_MS), caller });
    if (res.ok) {
      const raw = await res.json() as Array<(string | number)[]>;
      const out = raw.map(k => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
      /* A 200 carrying no candles is not health (the RSS feed that served an HTML shell behind a 200): a failure, the next venue is tried. */
      if (out.length > 0) { reportHealth('binance:klines', 'market', true, `${out.length} candles`, out.length); return out; }
      reportHealth('binance:klines', 'market', false, 'no candles');
    } else {
      reportHealth('binance:klines', 'market', false, `HTTP ${res.status}`);   /* 418 and 429 open the shared breaker in exchangeFetch */
    }
  } catch (e) {
    reportHealth('binance:klines', 'market', false, healthError(e));
  }
  return [];
}

async function okxSet(instId: string, tf: EMASignalTF, limit: number): Promise<OHLCV[]> {
  const bar = okxBarForBinanceInterval(tf);
  if (!bar) return [];
  try {
    const res = await exchangeFetch(`https://www.okx.com/api/v5/market/candles?${okxCandlesParams(instId, bar, Math.min(limit, OKX_MAX_LIMIT))}`, { cache: 'no-store', signal: deadlineSignal(9_000) });
    if (!res.ok) { reportHealth('okx:klines-fallback', 'market', false, `HTTP ${res.status}`); return []; }
    const { candles, dropped } = parseOkxCandles(await res.json());
    /* A half-broken window is refused, never computed over (lib/okx.ts). */
    if (dropped > 0 || candles.length === 0) { reportHealth('okx:klines-fallback', 'market', false, dropped > 0 ? `${dropped} rows did not parse` : 'no candles'); return []; }
    reportHealth('okx:klines-fallback', 'market', true, `${candles.length} candles`, candles.length);
    return candles.map(c => ({ time: c.time, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
  } catch (e) {
    reportHealth('okx:klines-fallback', 'market', false, healthError(e));
    return [];
  }
}

async function readVenue(venue: CandleVenue, coin: string, tf: EMASignalTF, limit: number, caller: ExchangeCaller = 'job'): Promise<OHLCV[]> {
  const s = venueSymbols(coin);
  if (venue === 'binance-futures' && s.bn) return binanceFuturesSet(s.bn, tf, limit, caller);
  if (venue === 'bybit' && s.by) return fetchFromBybit(s.by, tf, s.bn ? 'bybit:klines-fallback' : 'bybit:klines', limit);
  if (venue === 'okx' && s.ok) return okxSet(s.ok, tf, limit);
  return [];
}

/* ROW 376: A VISITOR'S FIRST READ OF A NEW CANDLE WAITS FOR BINANCE FUTURES TO ROLL OVER (PM, 2 Jan 2027, measured on 1m closes of six coins, request
   time included: Bybit shows the new bar 0.8 to 1.7 s after the close, Binance futures 2.1 to 7.1 s). A visitor's fresh read (nothing held for this
   candle, the coin's first venue Binance futures) that comes before the candle's start + VISITOR_FIRST_READ_AFTER_MS waits until then, inside the
   single-flight, so every visitor waits on one read. While Binance futures ANSWERS without the new bar, it is asked again every
   VISITOR_NOT_ROLLED_RETRY_MS, at most VISITOR_NOT_ROLLED_TRIES more times (at 7 s and 9 s), before the next venue gets its turn. A refusal or a
   timeout goes to the next venue at once, as before, with no further try. The jobs' reads are unchanged. */
export const VISITOR_FIRST_READ_AFTER_MS = 5_000;
export const VISITOR_NOT_ROLLED_RETRY_MS = 2_000;
export const VISITOR_NOT_ROLLED_TRIES = 2;
const sleepMs = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** One set of `limit` candles from the first of `venues` that is READY for this candle; when none is, the one with the NEWEST bar (the first in the order on a tie): final after the grace, held BAR_RETRY_MS before it.
 *  `waitForFirst` (row 376, a visitor's fresh read): a first venue that answered but has not rolled over is asked again, up to VISITOR_NOT_ROLLED_TRIES times, before the next one. */
async function readSet(coin: string, tf: EMASignalTF, nowMs: number, limit: number, venues: readonly CandleVenue[], caller: ExchangeCaller = 'job', waitForFirst = false): Promise<CandleEntry | null> {
  const bucket = bucketOf(tf, nowMs);
  const expectedLast = bucket - TF_MS[tf];
  const graceOver = nowMs - bucket >= Math.min(BAR_GRACE_MAX_MS, TF_MS[tf] / 2);
  let best: CandleEntry | null = null;
  for (const venue of venues) {
    /* OKX is the last resort for a venue that ANSWERED nothing: when Binance or Bybit gave candles (even ones that lag) it is not asked. */
    if (venue === 'okx' && best) break;
    let candles = await readVenue(venue, coin, tf, limit, caller);
    for (let t = 0; waitForFirst && venue === venues[0] && t < VISITOR_NOT_ROLLED_TRIES && candles.length > 0 && !candles.some(c => c.time >= bucket); t++) {
      await sleepMs(VISITOR_NOT_ROLLED_RETRY_MS);
      const again = await readVenue(venue, coin, tf, limit, caller);
      if (again.length === 0) break;   // refused or timed out: the next venue, no further try
      candles = again;
    }
    if (candles.length === 0) continue;
    /* THE VENUE HAS ROLLED OVER when it also shows the NEW forming bar: until then its newest closed bar (by our clock) is still its forming bar, with the last trades possibly missing. OKX sends closed bars only. */
    const rolled = venue === 'okx' || candles.some(c => c.time >= bucket);
    const ready = rolled && candles.some(c => c.time === expectedLast);
    /* THE ENTRY CARRIES ITS REAL LENGTH, NOT THE LABEL IT WAS ASKED FOR (QA, 2026-12-24: OKX serves at most 300 closed candles, and a set recorded as the 1000 one was taken for a long set). A set shorter than asked has no older history to give, so a longer read of it is not tried again for this candle. */
    const short = candles.length < limit;
    /* An OKX set is only a last resort: Binance and Bybit are asked again after BAR_RETRY_MS and a ready, longer answer replaces it. A set shorter than asked from Binance or Bybit is the end of that coin's history: no longer read of it is tried for this candle. */
    const entry: CandleEntry = { candles, venue, fetchedAt: Date.now(), ready, complete: ready, retryAt: 0, limit: Math.min(limit, candles.length), asked: limit, noLongUntil: venue === 'okx' ? nowMs + BAR_RETRY_MS : short ? Number.MAX_SAFE_INTEGER : 0 };
    if (ready) return entry;
    if (!best || candles[candles.length - 1].time > best.candles[best.candles.length - 1].time) best = entry;
  }
  if (!best) return null;
  if (graceOver) best.complete = true; else best.retryAt = nowMs + BAR_RETRY_MS;
  return best;
}

const settled = (e: CandleEntry, nowMs: number): boolean => e.complete || nowMs < e.retryAt;

function store(key: string, coin: string, tf: EMASignalTF, e: CandleEntry): void {
  /* Evict this coin+tf's older buckets rather than growing without bound. Scoped to the series being replaced, so one coin's eviction never drops another's still-valid entry. */
  const prefix = `${coin}|${tf}|`;
  for (const k of CANDLE_CACHE.keys()) if (k !== key && k.startsWith(prefix)) CANDLE_CACHE.delete(k);
  CANDLE_CACHE.delete(key);
  CANDLE_CACHE.set(key, e);
  capLongSets();
}

/* AT MOST LONG_SETS_MAX LONG SETS IN MEMORY (PM, 2026-12-28): a 1,500-candle set is about 260 KB, so the long sets are kept least-recently-used and the
   oldest-used ones beyond the cap are dropped (the next reader of that coin and timeframe reads it again). Every read of a set marks it used (touch), so
   the fire log's sets, read on every run, survive a burst of AI reads. The short (499) sets are not counted. */
export const LONG_SETS_MAX = 120;
function touch(key: string, e: CandleEntry): void {
  CANDLE_CACHE.delete(key);
  CANDLE_CACHE.set(key, e);
}
function capLongSets(): void {
  let long = 0;
  for (const e of CANDLE_CACHE.values()) if (e.asked >= BASE_SET_LIMIT + 1) long++;
  if (long <= LONG_SETS_MAX) return;
  for (const [k, e] of CANDLE_CACHE) {   // Map order: least recently used first
    if (long <= LONG_SETS_MAX) break;
    if (e.asked >= BASE_SET_LIMIT + 1) { CANDLE_CACHE.delete(k); long--; }
  }
}

/** A held set is asked for again when it is an OKX set (a last resort) or when a caller needs a longer set than it holds, and the retry time has come. */
function wantsUpgrade(hit: CandleEntry, tf: EMASignalTF, needLong: boolean, nowMs: number): boolean {
  if (nowMs < hit.noLongUntil) return false;
  return hit.venue === 'okx' || (needLong && hit.limit < longSetLimit(tf));
}

/* WHO ASKS DECIDES, NOT THE SET (row 366). A visitor's read (the chart's marks, the strategy card, an AI read) goes through this same set, so one read
   per coin, timeframe and candle serves the visitors and the jobs. But a visitor's read stops at the visitors' share of Binance futures
   (lib/exchangeGuard.ts) and then answers from the next venue: that answer is held apart (VISITOR_CACHE) and never replaces or blocks the set the
   jobs read, so the alert pass always reads its own. A visitor's answer from the coin's first venue is the jobs' answer too, and is kept as the set. */
const VISITOR_CACHE = new Map<string, CandleEntry>();
/** At most this many visitor fallback sets in memory, oldest out; one per coin and timeframe (an older candle's is dropped when a newer one is held). */
export const VISITOR_SETS_MAX = 120;
/* A VISITOR READ THAT GOT NOTHING IS NOT ASKED AGAIN AT ONCE (row 366): every venue failed or refused, so for VISITOR_FAIL_HOLD_MS a visitor's
   read of that coin and timeframe answers from what is held (or nothing) without going upstream. A job's read is never held back by it. */
export const VISITOR_FAIL_HOLD_MS = 30_000;
const VISITOR_FAIL = new Map<string, number>();
/* ROW 376: A VISITOR'S STAND-IN IS HELD ABOUT A MINUTE, NOT THE WHOLE CANDLE. When the visitors' read got its set from the second venue (Binance futures
   refused the visitors' share, was slower than VISITOR_CANDLE_READ_MS, or had not rolled over at the close while Bybit had), that set is served for
   VISITOR_STANDIN_HOLD_MS (40 s); then the FIRST venue is asked again, once, within the visitors' share. Its ready answer becomes the set for everybody; a
   refusal keeps the stand-in for another hold. Only for a coin Binance futures lists: a coin whose first venue is Bybit keeps its answer as before. */
export const VISITOR_STANDIN_HOLD_MS = 40_000;   // under the page's 45 s re-read, so that re-read meets the re-ask's answer
/** No re-ask in this long after a full hour (the alert pass's minute). */
export const VISITOR_NO_RECHECK_AFTER_HOUR_MS = 60_000;
const VISITOR_RECHECK = new Map<string, number>();
function storeVisitor(key: string, coin: string, tf: EMASignalTF, e: CandleEntry): void {
  const prefix = `${coin}|${tf}|`;
  for (const k of VISITOR_CACHE.keys()) if (k.startsWith(prefix)) VISITOR_CACHE.delete(k);
  VISITOR_CACHE.set(key, e);
  while (VISITOR_CACHE.size > VISITOR_SETS_MAX) VISITOR_CACHE.delete(VISITOR_CACHE.keys().next().value as string);
}

async function loadEntry(key: string, coin: string, tf: EMASignalTF, nowMs: number, needLong: boolean, caller: ExchangeCaller = 'job'): Promise<CandleEntry | null> {
  const hit = CANDLE_CACHE.get(key);
  /* A job's answer is always the set; a visitor's only when the coin's first venue gave it. */
  const keep = (e: CandleEntry) => caller === 'job' || e.venue === candleVenues(coin)[0];
  const put = (e: CandleEntry) => { if (keep(e)) store(key, coin, tf, e); else storeVisitor(key, coin, tf, e); };
  /* A settled shorter set and a caller that needs more: ONE longer read from the same venue replaces it; a venue that refuses or is not ready gives way to a FULL set from the next venue, for everybody. */
  if (hit && settled(hit, nowMs) && wantsUpgrade(hit, tf, needLong, nowMs)) {
    const target = needLong ? longSetLimit(tf) : BASE_SET_LIMIT;
    /* A LONGER READ REPLACES THE HELD SET ONLY WHEN IT IS READY AND REALLY LONGER than what is held (QA, 2026-12-24: a 299-candle OKX answer replaced a good 499-candle Binance set for every reader, and the 400 and 300 readers got fewer than they asked). OKX serves at most 300 candles, so it is never asked for a long read while a set is held. */
    const longer = (e: CandleEntry | null): e is CandleEntry => !!e && e.ready && e.candles.length > hit.candles.length;
    let up: CandleEntry | null = hit.venue === 'okx' ? null : await readSet(coin, tf, nowMs, target, [hit.venue], caller);
    /* THE ROW RECOVERS (api_health counts failures IN A ROW, and three make it "down" with a daily mail): a long read the held venue gave is reported ok, so a venue switch that was a blip is reset by the
       next good one instead of adding up for ever. Leaving OKX (the last resort) for Binance futures or Bybit is a return to the normal order, not a failure. */
    if (longer(up)) reportHealth('candles:long-read', 'market', true, `${coin} ${tf}: ${up.venue} gave the long read`);
    else {
      const others = await readSet(coin, tf, nowMs, target, candleVenues(coin).filter(v => v !== hit.venue && v !== 'okx'), caller);
      up = longer(others) ? others : null;
      if (up) {
        if (hit.venue === 'okx') reportHealth('candles:long-read', 'market', true, `${coin} ${tf}: back from okx to ${up.venue}`);
        else reportHealth('candles:long-read', 'market', false, `${coin} ${tf}: ${hit.venue} did not give the long read, using ${up.venue}`);
      }
    }
    if (up) { put(up); return up; }
    if (caller === 'visitor') return hit;   // a visitor's refused long read never holds the jobs' long read back
    hit.noLongUntil = nowMs + (hit.venue === 'okx' ? BAR_RETRY_MS : LONG_RETRY_MS);   /* nobody could give a longer read: the held set stays, and it is not asked for again at once */
    return hit;
  }
  const venues = candleVenues(coin);
  const visitorFirstRead = caller === 'visitor' && !hit && venues[0] === 'binance-futures';
  if (visitorFirstRead) { const until = bucketOf(tf, nowMs) + VISITOR_FIRST_READ_AFTER_MS; if (Date.now() < until) await sleepMs(until - Date.now()); }
  const fresh = await readSet(coin, tf, nowMs, needLong ? longSetLimit(tf) : BASE_SET_LIMIT, venues, caller, visitorFirstRead);
  /* A FAILED FETCH IS NEVER CACHED (an empty answer would turn one upstream blip into a whole candle of silence). */
  if (!fresh) return hit ?? null;
  put(fresh);
  /* A FRESH LONG READ THE FIRST VENUE GAVE (a later candle, nothing held) is the same operation succeeding: reported ok too, so a fallback in an earlier candle does not stay red (QA L2). */
  if (needLong && fresh.venue === candleVenues(coin)[0] && fresh.candles.length > BASE_SET_LIMIT) reportHealth('candles:long-read', 'market', true, `${coin} ${tf}: ${fresh.venue} gave the long read`);
  return fresh;
}

async function getCandleEntry(coin: string, tf: EMASignalTF, nowMs: number, limit = 0, caller: ExchangeCaller = 'job'): Promise<CandleEntry | null> {
  const needLong = limit >= BASE_SET_LIMIT;
  const key = `${coin}|${tf}|${bucketOf(tf, nowMs)}`;
  const flight = `${key}|${caller}`;   // a visitor's read in flight never makes a job wait for an answer it would not keep
  for (let waited = 0; ; waited++) {
    const hit = CANDLE_CACHE.get(key);
    if (hit && settled(hit, nowMs) && !wantsUpgrade(hit, tf, needLong, nowMs)) { touch(key, hit); return hit; }
    if (caller === 'visitor') {
      const v = VISITOR_CACHE.get(key);
      if (v && settled(v, nowMs) && (!needLong || v.asked >= longSetLimit(tf))) {
        const first = candleVenues(coin)[0];
        const due = VISITOR_RECHECK.get(key) ?? v.fetchedAt + VISITOR_STANDIN_HOLD_MS;
        /* never in the first minute of an hour: the alert pass reads then, and a visitor's re-ask must not add to its minute (PM, row 349) */
        if (first !== 'binance-futures' || v.venue === first || Date.now() < due || Date.now() % 3_600_000 < VISITOR_NO_RECHECK_AFTER_HOUR_MS) return v;
        /* the hold is set BEFORE the read, so the visitors arriving meanwhile get the stand-in and only one read goes out */
        if (VISITOR_RECHECK.size > 500) VISITOR_RECHECK.clear();
        VISITOR_RECHECK.set(key, Date.now() + VISITOR_STANDIN_HOLD_MS);
        const again = await readSet(coin, tf, nowMs, v.asked, [first], 'visitor').catch(() => null);
        if (again && again.ready) {
          /* loadEntry's own rule: the answer is stored when nothing is held, when the held set is not settled, or when it is ready and longer than the held
             one; otherwise the held set stays. The caller always gets the longer of the two, so a visitor who needed the long set never gets a shorter one back. */
          const held = CANDLE_CACHE.get(key);
          VISITOR_CACHE.delete(key); VISITOR_RECHECK.delete(key);
          if (!held || !settled(held, nowMs) || again.candles.length > held.candles.length) { store(key, coin, tf, again); return again; }
          return held;
        }
        return v;
      }
      if ((VISITOR_FAIL.get(key) ?? 0) > Date.now()) return hit ?? v ?? null;
    }
    const running = CANDLE_INFLIGHT.get(flight);
    if (running) {
      /* ONE WRITER PER KEY: wait for the read in flight, then look again (a shorter read in flight does not serve a caller that needs the long one). */
      await running.catch(() => null);
      if (waited >= 2) return CANDLE_CACHE.get(key) ?? (caller === 'visitor' ? VISITOR_CACHE.get(key) ?? null : null);
      continue;
    }
    const mine = loadEntry(key, coin, tf, nowMs, needLong, caller);
    CANDLE_INFLIGHT.set(flight, mine);
    try {
      const e = await mine;
      if (caller === 'visitor') {
        /* Nothing new came back (no set, or the held one because the longer read was refused): hold further visitor reads of it. */
        if (!e || (needLong && e.asked < longSetLimit(tf))) { if (VISITOR_FAIL.size > 500) VISITOR_FAIL.clear(); VISITOR_FAIL.set(key, Date.now() + VISITOR_FAIL_HOLD_MS); }
      }
      return e;
    } finally { CANDLE_INFLIGHT.delete(flight); }
  }
}

/** THE ONE SET: the closed candles of this coin and timeframe (the last `limit - 1` closed bars of the shared set: `limit` counts the forming bar, as on the exchanges and in the Arena card), the venue that answered, the open time of the newest closed bar, and when it was fetched. Null when no venue answered.
 *  Callers within one candle hold the same closed bars; see the note at the top about the first minute. */
export async function getClosedCandles(opts: { coin: string; tf: EMASignalTF; limit?: number; nowMs?: number; caller?: ExchangeCaller }): Promise<CandleSet | null> {
  const nowMs = opts.nowMs ?? Date.now();
  const e = await getCandleEntry(opts.coin, opts.tf, nowMs, opts.limit ?? 0, opts.caller ?? 'job');
  if (!e) return null;
  const closed = closedCandles(e.candles, opts.tf, nowMs);
  /* `limit` COUNTS THE FORMING BAR, the way the exchanges and the Arena's strategy card count it: the card asks for 300, drops the forming bar and computes on 299 closed bars (measured 2026-12-24: 300 -> 299 and 400 -> 399, BTC and WIF, 1m / 1h / 1d). So a reader asking for `limit` gets the last `limit - 1` CLOSED bars, and the AI read, the alerts, the track record and the card all see the same bars. */
  const candles = opts.limit ? closed.slice(-Math.max(1, opts.limit - 1)) : closed;
  if (candles.length === 0) return null;
  return { candles, venue: e.venue, lastClosedTime: candles[candles.length - 1].time, fetchedAt: e.fetchedAt, historyEnded: e.asked <= VENUE_MAX[e.venue] && historyEnds(closed.length, e.asked) };
}

/** The series (the forming candle included, as the exchange sends it) for callers that read it whole: the last `limit` candles of the shared set. A failed read is [] rather than a throw. */
export async function fetchRibbonCandles(coin: string, tf: EMASignalTF, nowMs = Date.now(), limit = 300, caller: ExchangeCaller = 'job'): Promise<OHLCV[]> {
  const e = await getCandleEntry(coin, tf, nowMs, limit, caller);
  return e ? e.candles.slice(-limit) : [];
}

/** The venue of the set held for this coin, timeframe and candle: the one `fetchRibbonCandles` just served when called right after it. Reads only, never fetches; null when nothing is held.
 *  The EMA alert writes it with its fire, so the result is read from the same exchange as the entry (lib/outcomeVenue.ts). */
export function heldCandleVenue(coin: string, tf: EMASignalTF, nowMs = Date.now()): CandleVenue | null {
  return CANDLE_CACHE.get(`${coin}|${tf}|${bucketOf(tf, nowMs)}`)?.venue ?? null;
}

/** Test seam: how many series are held right now. Exported so a cell can assert eviction rather
 *  than infer it from call counts. */
export function candleCacheSize(): number {
  return CANDLE_CACHE.size;
}

/** Test seam: drop everything, so one cell cannot leak state into the next. */
export function clearCandleCache(): void {
  CANDLE_CACHE.clear();
  CANDLE_INFLIGHT.clear();
  VISITOR_CACHE.clear();
  VISITOR_RECHECK.clear();
  VISITOR_FAIL.clear();
}

/** The candles of the chart the reader is looking at, forming candle included (#1263). NEVER CACHED, so the last close is the exchange's
 *  now, and from the coin's ONE market (lib/candleMarket.ts, row 366: the perpetual, Binance futures then Bybit linear), the market of the
 *  Arena's chart, its marks and the alerts. For the AI's server-built chart; signals and alerts keep `fetchRibbonCandles`. */
export function fetchChartCandles(coin: string, tf: EMASignalTF, limit = 300): Promise<OHLCV[]> {
  return fetchRibbonCandlesUncached(coin, tf, limit, 'binance-futures');
}

const BINANCE_KLINE_URL = {
  binance: 'https://api.binance.com/api/v3/klines',
  'binance-futures': 'https://fapi.binance.com/fapi/v1/klines',
} as const;

async function fetchRibbonCandlesUncached(coin: string, tf: EMASignalTF, limit = 300, source: keyof typeof BINANCE_KLINE_URL = 'binance-futures'): Promise<OHLCV[]> {
  /* A COIN OUTSIDE THE 50 CURATED ONES (a tokenized stock, an ETF, a commodity: the Arena's TradFi tabs) has no entry in the editorial maps; its symbols come from its universe row (lib/coins.ts coinRow), the same rows the chart reads. */
  const universe = BINANCE_SYMS[coin] || BYBIT_SYMS[coin] ? undefined : coinRow(coin);
  const bnSym = BINANCE_SYMS[coin] ?? universe?.binance ?? undefined;
  if (bnSym) {
    try {
      const res = await exchangeFetch(
        `${BINANCE_KLINE_URL[source]}?symbol=${bnSym}&interval=${tf}&limit=${limit}`,
        { cache: 'no-store', signal: deadlineSignal(9_000), caller: 'visitor' }   // row 366: only the AI read's chart reads this path
      );
      if (res.ok) {
        const raw = await res.json() as Array<(string | number)[]>;
        const out = raw.map(k => ({ time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] }));
        // A 200 carrying no candles is not health - same reasoning as the RSS
        // feed that served an HTML shell behind a 200. Treated as a failure
        // worth trying Bybit for below, same as a non-2xx status.
        if (out.length > 0) {
          reportHealth('binance:klines', 'market', true, `${out.length} candles`, out.length);
          return out;
        }
        reportHealth('binance:klines', 'market', false, 'no candles');
      } else {
        reportHealth('binance:klines', 'market', false, `HTTP ${res.status}`);
      }
    } catch (e) {
      reportHealth('binance:klines', 'market', false, healthError(e));
    }
    // #1077: reaching here means Binance failed - non-ok, threw, or a 200
    // carrying no candles. Fail over to Bybit for the same coin rather than
    // the silent "fired=0 looks like a calm market" outcome this function's
    // own doc comment warns about, but only if this coin actually has a
    // Bybit symbol; otherwise there is nothing to fail over to, and this
    // returns [] exactly as it always has for a Binance failure.
    const bySymFallback = BYBIT_SYMS[coin] ?? universe?.bybit ?? undefined;
    if (bySymFallback) return fetchFromBybit(bySymFallback, tf, 'bybit:klines-fallback', limit);
    return [];
  }
  const bySym = BYBIT_KLINE_SYMS[coin] ?? universe?.bybit ?? undefined;
  if (!bySym) return [];
  return fetchFromBybit(bySym, tf, 'bybit:klines', limit);
}
