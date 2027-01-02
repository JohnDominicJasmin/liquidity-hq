'use client';
import { waitAfterFailedRead } from './firstFailRetry.ts';
import { fmtPrice } from './marketStore.ts';
import { deadlineSignal } from './deadlineSignal.ts';
import { useState, useEffect, useRef } from 'react';
import { CoinId } from './marketStore.ts';
import { COIN_DEC } from './coins.ts';
import { okxBarForBinanceInterval } from './okx.ts';
import { symbolDenominationFactor, currencyPrefix, arenaPriceUnit } from './coins.ts';
import { fundingDetail } from './fundingDetail.ts';
import {
  emaArr, smaArr, bollingerBandsArr, psarArr, macdArr, volMA, atrArr, detectEMASignals,
  choppinessIndexArr, chopRegimeFor, ChopRegime,
  SignalFilterParams, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS,
  pendingSetupOf, judgeRibbon,
} from './strategyCore.ts';
import { clearDivergences, detectRSIDivergence, rsiArr } from './divergence.ts';
import { notEnoughMovement } from './deadSeries.ts';
import { selectedIndicatorReadings } from './indicatorReadings.ts';
import { describeSelection } from './strategyRegistry.ts';
import { simulateTrades } from './backtestEngine.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming, msUntilNextClose, sameCandle, endsBeforeJustClosed, LATE_REPEAT_MS } from './candles.ts';
import { wakeWhenOverdue, newerCandleClosed } from './candleWake.ts';
import { liveCandleFor, type LiveBar, type FormingSignal } from './formingMarker.ts';
import { getWaveTrendConfirmation } from './waveTrend.ts';
import { fetchBybitKlinesRetry } from './bybitKlines.ts';
import { dayWindow, mergeDayWindow, needsDayWindow } from './dayWindow.ts';
import { firstVenueThatAnswers } from './venueFallback.ts';
import { candleVenues, venueSymbol } from './candleMarket.ts';
import { rsiFromCandles, type RsiTf } from './rsiFromCandles.ts';
import { priceText } from './numberFormat.ts';
import type { LabelKey } from './labelKeys.ts';
import { sma200Ref, ribbonRef, crossRef, closeRef, zoneRef, fundingRef, oiDetailRef, volumeRef, indicatorRef } from './emaRowTitles.ts';

export type { SignalFilterParams } from './strategyCore.ts';
export { DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS } from './strategyCore.ts';

/* ── Types ───────────────────────────────────────────────────────────────── */
export type StrategyVerdict =
  | 'LONG_SETUP'
  | 'SHORT_SETUP'
  | 'TRENDING_LONG'
  | 'TRENDING_SHORT'
  | 'FREEZE'
  | 'LOADING';

/** What a check read, for the ledger's middle column: a phrase by label key, or a figure as it is. Never a number the rule did not use. */
export type RowReading = { key: LabelKey; vars?: Record<string, string | number> } | { text: string };

export interface StrategyCondition {
  reading?: RowReading;
  /** What the ledger's verdict column says when `pass` is null but something WAS read (no ribbon side, or no setup yet): the reading
   *  judged against the side the checks use. Display only: the verdict, the gates and the AI context keep reading `pass`. */
  judged?: boolean;
  label: string;
  pass: boolean | null; // null = not yet relevant / n/a
  detail: string;
  warn?: boolean;       // an amber caution row (e.g. counter-trend); never counted as passing or failing
  /** The row's `detail` as a label key, for the card to show in the reader's language (the amber counter-trend row's text and every row's hover title when it cannot be explained, #1185). `detail` stays English: it is what the AI prompt is built from. */
  detailKey?: LabelKey;
  /** The numbers inside `detailKey`'s sentence ({placeholder} -> value). */
  detailVars?: Record<string, string | number>;
}

export interface StrategySignal {
  /** Set when the LAST refresh failed and the rest of this object is the previous good signal: the ms epoch it was last confirmed (audit A15; the card shows its age instead of replacing it with a failure line). */
  staleSince?:       number;
  verdict:           StrategyVerdict;
  phase:             string;
  conditions:        StrategyCondition[];
  /** The side the checks were judged for; null when the ribbon gives none. */
  lean?:             'long' | 'short' | null;
  ema9_4h:           number | null;
  ema20_4h:          number | null;
  ema50_4h:          number | null;
  sma200_1d:         number | null;
  volMA20:           number | null;
  lastVol:           number | null;
  priceInValueZone:  boolean;
  sl:                number | null;
  tp:                number | null;
  loading:           boolean;
  error:             string | null;
  signalTimestamp:   number | null;
  signalAnchorPrice: number | null;
  signalDir:         'long' | 'short' | null;
  /** ROW 388 (e): the last shown signal is over: the opposite signal came on this candle but the chase limit hid it (lib/strategyCore.ts DetectedSignals.turned).
   *  Set only when the signal the card names (signalTimestamp) is the last one the rule showed. Null otherwise. */
  turned?: { ts: number; dir: 'long' | 'short' } | null;
  /** HOW MANY BARS BACK the latest signal fired, on THIS timeframe. The verdict follows the ribbon's
   *  side however old that signal is, so without this a five-week-old short reads as current - both
   *  in the AI context and in Arena's ribbon-agreement check (#1583/#1541). null when none. */
  signalBarsAgo:     number | null;
  /* Markers stand on the candle where the signal is known (row 364): that candle's close decides it, so nothing waits on later
     candles and `pending` is always false; `pendingSetup` stays null. */
  signalLongs:  Array<{ timestamp: number; anchorPrice: number; pending: boolean; firedAt?: number }>;
  signalShorts: Array<{ timestamp: number; anchorPrice: number; pending: boolean; firedAt?: number }>;
  /** The signal the live candle would fire if it closed now (lib/formingMarker.ts), for the chart's hollow marker only. */
  formingFrom?: (bars: readonly LiveBar[]) => FormingSignal[];
  /* #985/#1263: true when a selected indicator filtered the chart markers this render - at least
     one marker-participating indicator (SMA, Bollinger, PSAR, MACD; RSI is advisory and never
     filters) is selected, so `signalLongs`/`signalShorts` below are the base signals MINUS the
     bars where a chosen indicator disagreed with the ribbon's direction. False for an empty or
     RSI-only selection, where the arrays are the unfiltered base signal. The chart and the panel
     read this to say the markers are filtered by the trader's choice rather than leaving a marker
     silently absent. */
  markersFilteredBySelection: boolean;
  /* ROW 366: the newest closed candles this read used (the coin's one market), so the chart can replace a closed candle a fallback stream drew. */
  closedTail?: Array<{ time: number; open: number; high: number; low: number; close: number; volume: number }>;
  /* ROW 365: the "fewer, stricter" switch is on and the default rule has a Buy or Sell in the newest STRICT_NOTE_BARS candles that the strict rule does not
     give. The chart says so in one line, so a chart without marks never reads as "there was no signal". */
  strictHidesMarks: boolean;
  /* ROW 366: the RSI of every timeframe that can be built from this read's closed candles (the chart's timeframe and the daily), for the
     Timeframes panel of a coin the RSI route does not serve. No request of its own. */
  rsiByTf?: Partial<Record<RsiTf, number>>;
  pendingSetup: { dir: 'long' | 'short'; held: number; need: number } | null;
  /* The signal coin gate (lib/signalCoinGate.ts). Set by gateSignal() when this coin's signals are locked on the viewer's plan.
     `lockedMarkers` are where signals WERE, with no direction: always the candle's high, so a marker's position says nothing. */
  signalLock?: 'signed_out' | 'free' | null;
  /* True while the viewer's plan is still loading AND this coin is not on the Free list (gateSignal 'pending'): nothing is locked yet, but nothing
     that implies a signal may show either (the chart's setup chip reads this, so it does not flash on a coin that then locks). */
  planPending?: boolean;
  lockedMarkers: Array<{ timestamp: number; anchorPrice: number }>;
  counterTrend: boolean;   // the ribbon's setup is against the daily 200 SMA (judgeRibbon)
  atrLast:    number | null;  // last ATR(14) - for Grok context
  ema50Slope: number | null;  // EMA50 slope over last 5 bars as a fraction
  chopIndex:  number | null;  // Choppiness Index (0-100) - high = range-bound
  chopRegime: ChopRegime | null;
  // RSI divergence - a LEADING possible-reversal warning (momentum fading while
  // price still pushes to a new extreme), distinct from the ribbon's lagging
  // trend-continuation signal. 'bullish' = possible reversal up, 'bearish' = down.
  reversalWarnings: Array<{ timestamp: number; anchorPrice: number; dir: 'bullish' | 'bearish'; barsAgo?: number }>;
  // Outcome of every signal detected in the loaded candle window, simulated with the
  // backtest engine's fill rules (entry at the signal candle's close, SL at the
  // 6-candle extreme, 2:1 TP). Free to compute - reuses the candles already fetched.
  recentStats: { total: number; wins: number; losses: number; open: number; netR: number } | null;
  // True when recentStats has enough closed trades to be meaningful (>=5) and the win
  // rate is clearly sub-coinflip (<40%). Surfaced so a confident-looking LONG/SHORT
  // SETUP badge doesn't overstate a setup this coin+timeframe has recently lost on -
  // no amount of entry-timing filtering fixes a track record like that (tested and
  // reverted: neither a Choppiness Index gate nor a range-position gate at the
  // confirmation candle moved the needle, because a genuine EMA50 breakout is by
  // definition already near the edge of its own recent range).
  weakEdge: boolean;
  // #985 gap 1: null when nothing is selected (the standard, unpersonalised
  // signal - same as what Telegram/push alerts fire on). Non-null names what
  // the trader chose, via the same describeSelection helper QUICK/DEEP/
  // LiquidityAI already use. Naming the selection is not the same claim as
  // the call having moved - see verdictChangedBySelection below for that.
  selectionLabel: string | null;
  /* #1631: the LATEST VALUE of each SELECTED indicator that has one this render, as factual text
     for the AI read - SMA mean, Bollinger mid/upper/lower, PSAR value and side, MACD DIF/DEA, RSI.
     Only value-bearing selected indicators appear (a warm-up bar with no value is omitted, never
     sent as a guess), so this list IS "the indicators whose values are sent to the read". The read
     prompt's weighting instruction points at this block and names nothing outside it, so an
     indicator the trader picked but that has no value here is not one the model is told to weigh
     (owner: never sell inaccurate data). Rides the emaStrategy ctx key via strategyToGrokLine - no
     new context key, same server-side cap and sanitising in lib/arenaContext.ts. */
  selectedReadings: Array<{ id: string; text: string }>;
  // #997/SMA (second indicator): true only when a gating indicator (SMA
  // today) actually downgraded a SETUP to its matching TRENDING state THIS
  // render - not "a gating-capable indicator is selected", which could be
  // selected and simply agree with the ribbon, changing nothing. The
  // distinction matters for what EMASignal.tsx is allowed to say: "your
  // selection changed this call" is only true when this is true, and RSI
  // alone (advisory-only) can never make it true.
  verdictChangedBySelection: boolean;
}

interface OHLCV { time: number; open: number; high: number; low: number; close: number; volume: number }

/* ── Fetch helpers ───────────────────────────────────────────────────────── */
async function fetchBinanceFuturesKlines(sym: string, interval: string, limit: number): Promise<OHLCV[]> {
  const r = await fetch(
    `/api/market/klines?source=binance-futures&symbol=${sym}&interval=${interval}&limit=${limit}&closed=1`,
    { signal: deadlineSignal(12_000) }
  );
  if (!r.ok) throw new Error(`Binance futures klines ${r.status}`);
  const raw = await r.json() as (string | number)[][];
  /* THE SAME 1000x CORRECTION THE BYBIT PATH APPLIES, and it was missing here (#1263).
     `symbolDenominationFactor` reads the SYMBOL STRING, not the venue - `startsWith('1000')` - so it is
     correct for a Binance `1000PEPEUSDT` too, and only its name says otherwise.

     REACHABLE SINCE #1263, and this comment said "unreachable today" until then. The symbol now
     comes from `venueSymbols()`, which reads the generated universe, so SEVEN 1000x-denominated
     coins arrive here on Binance: cat, floki, lunc, rats, sats, xec at x1000 and mog at
     x1000000. Only bonk and pepe are still held out of the Binance map by hand. So the guard
     below is load-bearing rather than defensive, and the comment that called it unnecessary was
     the only thing suggesting otherwise. */
  const pf = symbolDenominationFactor(sym);
  return markStandIn(raw.map(k => ({
    time: +k[0], open: +k[1] * pf, high: +k[2] * pf, low: +k[3] * pf, close: +k[4] * pf, volume: +k[5],
  })), r.headers.get('X-Data-Source') === 'bybit-fallback');
}

/* OKX, THE THIRD VENUE (#1651). Same bare oldest-first array `source=binance-futures` returns, so
   this is the Binance fetcher with two differences, both deliberate:

   NO PRICE FACTOR. `symbolDenominationFactor` reads the symbol string for a `1000` prefix, and OKX
   has no such instrument - it quotes every one of these per token, measured against both other
   venues at ratios of 1.000. Applying it would be harmless today (an OKX instId never starts with
   `1000`) and misleading tomorrow, because it would imply the guarantee comes from the symbol
   name. It does not: `scripts/generate-coins.mjs` re-measures every venue pair on every generation
   and refuses to write the file if OKX ever disagrees by more than 2x.

   NO RETRY WRAPPER. `fetchBybitKlinesRetry` exists because `source=bybit` was the primary for a
   chart that went blank on a single 502. OKX is third in line and only runs after two venues have
   already failed, so a retry here would add 3x the latency to the slowest possible path. One
   attempt with the same 12s ceiling; if it fails, `firstVenueThatAnswers` has nothing left and the
   caller's existing error path shows EMA_SIGNAL_FAILED, exactly as it does today when two fail. */
async function fetchOkxKlines(instId: string, bar: string, limit: number): Promise<OHLCV[]> {
  const r = await fetch(
    `/api/market/klines?source=okx&symbol=${instId}&interval=${bar}&limit=${limit}&closed=1`,
    { signal: deadlineSignal(12_000) },
  );
  if (!r.ok) throw new Error(`OKX klines ${r.status}`);
  const raw = await r.json() as (string | number)[][];
  return raw.map(k => ({
    time: +k[0], open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
  }));
}

async function fetchBybitKlines(sym: string, interval: string, limit: number): Promise<OHLCV[]> {
  /* #1080: this used to be a single fetch with no retry - confirmed hitting
     a real 502 live during #1081's own testing, the same shape that made
     #1079's chart go silently blank. Retry now shared via lib/bybitKlines.ts
     rather than a private copy; on exhaustion (null) throws, same as the
     old `!r.ok` branch did - this file's own existing catch (in `load()`,
     below) turns that into `sig.error`, which EMASignal.tsx already renders
     as EMA_SIGNAL_FAILED. No new failure UI needed - reusing what's there. */
  /* BYBIT SERVES AT MOST 1000 CANDLES PER CALL (its kline docs). A longer window (VWAP reclaim at 1m reaches back to 00:00 UTC, up to 1442 candles) is the newest 1000 plus, only when the day's start is older than them, ONE fixed window from 00:00 UTC (lib/dayWindow.ts): the same request for everybody all evening, merged by candle time, and dropped when a candle is missing between the parts. Binance futures serves 1500 and the proxy pages OKX itself. */
  const BYBIT_PAGE = 1000;
  const d = await fetchBybitKlinesRetry(sym, interval, Math.min(limit, BYBIT_PAGE), {
    extraParams: { closed: '1' },
    signal: deadlineSignal(12_000),
  });
  if (d === null) throw new Error('Bybit klines failed after retry');
  let list = [...(d?.result?.list ?? [])].reverse();
  const tfMs = /^\d+$/.test(interval) ? Number(interval) * 60_000 : 0;
  if (limit > BYBIT_PAGE && tfMs > 0 && list.length > 0 && needsDayWindow(+list[0][0], BYBIT_PAGE, list.length, tfMs, Date.now())) {
    const w = dayWindow(tfMs, Date.now());
    const older = await fetchBybitKlinesRetry(sym, interval, w.limit, {
      extraParams: { closed: '1', start: String(w.start), end: String(w.end) },
      signal: deadlineSignal(12_000),
    });
    /* A failed window, or a hole between the parts, leaves the newest page alone: the day's start is then unknown and the strategy waits (types.ts historyEnds). */
    const oldRows = [...(older?.result?.list ?? [])].reverse();
    const merged = oldRows.length ? mergeDayWindow(
      list.map(k => ({ time: +k[0], k })), oldRows.map(k => ({ time: +k[0], k })), tfMs, Date.now()) : null;
    if (merged) list = merged.map(x => x.k);
  }
  /* NO CANDLES FROM A VENUE IS A FAILED READ, NOT "THE COIN HAS 0" (QA drawings audit #1263: BTC 1d said "BTC has 0"): throwing lets fetchOHLCV try the next venue, and only when all fail does the card say it could not read. */
  if (!list.length) throw new Error('Bybit returned no candles');
  // 1000PEPEUSDT / 1000BONKUSDT are quoted per 1000 tokens. This feeds the
  // Arena EMA Signal card's entry / stop-loss / take-profit, which are shown as
  // dollar prices next to a ticker quoting per-token - so without this those
  // three numbers were 1000x on exactly two coins. Volume left alone: it is
  // only ever compared against its own moving average.
  const pf = symbolDenominationFactor(sym);
  return list.map(k => ({
    time: +k[0], open: +k[1] * pf, high: +k[2] * pf, low: +k[3] * pf, close: +k[4] * pf, volume: +k[5],
  }));
}

/* ROW 376: A SET FROM ANOTHER VENUE THAN THE COIN'S FIRST IS A STAND-IN: the server answered a closed Binance futures read from Bybit (its
   X-Data-Source header), or this page fell back to Bybit or OKX itself. The strategy reads it as a stand-in and asks again soon (useStrategySignal). */
const STAND_IN = new WeakSet<object>();
function markStandIn<T extends object>(v: T, standIn: boolean): T { if (standIn) STAND_IN.add(v); return v; }

async function fetchOHLCVPerToken(coin: CoinId, bnInterval: string, bybitInterval: string, limit: number): Promise<OHLCV[]> {
  /* ROW 366: THE COIN'S ONE MARKET (lib/candleMarket.ts), in the same venue order as the chart, the alerts, the signal log and the strategies on the
     server: Binance futures, then Bybit linear, then OKX swap (Bybit linear first for a coin Binance does not list). Every read goes through our
     server (/api/market/klines), whose per-candle cache every visitor shares. This read Bybit linear first until row 366 (#1059: Binance futures
     refused this server then; a refusal now goes to Bybit at once through the exchange guard), so the marks and the alerts could read two venues.
     OKX is last: it runs only when both others failed. Its bar comes from the Binance interval; `null` for an interval OKX lacks skips it, which
     `firstVenueThatAnswers` treats as "no symbol" rather than a failure. */
  const okBar = okxBarForBinanceInterval(bnInterval);
  const firstIsBinance = candleVenues(coin)[0] === 'binance-futures';   // row 376: only then is a Bybit or OKX answer a stand-in
  return firstVenueThatAnswers<OHLCV[]>(candleVenues(coin).map(v => {
    const sym = venueSymbol(coin, v);
    if (!sym) return null;
    if (v === 'binance-futures') return { venue: 'Binance futures', run: () => fetchBinanceFuturesKlines(sym, bnInterval, limit) };
    if (v === 'bybit') return { venue: 'Bybit', run: async () => markStandIn(await fetchBybitKlines(sym, bybitInterval, limit), firstIsBinance) };
    return okBar ? { venue: 'OKX', run: async () => markStandIn(await fetchOkxKlines(sym, okBar, limit), firstIsBinance) } : null;
  }), coin, (failed, err, next) => {
    /* Nothing collects this today - it is client-side and GlitchTip's coverage of it is unconfirmed.
       Logged anyway because the alternative is that a venue failover leaves NO trace at all: the card
       recovers, the user sees a signal, and nobody can answer how often the primary is down. */
    console.warn(`[useEMAStrategy] ${failed} klines failed for ${coin}, falling back to ${next}:`,
      err instanceof Error ? err.message : String(err));
  });
}

/** The candles the Arena strategies and the EMA card read, in the unit the Arena SHOWS prices in (PM, 2026-11-20): per-token for every ordinary coin, the exchange's 1000x contract unit for 1000PEPE and its kin, the same series the chart draws, so the call box, the Watching list, the
 *  EMA card's entry / stop / target, the chart's markers and the AI read quote one scale. Volume is left alone. See arenaPriceUnit in lib/coins.ts. */
export async function fetchOHLCV(coin: CoinId, bnInterval: string, bybitInterval: string, limit: number): Promise<OHLCV[]> {
  const list = await fetchOHLCVPerToken(coin, bnInterval, bybitInterval, limit);
  const u = arenaPriceUnit(coin);
  return u === 1 ? list : markStandIn(list.map(k => ({ ...k, open: k.open * u, high: k.high * u, low: k.low * u, close: k.close * u })), STAND_IN.has(list));
}

/** Row 376: true when these candles are a stand-in, not from the coin's first venue (fetchOHLCV marks them). */
export function isStandInSet(candles: readonly unknown[] | null | undefined): boolean {
  return !!candles && STAND_IN.has(candles);
}

/** Row 376: after stand-in candles the ribbon reads again after this long, at most STAND_IN_REREADS_MAX times per candle (the strategy's rule, row 375). */
export const STAND_IN_REREAD_MS = 45_000;
export const STAND_IN_REREADS_MAX = 3;

/* ── Initial / loading state ─────────────────────────────────────────────── */
export const STRATEGY_LOADING: StrategySignal = {
  verdict: 'LOADING', phase: 'Loading…', conditions: [],
  ema9_4h: null, ema20_4h: null, ema50_4h: null, sma200_1d: null,
  volMA20: null, lastVol: null, priceInValueZone: false,
  sl: null, tp: null, loading: true, error: null,
  signalTimestamp: null, signalAnchorPrice: null, signalDir: null, signalBarsAgo: null, turned: null,
  signalLongs: [], signalShorts: [], markersFilteredBySelection: false, strictHidesMarks: false, pendingSetup: null, lockedMarkers: [], signalLock: null, counterTrend: false,
  atrLast: null, ema50Slope: null,
  chopIndex: null, chopRegime: null,
  reversalWarnings: [],
  recentStats: null,
  weakEdge: false,
  selectionLabel: null,
  selectedReadings: [],
  verdictChangedBySelection: false,
};

/* ── Module-level kline cache - survives component unmount/remount ───────── */
interface KlineCacheEntry { cRibbon: OHLCV[]; c1d: OHLCV[]; fetchedAt: number }
const klineCache = new Map<string, KlineCacheEntry>();
/* The cache entry is valid while no candle has CLOSED since it was written,
   not for a fixed number of minutes (#316). The old 5-minute TTL had no
   relationship to the data it guarded: on a 1m chart it served a candle five
   periods old, and on a 1d chart it refetched 96 times to observe one change. */

/* ── TF → exchange interval strings ─────────────────────────────────────── */
export const TF_BN: Record<string, string> = {
  '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m',
  '1h': '1h', '2h': '2h', '4h': '4h', '1d': '1d', '1w': '1w', '1M': '1M',   // row 368: the ribbon on 1W and 1M
};
export const TF_BY: Record<string, string> = {
  '1m': '1', '5m': '5', '15m': '15', '30m': '30',
  '1h': '60', '2h': '120', '4h': '240', '1d': 'D', '1w': 'W', '1M': 'M',
};

/* ROW 368: 1W AND 1M CANDLES ARE NOT FIXED STEPS FROM 1970 (weeks open on Monday, months are 28 to 31 days), so the fixed-step timing below is not
   used for them: a weekly candle is closed 7 days after it opened, a monthly one when the next UTC month has begun, and the read is repeated
   hourly (through the shared cache, so about nothing per visitor). */
export const LONG_TFS = new Set(['1w', '1M']);
export function closedLong<T extends { time: number }>(candles: readonly T[], tf: string, nowMs: number): T[] {
  const closes = (t: number) => { if (tf === '1w') return t + 7 * 86_400_000; const d = new Date(t); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); };
  let end = candles.length;
  while (end > 0 && closes(candles[end - 1].time) > nowMs) end--;
  return candles.slice(0, end);
}

/* ── Main hook ───────────────────────────────────────────────────────────── */
export function useEMAStrategy(
  coin:         CoinId,
  tf:           string,
  fundingRate:  number | null,
  oiPct:        number | null,
  filterParams: SignalFilterParams = DEFAULT_FILTER_PARAMS,
  /* #985 gap 1: the chart's own signal, client-side only per the owner's
     ruling - Telegram/push alerts (checkEMASignal in
     app/api/telegram/alert/route.ts) are untouched and keep firing on the
     standard rule regardless of what a trader has selected here. Advisory
     only - added as one more row in `conditions`, the same way funding, open
     interest, volume and WaveTrend already are (none of those gate `verdict`
     either; only the ribbon/200D/value-zone core does). Scoped to indicators
     this hook can actually compute a value for without inventing new
     indicator math - RSI today, since it is already computed elsewhere in
     this file at the same period the registry defaults to (14). SMA is
     deliberately NOT wired to the panel's SMA chip: the 200-period SMA this
     hook already uses is a different, hardcoded core gate (above200D), and
     the registry's SMA chip defaults to a 12-period length nothing here
     computes - labelling the existing 200D condition as if it reflected a
     user-configurable SMA would be wrong, not incomplete. */
  // #1347 item 11: was `= []`, an optional param a caller could silently
  // omit and get the unpersonalised signal with no warning - the same
  // "dropped argument indistinguishable from a deliberate empty one" shape
  // as KLineProChart's own `indicators` prop (#1369). The one real caller
  // (app/arena/page.tsx) already always passes this explicitly; making it
  // required turns a future accidental omission into a compile error
  // instead of a silent wrong default.
  selection: readonly string[],
  /* #1613's grace period, owned by the caller rather than re-timed here (#1651).
     A funding rate that has not arrived yet must read as LOADING, never as a
     final word - and #1613 gave that rule to eight files while missing this
     one, which is how the Funding Rate row came to print "Funding unavailable"
     for a value that was merely still in flight. The flag is passed in rather
     than computed from a second 15s timer inside this hook, because two timers
     for one question is how the page and the panel come to disagree about
     whether the feed has landed. Required, not defaulted, for the same reason
     `selection` is: `= false` would read as "still loading" forever on a
     caller that forgot it, which is the failure this is fixing. */
  feedGraceOver: boolean,
  /* The trader's saved indicator settings (strategy_params), used ONLY to word the readings the AI read receives. Verdicts, gates and signals keep the standard settings (owner, 2026-11-17). Required, like `selection`, so an omitted argument cannot quietly send the defaults. */
  indicatorParams: Readonly<Record<string, Readonly<Record<string, string | number | boolean>>>>,
): StrategySignal {
  const { spreadMinPct, atrMult, persistBoost, rule } = filterParams;
  const [sig, setSig] = useState<StrategySignal>(STRATEGY_LOADING);
  const mountedRef    = useRef(true);
  const lastGoodAtRef = useRef(Date.now());
  /* Row 216: the signal put aside while an overdue load runs after a sleep (it belonged to a candle that is no longer the newest closed one). */
  const parkedSigRef = useRef<StrategySignal | null>(null);
  /* WHEN THE CANDLES WENT STALE (PM's review, 2026-12-25): set by a failed load, cleared ONLY by a successful one. A recompute from a new funding or OI figure keeps it, or it cleared the age line
     while the candles were still the old ones. */
  const staleSinceRef = useRef<number | null>(null);
  /* WHOSE SIGNAL IT IS (QA, E2b): the coin and timeframe the effect below last started for. On the render right after a switch, `sig` is still the previous coin's; until the effect has reset or
     recomputed it, the hook answers loading instead of the other coin's numbers. */
  const sigKeyRef = useRef('');
  /* the time of the last SUCCESSFUL candle read (QA, E3b): set where a load succeeds, not on every signal change, so a funding or OI recompute does not move the stale mark's age */

  // Live inputs read at compute time. Funding/OI tick frequently and the anti-chop
  // toggle swaps filter params - none of those need new candles, so they must not be
  // fetch-effect dependencies (that caused a full candle refetch + LOADING flash on
  // every funding update). They live in refs; a recompute-from-cache effect below
  // re-derives the signal when they change.
  const frRef        = useRef(fundingRate);
  const oiRef        = useRef(oiPct);
  const paramsRef    = useRef(filterParams);
  const selectionRef = useRef(selection);
  const graceRef     = useRef(feedGraceOver);
  const indParamsRef = useRef(indicatorParams);
  indParamsRef.current = indicatorParams;
  frRef.current        = fundingRate;
  oiRef.current         = oiPct;
  paramsRef.current     = filterParams;
  selectionRef.current  = selection;
  graceRef.current      = feedGraceOver;

  const candlesRef = useRef<{ coin: CoinId; tf: string; cRibbon: OHLCV[]; c1d: OHLCV[] } | null>(null);

  // Full signal computation from cached candles. Reassigned every render so it always
  // closes over the current coin/tf; the cache guard rejects stale candle sets.
  const computeRef = useRef<() => void>(() => {});
  computeRef.current = () => {
    const cached = candlesRef.current;
    if (!cached || cached.coin !== coin || cached.tf !== tf) return;
    const { cRibbon, c1d } = cached;
    const fundingRate  = frRef.current;
    const oiPct        = oiRef.current;
    const filterParams = paramsRef.current;
    const selection    = selectionRef.current;
    const feedGraceOver = graceRef.current;
    try {
        const cl4  = cRibbon.map(c => c.close);
        const vol4 = cRibbon.map(c => c.volume);
        const cl1d = c1d.map(c => c.close);

        // Indicator arrays
        const e9arr    = emaArr(cl4,  9);
        const e20arr   = emaArr(cl4, 20);
        const e50arr   = emaArr(cl4, 50);
        const s200arr  = cl1d.length >= 200 ? smaArr(cl1d, 200) : [];
        const atr14    = atrArr(cRibbon, 14);

        const ema9   = e9arr[e9arr.length - 1];
        const ema20  = e20arr[e20arr.length - 1];
        const ema50  = e50arr[e50arr.length - 1];
        const sma200: number | null = s200arr.length > 0 ? s200arr[s200arr.length - 1] : null;

        const price   = cl4[cl4.length - 1];
        const lastVol = vol4[vol4.length - 1];
        const volma20 = volMA(vol4, 20);
        const priceD  = cl1d[cl1d.length - 1];

        // Strategy rules - above200D falls back to ribbon direction when SMA200 is unavailable
        const ribbonBull = ema9 > ema20 && ema20 > ema50;
        const ribbonBear = ema50 > ema20 && ema20 > ema9;
        const have200D  = sma200 != null && !isNaN(sma200);
        const above200D = have200D ? priceD > sma200 : ribbonBull;

        // Value zone: price between the 9 and 20 EMA (from the correct side)
        const inVZoneLong  = ribbonBull && price <= ema9 && price >= ema20;
        const inVZoneShort = ribbonBear && price >= ema9 && price <= ema20;
        const inValueZone  = inVZoneLong || inVZoneShort;

        // Funding: for longs ≤ +0.05%; for shorts ≥ -0.05%
        const fundingOK = fundingRate == null ? null
          : ribbonBull ? fundingRate <= 0.0005
          : ribbonBear ? fundingRate >= -0.0005
          : null;

        // OI: not sharply dropping (> -5% in 1h is OK)
        const oiOK = oiPct == null ? null : oiPct > -5;

        // Volume on current 4H candle above MA
        const volAboveMA = volma20 > 0 && lastVol >= volma20;   // R10: "Volume Above MA" passes at the average or more (it was 0.7 x); used only in this checklist row

        // Verdict - decided by the ribbon's own direction; the daily 200 SMA only flags it counter-trend (judgeRibbon, strategyCore).
        const judged = judgeRibbon({ ribbonBull, ribbonBear, have200D, above200D, price, ema9, ema20, ema50, inVZoneLong, inVZoneShort, tfLabel: tf.toUpperCase() });
        let verdict: StrategyVerdict = judged.verdict;
        let phase = judged.phase;
        /* A SERIES THAT DID NOT MOVE GETS NO SETUP (#1651, lib/deadSeries.ts): its ribbon would read like a balanced market. */
        const deadSeries = notEnoughMovement(cRibbon);
        if (deadSeries) { verdict = 'FREEZE'; phase = 'Not enough movement to judge'; }
        const { counterTrend, judgeLong } = judged;

        /* #985 gap 1, second indicator (#997 was RSI, advisory-only). Owner
           ruled a selected indicator must be able to MOVE verdict, not just
           describe it - this is the first one that does.

           #1007 - CHANGED FROM smaNMArr(cl4, 12, 2) TO A GENUINE ROLLING
           MEAN (smaArr, already in strategyCore.ts for the 200D gate). The
           original gating used klinecharts' own recursive "SMA" formula at
           its registry default (length 12, weight 2), which is algebraically
           identical to EMA(12) (verified to 5.68e-14) - so selecting SMA
           duplicated an input the ribbon already runs on, and once MACD
           shipped (whose fast line is the SAME EMA(12)) a trader could
           select two chips believing they added two signals while adding
           one. The owner's ruling on #1007: make the indicator genuinely
           different rather than relabel the collision. A true rolling mean
           is the only value smaNMArr can never produce at any (N,M) - its
           recursive form is EMA-family for every M, just with a different
           decay constant - so this is not a parameter tweak, it is a
           different formula.

           THE COST, STATED RATHER THAN HIDDEN: klinecharts' own "SMA"
           indicator (what #1016's panel wiring actually draws on the chart
           when a trader selects this chip) is UNCHANGED - it still renders
           the recursive SMA(N,M) line, calcParams unaffected by this file.
           So the gating condition below and the line on the chart no longer
           compute the same thing when SMA is selected - a deliberate
           divergence, not an oversight, because the alternative (leaving
           gating on smaNMArr) is the redundancy #1007 exists to fix. The
           checklist row's own label says "rolling mean" rather than
           "SMA(12,2)" so this isn't silently different from what it says.

           GATING, DELIBERATELY ONE-DIRECTIONAL: can only make verdict more
           conservative, never invent or flip a direction the ribbon did not
           already establish. A SETUP downgrades to its matching TRENDING
           state when price disagrees with SMA; TRENDING and FREEZE are
           unchanged, both already non-entry. A wrong SMA value under this
           design can make a real setup look merely trending - never
           manufacture a BUY/SELL that was not already there, which is the
           safer failure direction for anything gating a trade call. */
        const smaSelected = selection.includes('SMA');
        const smaLast = smaSelected ? smaArr(cl4, 12).at(-1) : undefined;
        const smaValid = smaSelected && smaLast != null && isFinite(smaLast);
        let verdictChangedBySelection = false;
        if (smaValid) {
          if (verdict === 'LONG_SETUP' && price <= smaLast!) {
            verdict = 'TRENDING_LONG';
            phase   = 'Selected SMA disagrees with the entry - price at or below the 12-period rolling mean, waiting';
            verdictChangedBySelection = true;
          } else if (verdict === 'SHORT_SETUP' && price >= smaLast!) {
            verdict = 'TRENDING_SHORT';
            phase   = 'Selected SMA disagrees with the entry - price at or above the 12-period rolling mean, waiting';
            verdictChangedBySelection = true;
          }
        }

        /* #985 gap 1, third indicator (RSI advisory, SMA gating). Bollinger
           is genuinely independent of the ribbon, unlike SMA - its middle
           band is a plain rolling mean (bollingerBandsArr in
           strategyCore.ts), not an EMA anywhere, verified against
           klinecharts' actual bollingerBands.calc rather than a
           from-memory textbook writeup. Registry defaults (length 20,
           mult 2) - same per-indicator-param limitation as SMA and RSI.

           Same one-directional gating shape as SMA, same reason: a SETUP
           downgrades to its matching TRENDING state when price disagrees
           with the middle band's implied direction; TRENDING/FREEZE are
           unchanged. Two gating indicators can each independently
           downgrade the same verdict - checked in registration order,
           whichever fires first sets both the verdict and
           verdictChangedBySelection, and a second disagreement on an
           already-downgraded TRENDING state has nothing left to do (the
           condition rows below still show each one's own agree/disagree
           read regardless of who actually moved the verdict). */
        const bollSelected = selection.includes('BOLL');
        const bollLast = bollSelected ? bollingerBandsArr(cl4, 20, 2).at(-1) : undefined;
        const bollValid = bollSelected && bollLast != null;
        if (bollValid) {
          if (verdict === 'LONG_SETUP' && price <= bollLast!.mid) {
            verdict = 'TRENDING_LONG';
            phase   = 'Selected Bollinger disagrees with the entry - price at or below the middle band, waiting';
            verdictChangedBySelection = true;
          } else if (verdict === 'SHORT_SETUP' && price >= bollLast!.mid) {
            verdict = 'TRENDING_SHORT';
            phase   = 'Selected Bollinger disagrees with the entry - price at or above the middle band, waiting';
            verdictChangedBySelection = true;
          }
        }

        /* #985 gap 1, fourth indicator (RSI advisory, SMA + Bollinger gating).
           PSAR is genuinely independent of both - pure recursive high/low-
           extreme recursion (psarArr in strategyCore.ts), no moving average
           anywhere, matching klinecharts' actual `stopAndReverse.calc`
           including its own asymmetric acceleration-factor reset between the
           two reversal branches (see psarArr's doc comment) rather than a
           textbook-symmetric rewrite - so a PSAR selection here reads exactly
           the dot the chart draws when the same indicator is also selected on
           the panel (#1016). Registry defaults (start/step/max = 0.02/0.02/
           0.2, true units - klinecharts' own x100 internal scaling is a
           createIndicator/calcParams concern, not a psarArr one).

           A trailing dot BELOW price is PSAR's own bullish reading (an
           uptrend, not yet stopped-and-reversed); above price is bearish.
           Same one-directional gating shape as SMA/Bollinger: a SETUP
           downgrades to its matching TRENDING state when PSAR disagrees;
           TRENDING/FREEZE are unchanged. Three gating indicators can each
           independently fire on the same verdict - checked in registration
           order, whichever fires first sets both the verdict and
           verdictChangedBySelection. */
        const psarSelected = selection.includes('SAR');
        const psarLast = psarSelected ? psarArr(cRibbon, 0.02, 0.02, 0.2).at(-1) : undefined;
        const psarValid = psarSelected && psarLast != null && isFinite(psarLast);
        if (psarValid) {
          if (verdict === 'LONG_SETUP' && price <= psarLast!) {
            verdict = 'TRENDING_LONG';
            phase   = 'Selected PSAR disagrees with the entry - dot at or above price, waiting';
            verdictChangedBySelection = true;
          } else if (verdict === 'SHORT_SETUP' && price >= psarLast!) {
            verdict = 'TRENDING_SHORT';
            phase   = 'Selected PSAR disagrees with the entry - dot at or below price, waiting';
            verdictChangedBySelection = true;
          }
        }

        /* #985 gap 1, fifth and last indicator (RSI advisory, SMA + Bollinger
           + PSAR gating). MACD is built entirely from the EMA family - its
           fast/slow lines use the exact same recursive SMA(N,2) formula
           (macdArr in strategyCore.ts, matching klinecharts' actual
           movingAverageConvergenceDivergence.calc) that SMA's own registry
           entry uses. Named explicitly because it is NOT independent the way
           PSAR and Bollinger are: MACD's fast line (period 12) is
           SMA(12,2) - numerically identical to SMA's own registry default.
           Selecting both SMA and MACD is one signal doubled, not two
           independent ones (#1007) - real, worth knowing, and not a reason to
           block either: a trader who selects both gets a redundant vote, not
           a wrong one, and the panel does not currently warn about
           indicator-family overlap for any pair.

           DIF (the fast-minus-slow line) above DEA (its own signal-line
           smoothing) is MACD's bullish reading; below is bearish - the
           standard interpretation, and what `macd` (the histogram, `(dif-
           dea)*2`) already encodes in its sign. Same one-directional gating
           shape as the other three: a SETUP downgrades to its matching
           TRENDING state when MACD disagrees; TRENDING/FREEZE unchanged.
           Four gating indicators can now each independently fire - checked
           in registration order, whichever fires first wins. */
        const macdSelected = selection.includes('MACD');
        const macdLast = macdSelected ? macdArr(cl4, 12, 26, 9).at(-1) : undefined;
        const macdValid = macdSelected && macdLast != null && isFinite(macdLast.dif) && isFinite(macdLast.dea);
        if (macdValid) {
          if (verdict === 'LONG_SETUP' && macdLast!.dif <= macdLast!.dea) {
            verdict = 'TRENDING_LONG';
            phase   = 'Selected MACD disagrees with the entry - DIF at or below DEA, waiting';
            verdictChangedBySelection = true;
          } else if (verdict === 'SHORT_SETUP' && macdLast!.dif >= macdLast!.dea) {
            verdict = 'TRENDING_SHORT';
            phase   = 'Selected MACD disagrees with the entry - DIF at or above DEA, waiting';
            verdictChangedBySelection = true;
          }
        }

        // WaveTrend (Cipher B) confirmation - cross-from-extreme or divergence agreeing
        // with the verdict direction. A separate, orthogonal momentum confirmation
        // layered on top of the EMA ribbon, not a replacement for it.
        const wtDir: 'long' | 'short' | null =
          (verdict === 'LONG_SETUP' || verdict === 'TRENDING_LONG') ? 'long' :
          (verdict === 'SHORT_SETUP' || verdict === 'TRENDING_SHORT') ? 'short' : null;
        const wtConfirm = getWaveTrendConfirmation(cRibbon, wtDir);

        // #985 gap 1: RSI as an advisory condition, only when the trader has
        // selected it on the Strategy panel. Same period (14) the registry
        // defaults to and this file already uses for divergence detection -
        // not a second, differently-configured RSI. >50/<50 is a directional
        // lean, not the overbought/oversold thresholds - this is asking
        // "does momentum agree with the ribbon's direction", the same
        // question WaveTrend confirmation above already asks a different way.
        const rsiSelected = selection.includes('RSI');
        const rsiLast = rsiSelected ? rsiArr(cl4, 14).at(-1) : undefined;

        /* THE SELECTED INDICATORS' LATEST VALUES, FOR THE AI READ (#1631), with the trader's own settings: lib/indicatorReadings.ts (moved there unchanged, owner order 2026-11-19).
           The verdict and its gates above are untouched: they keep the standard settings. */
        const selectedReadings = selectedIndicatorReadings(cRibbon, selection, indParamsRef.current);
        /* NO RSI READING AT THE STANDARD SETTINGS (#1263): RSI is a chart layer now, not a selectable indicator, so `selection`
           never contains it. `rsiSelected`/`rsiLast` stay - the RSI
           advisory CONDITION below still uses them (it can never move the verdict, see :109). */

        // SL / TP (0.5% buffer beyond 50 EMA). The 2:1 is measured from the ENTRY THE CARD SHOWS (the 20 EMA), not from the last price.
        const BUF = 0.005;
        let sl: number | null = null;
        let tp: number | null = null;
        if (verdict === 'LONG_SETUP') {
          sl = ema50 * (1 - BUF);
          tp = ema20 + (ema20 - sl) * 2;
        } else if (verdict === 'SHORT_SETUP') {
          sl = ema50 * (1 + BUF);
          tp = ema20 - (sl - ema20) * 2;
        }

        // Conditions checklist
        const fmt = (n: number) => fmtPrice(n, COIN_DEC[coin]);   // R12: the detail lines (SMA, Bollinger, PSAR and MACD included) in the chart's price format, as `money` below; 4 decimals read 0 on small prices
        /* "$" for dollars, "HK$" for a Hong Kong dollar row - see currencyPrefix in lib/coins.ts. */
        const cur = currencyPrefix(coin);
        const money = (n: number) => `${cur}${fmtPrice(n, COIN_DEC[coin])}`;   // the chart's own price format, not 4 decimals
        const conditions: StrategyCondition[] = [
          {
            label: '200 SMA Filter (Daily)',
            reading: (!have200D || sma200 === null ? { key: 'EMA_READ_NOT_IN' } : { key: above200D ? 'EMA_READ_ABOVE_VALUE' : 'EMA_READ_BELOW_VALUE', vars: { value: money(sma200) } }) as RowReading,
            /* Against only when a long or short runs against the daily average. A tangled ribbon (no setupDir) points nowhere, so below the average is not Against. */
            pass:  have200D ? !counterTrend : null,
            detail: !have200D
              ? 'Insufficient daily history - ribbon used as trend proxy'
              : above200D
                ? `Price ${cur}${fmt(priceD)} above Daily 200 SMA ${cur}${sma200 !== null ? fmt(sma200) : '-'} - ${counterTrend ? 'against a short' : 'favours longs'}`
                : `Price ${cur}${fmt(priceD)} below Daily 200 SMA ${cur}${sma200 !== null ? fmt(sma200) : '-'} - ${counterTrend ? 'against a long' : 'favours shorts'}`,
            ...sma200Ref({ have200D, above200D, counterTrend, cur, priceD, sma200, fmt }),
          },
          ...(counterTrend ? [{
            label: 'Counter-trend',
            pass:  null,
            warn:  true,
            detail: `Counter-trend: price is ${above200D ? 'above' : 'below'} the daily 200 SMA, so this ${judged.setupDir === 'short' ? 'short' : 'long'} is against the daily trend.`,
            detailKey: (above200D ? (judged.setupDir === 'short' ? 'EMA_DETAIL_CT_ABOVE_SHORT' : 'EMA_DETAIL_CT_ABOVE_LONG') : (judged.setupDir === 'short' ? 'EMA_DETAIL_CT_BELOW_SHORT' : 'EMA_DETAIL_CT_BELOW_LONG')) as LabelKey,
          } as StrategyCondition] : []),
          {
            label: 'Ribbon Aligned',
            reading: ({ key: ribbonBull ? 'EMA_READ_FAST_OVER_SLOW' : ribbonBear ? 'EMA_READ_SLOW_OVER_FAST' : 'EMA_READ_MIXED' }) as RowReading,
            pass:  ribbonBull || ribbonBear,
            detail: ribbonBull
              ? `Bullish: EMA9 ${fmt(ema9)} > EMA20 ${fmt(ema20)} > EMA50 ${fmt(ema50)}`
              : ribbonBear
                ? `Bearish: EMA50 ${fmt(ema50)} > EMA20 ${fmt(ema20)} > EMA9 ${fmt(ema9)}`
                : `Not aligned - ribbon tangled`,
            ...ribbonRef({ ribbonBull, ribbonBear, ema9, ema20, ema50, fmt }),
          },
          {
            label: 'Trend Signal (fast/slow cross)',
            reading: ({ key: ema9 > ema20 ? 'EMA_READ_FAST_ABOVE_MID' : 'EMA_READ_FAST_BELOW_MID' }) as RowReading,
            pass:  judgeLong ? ema9 > ema20 : ema9 < ema20,
            detail: judgeLong
              ? (ema9 > ema20
                ? `EMA9 ${fmt(ema9)} crossed above EMA20 ${fmt(ema20)} - bullish cross`
                : `EMA9 ${fmt(ema9)} still below EMA20 ${fmt(ema20)} - no bullish cross yet`)
              : (ema9 < ema20
                ? `EMA9 ${fmt(ema9)} crossed below EMA20 ${fmt(ema20)} - bearish cross`
                : `EMA9 ${fmt(ema9)} still above EMA20 ${fmt(ema20)} - no bearish cross yet`),
            ...crossRef({ judgeLong, ema9, ema20, fmt }),
          },
          {
            label: 'Close vs EMA 50',
            reading: ({ key: price > ema50 ? 'EMA_READ_ABOVE_VALUE' : 'EMA_READ_BELOW_VALUE', vars: { value: money(ema50) } }) as RowReading,
            pass:  judgeLong ? price > ema50 : price < ema50,
            detail: judgeLong
              ? (price > ema50
                ? `Close ${cur}${fmt(price)} above EMA50 ${cur}${fmt(ema50)}`
                : `Close ${cur}${fmt(price)} below EMA50 ${cur}${fmt(ema50)}`)
              : (price < ema50
                ? `Close ${cur}${fmt(price)} below EMA50 ${cur}${fmt(ema50)}`
                : `Close ${cur}${fmt(price)} above EMA50 ${cur}${fmt(ema50)}`),
            ...closeRef({ judgeLong, price, ema50, cur, fmt }),
          },
          {
            label: 'Price in Value Zone',
            judged: inValueZone,
            reading: ({ key: inValueZone ? 'EMA_READ_INSIDE' : 'EMA_READ_OUTSIDE' }) as RowReading,
            pass:  (verdict === 'LONG_SETUP' || verdict === 'SHORT_SETUP') ? inValueZone : null,
            detail: inValueZone
              ? `Price in EMA9–EMA20 zone`
              : `Price not in EMA9–EMA20 zone`,
            ...zoneRef(inValueZone),
          },
          {
            label: 'Funding Rate',
            judged: fundingRate == null ? undefined : judgeLong ? fundingRate <= 0.0005 : fundingRate >= -0.0005,
            reading: (fundingRate == null ? { key: 'EMA_READ_NOT_IN' } : { text: `${fundingRate >= 0 ? '+' : ''}${(fundingRate * 100).toFixed(4)}%` }) as RowReading,
            pass:  fundingOK,
            /* #1651: three states, not two - see lib/fundingDetail.ts. `pass` was
               already correct (null for unknown); it was this TEXT that asserted
               "unavailable" the moment the value was null, which on 49 of our 50
               coins means "has not arrived yet". The rule lives in its own module
               so it can be unit-tested without rendering this hook - `conditions`
               is empty until candles are cached, so a test that renders the hook
               without stubbing the fetch would assert on nothing. */
            detail: fundingDetail(coin, fundingRate, fundingOK, feedGraceOver),
            ...fundingRef(coin, fundingRate, fundingOK, feedGraceOver),
          },
          {
            label: 'Open Interest Confirming',
            reading: (oiPct == null ? { key: 'EMA_READ_NOT_IN' } : { text: `${oiPct >= 0 ? '+' : ''}${oiPct.toFixed(2)}% 1h` }) as RowReading,
            pass:  oiOK,
            detail: oiPct == null
              ? 'Open interest data unavailable'
              : `Open interest ${oiPct >= 0 ? '+' : ''}${oiPct.toFixed(2)}% in 1h - ${oiOK ? 'stable or rising' : 'sharp drop'}`,
            ...oiDetailRef(oiPct, oiOK),
          },
          {
            label: 'Volume Above MA',
            reading: (volma20 > 0 ? { key: 'EMA_READ_OF_AVERAGE', vars: { pct: Math.round((lastVol / volma20) * 100) } } : { key: 'EMA_READ_NOT_IN' }) as RowReading,
            pass:  volAboveMA,
            detail: volma20 > 0
              ? `Candle vol ${(lastVol / 1e6).toFixed(2)}M vs MA ${(volma20 / 1e6).toFixed(2)}M (${(lastVol / volma20 * 100).toFixed(0)}%)`
              : 'Volume data unavailable',
            ...volumeRef(volma20, lastVol),
          },
          {
            label: 'WaveTrend Confirming',
            judged: wtConfirm.wt1Last == null || wtConfirm.wt2Last == null ? undefined : judgeLong ? wtConfirm.wt1Last > wtConfirm.wt2Last : wtConfirm.wt1Last < wtConfirm.wt2Last,
            reading: (wtConfirm.wt1Last == null || wtConfirm.wt2Last == null ? { key: 'EMA_READ_NOT_IN' } : { key: wtConfirm.wt1Last > wtConfirm.wt2Last ? 'EMA_READ_ABOVE_SIGNAL' : 'EMA_READ_BELOW_SIGNAL' }) as RowReading,
            pass:  wtConfirm.pass,
            detail: wtConfirm.detail,
            ...(wtConfirm.detailKey ? { detailKey: wtConfirm.detailKey, detailVars: wtConfirm.detailVars } : {}),
          },
          // #985 gap 1: only present when the trader has RSI selected -
          // absence from this list, not a null/failing row, is how "not
          // selected" is represented.
          ...(rsiSelected ? [{
            label: 'RSI Confirming',
            judged: rsiLast == null || !isFinite(rsiLast) ? undefined : judgeLong ? rsiLast > 50 : rsiLast < 50,
            reading: (rsiLast == null || !isFinite(rsiLast) ? { key: 'EMA_READ_NOT_IN' } : { text: rsiLast.toFixed(1) }) as RowReading,
            pass: (rsiLast == null || !isFinite(rsiLast)) ? null
              : (ribbonBull ? rsiLast > 50 : ribbonBear ? rsiLast < 50 : null),
            detail: (rsiLast == null || !isFinite(rsiLast))
              ? 'RSI unavailable'
              : `RSI(14) ${rsiLast.toFixed(1)} - ${ribbonBull
                  ? (rsiLast > 50 ? 'above 50, agrees with the bullish ribbon' : 'below 50, disagrees with the bullish ribbon')
                  : ribbonBear
                    ? (rsiLast < 50 ? 'below 50, agrees with the bearish ribbon' : 'above 50, disagrees with the bearish ribbon')
                    : 'ribbon not aligned either way'}`,
            ...indicatorRef('RSI', {
              valid: !(rsiLast == null || !isFinite(rsiLast)), ribbonBull, ribbonBear,
              bullAgrees: rsiLast != null && rsiLast > 50, bearAgrees: rsiLast != null && rsiLast < 50,
              vars: { value: rsiLast != null && isFinite(rsiLast) ? rsiLast.toFixed(1) : '' },
            }),
          }] : []),
          // #985 gap 1: SMA is gating (see the verdict block above) as well
          // as advisory - this row is what lets a trader see WHY a setup
          // downgraded to trending rather than only seeing the downgrade
          // happen. Present whenever selected, not only when it fires.
          ...(smaSelected ? [{
            label: 'SMA Confirming',
            judged: !smaValid ? undefined : judgeLong ? price > smaLast! : price < smaLast!,
            reading: (!smaValid ? { key: 'EMA_READ_NOT_IN' } : { key: price > smaLast! ? 'EMA_READ_ABOVE_VALUE' : 'EMA_READ_BELOW_VALUE', vars: { value: money(smaLast!) } }) as RowReading,
            pass: !smaValid ? null
              : (ribbonBull ? price > smaLast! : ribbonBear ? price < smaLast! : null),
            detail: !smaValid
              ? 'SMA unavailable'
              : `SMA(12) rolling mean ${smaLast!.toFixed(4)} - ${ribbonBull
                  ? (price > smaLast! ? 'price above, agrees with the bullish ribbon' : 'price at or below, disagrees with the bullish ribbon - setup downgraded if it was one')
                  : ribbonBear
                    ? (price < smaLast! ? 'price below, agrees with the bearish ribbon' : 'price at or above, disagrees with the bearish ribbon - setup downgraded if it was one')
                    : 'ribbon not aligned either way'}`,
            ...indicatorRef('SMA', {
              valid: smaValid, ribbonBull, ribbonBear,
              bullAgrees: smaValid && price > smaLast!, bearAgrees: smaValid && price < smaLast!,
              vars: { value: smaValid ? smaLast!.toFixed(4) : '' },
            }),
          }] : []),
          ...(bollSelected ? [{
            label: 'Bollinger Confirming',
            judged: !bollValid ? undefined : judgeLong ? price > bollLast!.mid : price < bollLast!.mid,
            reading: (!bollValid ? { key: 'EMA_READ_NOT_IN' } : { key: price > bollLast!.mid ? 'EMA_READ_ABOVE_MID' : 'EMA_READ_BELOW_MID' }) as RowReading,
            pass: !bollValid ? null
              : (ribbonBull ? price > bollLast!.mid : ribbonBear ? price < bollLast!.mid : null),
            detail: !bollValid
              ? 'Bollinger unavailable'
              : `Bollinger(20,2) mid ${bollLast!.mid.toFixed(4)} - ${ribbonBull
                  ? (price > bollLast!.mid ? 'price above, agrees with the bullish ribbon' : 'price at or below, disagrees with the bullish ribbon - setup downgraded if it was one')
                  : ribbonBear
                    ? (price < bollLast!.mid ? 'price below, agrees with the bearish ribbon' : 'price at or above, disagrees with the bearish ribbon - setup downgraded if it was one')
                    : 'ribbon not aligned either way'}`,
            ...indicatorRef('BOLL', {
              valid: bollValid, ribbonBull, ribbonBear,
              bullAgrees: bollValid && price > bollLast!.mid, bearAgrees: bollValid && price < bollLast!.mid,
              vars: { value: bollValid ? bollLast!.mid.toFixed(4) : '' },
            }),
          }] : []),
          ...(psarSelected ? [{
            label: 'PSAR Confirming',
            judged: !psarValid ? undefined : judgeLong ? price > psarLast! : price < psarLast!,
            reading: (!psarValid ? { key: 'EMA_READ_NOT_IN' } : { key: price > psarLast! ? 'EMA_READ_DOT_BELOW' : 'EMA_READ_DOT_ABOVE' }) as RowReading,
            pass: !psarValid ? null
              : (ribbonBull ? price > psarLast! : ribbonBear ? price < psarLast! : null),
            detail: !psarValid
              ? 'PSAR unavailable'
              : `PSAR ${psarLast!.toFixed(4)} - ${ribbonBull
                  ? (price > psarLast! ? 'dot below price, agrees with the bullish ribbon' : 'dot at or above price, disagrees with the bullish ribbon - setup downgraded if it was one')
                  : ribbonBear
                    ? (price < psarLast! ? 'dot above price, agrees with the bearish ribbon' : 'dot at or below price, disagrees with the bearish ribbon - setup downgraded if it was one')
                    : 'ribbon not aligned either way'}`,
            ...indicatorRef('PSAR', {
              valid: psarValid, ribbonBull, ribbonBear,
              bullAgrees: psarValid && price > psarLast!, bearAgrees: psarValid && price < psarLast!,
              vars: { value: psarValid ? psarLast!.toFixed(4) : '' },
            }),
          }] : []),
          ...(macdSelected ? [{
            label: 'MACD Confirming',
            judged: !macdValid ? undefined : judgeLong ? macdLast!.dif > macdLast!.dea : macdLast!.dif < macdLast!.dea,
            reading: (!macdValid ? { key: 'EMA_READ_NOT_IN' } : { key: macdLast!.dif > macdLast!.dea ? 'EMA_READ_LINE_ABOVE' : 'EMA_READ_LINE_BELOW' }) as RowReading,
            pass: !macdValid ? null
              : (ribbonBull ? macdLast!.dif > macdLast!.dea : ribbonBear ? macdLast!.dif < macdLast!.dea : null),
            detail: !macdValid
              ? 'MACD unavailable'
              : `MACD DIF ${macdLast!.dif.toFixed(4)} / DEA ${macdLast!.dea.toFixed(4)} - ${ribbonBull
                  ? (macdLast!.dif > macdLast!.dea ? 'DIF above DEA, agrees with the bullish ribbon' : 'DIF at or below DEA, disagrees with the bullish ribbon - setup downgraded if it was one')
                  : ribbonBear
                    ? (macdLast!.dif < macdLast!.dea ? 'DIF below DEA, agrees with the bearish ribbon' : 'DIF at or above DEA, disagrees with the bearish ribbon - setup downgraded if it was one')
                    : 'ribbon not aligned either way'}`,
            ...indicatorRef('MACD', {
              valid: macdValid, ribbonBull, ribbonBear,
              bullAgrees: macdValid && macdLast!.dif > macdLast!.dea, bearAgrees: macdValid && macdLast!.dif < macdLast!.dea,
              vars: { dif: macdValid ? macdLast!.dif.toFixed(4) : '', dea: macdValid ? macdLast!.dea.toFixed(4) : '' },
            }),
          }] : []),
        ];

        // The newest signal the chart draws (set below, once the markers are known).
        let signalTimestamp: number | null = null;
        let signalAnchorPrice: number | null = null;
        let signalDir: 'long' | 'short' | null = null;
        let turnedNow: { ts: number; dir: 'long' | 'short' } | null = null;
        let signalBarsAgo: number | null = null;
        const SLOPE_BARS     = 5;   // the EMA50 slope the AI read receives as context (ema50Slope below); it does not decide a signal

        // The last signal on the card, in the AI context and for the sound is the NEWEST MARKER THE CHART DRAWS (R1, PM's review 2026-12-25): set below, once the
        // markers are known. A separate backward cross scan used to pick an older or opposite cross than the arrow the trader sees.

        // Chart markers - delegated to the shared core (lib/strategyCore.ts) so live
        // signals and the backtest engine run the exact same detection logic and can
        // never silently drift apart. See strategyCore.ts for the full rule writeup:
        // one rule per mode (row 364) and Buy / Sell alternation on SHOWN signals (a chased signal is hidden and not counted as given: lib/chaseGuard.ts).
        const detected = detectEMASignals(cRibbon, tf, filterParams);
        /* ROW 365: with the strict switch on, does the default rule have a mark in the newest candles that the strict rule does not? (timestamp and direction) */
        let strictHidesMarks = false;
        if (filterParams.rule === 'strict') {
          const from = cRibbon.length - STRICT_NOTE_BARS;
          const strictKeys = new Set([...detected.signalLongs, ...detected.signalShorts].map(s => `${s.timestamp}:${s.dir}`));
          const loose = detectEMASignals(cRibbon, tf, DEFAULT_FILTER_PARAMS);
          strictHidesMarks = [...loose.signalLongs, ...loose.signalShorts].some(s => s.index >= from && !strictKeys.has(`${s.timestamp}:${s.dir}`));
        }

        /* EVERY SELECTED INDICATOR TAKES PART IN THE MARKERS (#985 gap, owner 2026-11-12: changing an
           indicator updates the buy/sell markers live). A marker survives only where ALL selected
           marker-participating indicators AGREE with its direction AT ITS OWN BAR - the same per-bar
           tests the verdict gate above uses on the latest bar, lifted to each marker's `armIndex`.

           ALIGNMENT: `armIndex` indexes `cRibbon`, and `cl4 = cRibbon.map(c => c.close)` (line ~355),
           so `cl4[i]`, `cRibbon[i]` and every series below share one index - checked, not assumed,
           because a series on a different candle array indexed by this `armIndex` would hide the
           wrong markers and look like data.

           RSI DOES NOT PARTICIPATE: it is advisory everywhere else in this hook (its gate can never
           move the verdict, see :109) and the approved panel moves it to the always-on chart layers,
           so it is not one of the four here. A MISSING value at a bar does not disagree - it hides
           nothing - matching the `isFinite`/null guards the verdict gate already uses, and keeping a
           warm-up bar from silently emptying the early chart. An EMPTY (or RSI-only) selection filters
           nothing: the base markers, unchanged - which is also what Telegram/push fire on, since the
           alert route builds its own signal server-side and never sees the selection. */
        const markerFilterFor = (candles: typeof cRibbon) => {
          const closes = candles.map(c => c.close);
          const smaSeries  = smaSelected  ? smaArr(closes, 12)             : null;
          const bollSeries = bollSelected ? bollingerBandsArr(closes, 20, 2) : null;
          const psarSeries = psarSelected ? psarArr(candles, 0.02, 0.02, 0.2) : null;
          const macdSeries = macdSelected ? macdArr(closes, 12, 26, 9)     : null;
          const markerAgrees = (i: number, dir: 'long' | 'short'): boolean => {
            if (smaSeries) { const v = smaSeries[i]; if (v != null && isFinite(v) && (dir === 'long' ? closes[i] <= v : closes[i] >= v)) return false; }
            if (bollSeries) { const b = bollSeries[i]; if (b != null && (dir === 'long' ? closes[i] <= b.mid : closes[i] >= b.mid)) return false; }
            if (psarSeries) { const p = psarSeries[i]; if (p != null && isFinite(p) && (dir === 'long' ? closes[i] <= p : closes[i] >= p)) return false; }
            if (macdSeries) { const m = macdSeries[i]; if (m != null && isFinite(m.dif) && isFinite(m.dea) && (dir === 'long' ? m.dif <= m.dea : m.dif >= m.dea)) return false; }
            return true;
          };
          return markerAgrees;
        };
        const markersFilteredBySelection = smaSelected || bollSelected || psarSelected || macdSelected;
        const markerAgrees = markerFilterFor(cRibbon);
        const keepLong  = (s: { armIndex: number }) => !markersFilteredBySelection || markerAgrees(s.armIndex, 'long');
        const keepShort = (s: { armIndex: number }) => !markersFilteredBySelection || markerAgrees(s.armIndex, 'short');
        const keptLongs  = detected.signalLongs.filter(keepLong);
        const keptShorts = detected.signalShorts.filter(keepShort);
        const signalLongs  = keptLongs.map(s => ({ timestamp: s.timestamp, anchorPrice: s.anchorPrice, pending: s.pending, firedAt: cRibbon[s.index].time }));
        const signalShorts = keptShorts.map(s => ({ timestamp: s.timestamp, anchorPrice: s.anchorPrice, pending: s.pending, firedAt: cRibbon[s.index].time }));
        {
          const newest = [...signalLongs.map(m => ({ m, dir: 'long' as const })), ...signalShorts.map(m => ({ m, dir: 'short' as const }))]
            .sort((x, y) => y.m.timestamp - x.m.timestamp)[0];
          if (newest) {
            /* row 388 (e): the rule's own last mark is the one named here (a selected indicator did not remove it), so its "over" belongs to it */
            const ruleLast = [...detected.signalLongs, ...detected.signalShorts].sort((x, y) => y.timestamp - x.timestamp)[0];
            turnedNow = detected.turned && ruleLast && ruleLast.timestamp === newest.m.timestamp ? detected.turned : null;
            const at = cRibbon.findIndex(c => c.time === newest.m.timestamp);
            signalTimestamp   = newest.m.timestamp;
            signalAnchorPrice = newest.m.anchorPrice;
            signalDir         = newest.dir;
            signalBarsAgo     = at >= 0 ? cRibbon.length - 1 - at : null;   // bars, not wall time: the unit the chart and the spec are in
          }
        }
        /* The same rule and the same selected indicators, with the live candle added. */
        const formingFrom = (bars: readonly LiveBar[]): FormingSignal[] => {
          const live = liveCandleFor(cRibbon, bars);
          if (!live) return [];
          const series = [...cRibbon, live];
          const n = series.length - 1;
          const found = detectEMASignals(series, tf, filterParams);
          const agrees = markerFilterFor(series);
          return [...found.signalLongs, ...found.signalShorts]
            .filter(s => s.index === n && agrees(s.armIndex, s.dir))
            .map(s => ({ timestamp: live.time, dir: s.dir }));
        };
        /* pendingSetup mirrors a LIVE marker, so it is derived from the FILTERED set: a pending setup
           whose marker a selected indicator just removed must not linger as text under a chart that no
           longer shows it. `lockedMarkers` and the recent record below stay on the BASE detection -
           the lock is a plan-state artifact unrelated to the selection, and the record is the EMA
           strategy's own track record, which must not lurch every time a chip is toggled. */
        const pendingSetup  = pendingSetupOf([...keptLongs, ...keptShorts]);
        const lockedMarkers = [...detected.signalLongs, ...detected.signalShorts].map(s => ({ timestamp: s.timestamp, anchorPrice: cRibbon[s.armIndex].high }));

        // Recent record - confirmed signals only (pending have unreliable fillPrice at live edge)
        const confirmedSignals = [...detected.signalLongs, ...detected.signalShorts].filter(s => !s.pending);
        const simTrades = simulateTrades(confirmedSignals, cRibbon, coin);
        const rsWins    = simTrades.filter(t => t.outcome === 'win').length;
        const rsLosses  = simTrades.filter(t => t.outcome === 'loss').length;
        const rsOpen    = simTrades.filter(t => t.outcome === 'open').length;
        const rsNetR    = simTrades.reduce((a, t) => a + t.rMultiple, 0);
        const recentStats = simTrades.length > 0
          ? { total: simTrades.length, wins: rsWins, losses: rsLosses, open: rsOpen, netR: rsNetR }
          : null;
        const rsClosed = rsWins + rsLosses;
        const weakEdge = rsClosed >= 5 && (rsWins / rsClosed) < 0.4;

        // Expose ATR and EMA50 slope for Grok context (Quick/Deep Research + chatbot)
        const atrLast = isFinite(atr14[atr14.length - 1]) ? atr14[atr14.length - 1] : null;
        const slopeIdx = e50arr.length - 1;
        const ema50Slope = (slopeIdx >= SLOPE_BARS && isFinite(e50arr[slopeIdx - SLOPE_BARS]))
          ? (e50arr[slopeIdx] - e50arr[slopeIdx - SLOPE_BARS]) / e50arr[slopeIdx - SLOPE_BARS]
          : null;

        // Choppiness Index - warns the trader the coin is range-bound right now,
        // rather than relying on the persistence filter to silently eat the signal.
        const chopArr = choppinessIndexArr(cRibbon, 14);
        const chopLast = chopArr[chopArr.length - 1];
        const chopIndex = isFinite(chopLast) ? chopLast : null;
        const chopRegime = chopIndex != null ? chopRegimeFor(chopIndex) : null;

        // RSI divergence - leading reversal warning, same candle window, no extra fetch.
        // T16: the clear divergences only (lib/divergence.ts clearDivergences); barsAgo for the Confluence penalty, which counts only a recent one.
        const reversalWarnings = clearDivergences(cRibbon, detectRSIDivergence(cRibbon, 14), 14)
          .map(e => ({ timestamp: e.timestamp, anchorPrice: e.anchorPrice, dir: e.dir, barsAgo: cRibbon.length - 1 - e.index }));

        if (!mountedRef.current) return;
        setSig({
          ...(staleSinceRef.current != null ? { staleSince: staleSinceRef.current } : {}),
          verdict, phase, conditions,
          ema9_4h: ema9, ema20_4h: ema20, ema50_4h: ema50, sma200_1d: sma200,
          lean: ribbonBull || ribbonBear || judged.setupDir ? (judgeLong ? 'long' : 'short') : null,
          volMA20: volma20, lastVol, priceInValueZone: inValueZone,
          sl, tp, loading: false, error: null,
          signalTimestamp, signalAnchorPrice, signalDir, signalBarsAgo, turned: turnedNow,
          signalLongs, signalShorts, formingFrom, markersFilteredBySelection, strictHidesMarks, closedTail: cRibbon.slice(-3), rsiByTf: rsiFromCandles(cRibbon, TF_MS[tf] ?? 0, c1d), pendingSetup, lockedMarkers, counterTrend,
          chopIndex, chopRegime,
          reversalWarnings,
          atrLast, ema50Slope,
          recentStats, weakEdge,
          selectionLabel: describeSelection(selection),
          selectedReadings,
          verdictChangedBySelection,
        });
    } catch (err) {
      if (!mountedRef.current) return;
      // #1058: the real error, before it's collapsed to an opaque string the
      // UI can't distinguish from any other failure - this is what "Signal
      // unavailable right now" was hiding.
      console.error('[useEMAStrategy] compute failed:', err);
      setSig({ ...STRATEGY_LOADING, loading: false, error: String(err) });
    }
  };

  /* Fetch candles when coin/tf change (and every 5 min) - the only path that hits
     the network or shows the LOADING state. If module-level cache is fresh, serve
     it immediately (no loading flash) and refresh in background. */
  /* MOUNTED MEANS THE COMPONENT, NOT THE LATEST COIN (race hunt #1263 B). The coin/timeframe effect below used to set this false in its cleanup and true again at the start of the next run, so a load that was
     in flight at a switch found it true again, passed the check, wrote the OLD coin's candles into the new coin's signal and started a poll timer nobody could clear. Each run now has its own `cancelled`. */
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  useEffect(() => {
    /* No timeframe yet (the Arena has not decided it, item U): nothing is read. */
    if (!tf) { setSig(STRATEGY_LOADING); return; }
    let cancelled = false;   // this run only: set by its own cleanup, never set back
    let lateLoad = false;    // R2: the last good load ended before the candle that just closed
    /* ROW 376: STAND-IN CANDLES ARE READ AGAIN SOON. When the timeframe's set or the 1d set came from another venue than the coin's first
       (isStandInSet), the signal is shown as usual and the next load comes after STAND_IN_REREAD_MS, at most STAND_IN_REREADS_MAX times per candle (one
       counter for both sets, one timer), so the ribbon's marks and the chart read one venue again soon. */
    let readSoon = false, standInCandle: number | null = null, standInReads = 0;

    const cacheKey = `${coin}:${tf}`;
    const cached = klineCache.get(cacheKey);
    const longTf = LONG_TFS.has(tf);
    const intervalMs = longTf ? TF_MS['1h'] : TF_MS[tf] ?? TF_MS['4h'];   // row 368: 1W / 1M are read again hourly
    const cacheHit = !!cached && sameCandle(cached.fetchedAt, intervalMs, Date.now());

    staleSinceRef.current = null;   // a new coin or timeframe starts fresh
    sigKeyRef.current = `${coin}|${tf}`;
    if (cacheHit) {
      candlesRef.current = { coin, tf, cRibbon: cached.cRibbon, c1d: cached.c1d };
      computeRef.current();
    } else {
      setSig(STRATEGY_LOADING);
      candlesRef.current = null;
    }

    const bnInterval = TF_BN[tf] ?? '4h';
    const byInterval = TF_BY[tf] ?? '240';

    /* lib/firstFailRetry.ts: failed reads in a row, whether a read failed (not "too few candles", which is an answer), and whether a signal has been shown */
    let failsInRow = 0, readFailed = false, hadSignal = false;
    const firstFail = { used: false };   // the short wait, once for this coin and timeframe
    const load = async (): Promise<boolean> => {
      /* ROW 216: the moment the request started; a load that was running when the device fell asleep answers with candles from before it (see the cutoff below). */
      const requestedAt = Date.now();
      try {
        const [rawRibbon, raw1d] = await Promise.all([
          fetchOHLCV(coin, bnInterval, byInterval, 1000),
          fetchOHLCV(coin, '1d', 'D', 300),   // row 366: 300 daily candles (the MA 200 and the trend need no more), answered from the alert pass's set
        ]);
        if (cancelled || !mountedRef.current) return false;   // a switch happened while the fetch was in flight: this run's answer is not wanted

        /* CLOSED CANDLES ONLY (#316) - dropped here, at the single point every
         * consumer downstream reads from, rather than in each of them.
         *
         * The exchange returns the in-progress bar as the last element and we
         * used the array as-is, so the EMA/ATR/choppiness arrays all had a
         * partial final value, a cross could appear mid-candle and vanish
         * before the close, and simulateTrades resolved outcomes against a bar
         * that had not finished printing. The signal shown was not necessarily
         * a signal any candle ever closed on.
         *
         * A signal is decided by one closed candle (row 364), so there is no
         * forming or hollow marker. */
        const nowMs = Date.now();
        /* Closed as of the REQUEST (row 216): the candle that was still forming when the request started is never counted as closed, however late the answer came. */
        const cRibbon = longTf ? closedLong(rawRibbon, tf, requestedAt - CLOSE_SKEW_MS) : dropForming(rawRibbon, intervalMs, requestedAt - CLOSE_SKEW_MS);   // closed in the cache too (see lib/useStrategySignal.ts, PM's review 2026-12-25)
        const c1d     = dropForming(raw1d, TF_MS['1d'], requestedAt - CLOSE_SKEW_MS);
        /* 1W / 1M: the ribbon's first possible signal is the 60th candle (RIBBON_MIN_INDEX), so fewer is the card's "not enough candle history" */
        if (cRibbon.length < (longTf ? 60 : 55) || c1d.length < 5) {
          /* A stable sentinel, not display text (#1024) - EMASignal.tsx maps
             this to a translated label, the same shape OnChainScore already
             uses for its own known-error codes. */
          setSig({ ...STRATEGY_LOADING, loading: false, error: 'INSUFFICIENT_DATA', signalTimestamp: null, signalAnchorPrice: null, signalDir: null, signalBarsAgo: null });
          return false;
        }
        lateLoad = !longTf && endsBeforeJustClosed(cRibbon[cRibbon.length - 1]?.time, intervalMs, nowMs - CLOSE_SKEW_MS);   // R2: read again soon, see scheduleNext
        const newest = cRibbon[cRibbon.length - 1]?.time ?? null;
        if (newest !== standInCandle) { standInCandle = newest; standInReads = 0; }
        if ((isStandInSet(rawRibbon) || isStandInSet(raw1d)) && standInReads < STAND_IN_REREADS_MAX) { readSoon = true; standInReads += 1; }
        klineCache.set(cacheKey, { cRibbon, c1d, fetchedAt: Date.now() });
        lastGoodAtRef.current = Date.now();
        candlesRef.current = { coin, tf, cRibbon, c1d };
        staleSinceRef.current = null;
        parkedSigRef.current = null;   // row 216: a good load replaces the parked signal before it computes the new one
        computeRef.current();
        failsInRow = 0; hadSignal = true;
        return true;
      } catch (err) {
        if (cancelled || !mountedRef.current) return false;
        failsInRow += 1; readFailed = true;
        // #1058: same as the compute-path catch above - log before stringifying.
        console.error('[useEMAStrategy] kline fetch failed:', err);
        /* A FAILED REFRESH KEEPS THE PREVIOUS SIGNAL (audit A15, owner's feature-freeze order): it used to replace verdict, levels and record with the loading object plus an error, and the Confluence score silently dropped its EMA factor. With a good signal on screen it stays, marked with the time it was last confirmed (the retry runs within a minute); the failure state only shows when there never was one. */
        if (staleSinceRef.current == null) staleSinceRef.current = lastGoodAtRef.current;
        setSig(prev => (!prev.loading && !prev.error && prev.verdict !== 'LOADING' ? { ...prev, staleSince: prev.staleSince ?? lastGoodAtRef.current } : { ...STRATEGY_LOADING, loading: false, error: String(err) }));
        return false;
      }
    };

    /* Recompute WHEN A CANDLE CLOSES, not every five minutes (#316).
     *
     * The old fixed interval was wrong in both directions at once: on 1m it
     * missed four closes out of five, and on 1d it woke 96 times to observe a
     * single change. Signals only change on a close, so that is when to look.
     *
     * CLOSE_SKEW_MS of grace after the boundary - the exchange does not have
     * the closed candle at boundary+0ms and our clock is not theirs. Asking
     * too early returns the previous candle and leaves the signal a full
     * period behind, which is this bug approached from the other side.
     *
     * A failed load retries on the shorter of the next close and a minute,
     * rather than waiting out a 4h period on a transient network error.
     *
     * Still a timer, not the chart's WebSocket. The socket is the better
     * trigger and QA is right that it is the real answer - it is a larger
     * change than this one and is tracked separately on #316. */
    let timer: ReturnType<typeof setTimeout> | null = null;
    /* ROW 216: when the timer was due and whether a load is running (lib/candleWake.ts); one load at a time. */
    let dueAt: number | null = null;
    let running = false;
    const scheduleNext = (ok: boolean) => {
      running = false;
      if (cancelled || !mountedRef.current) return;
      /* A load that failed while the signal was put aside for being outdated gives it back, with its age: last good value, not a failure line. */
      const parked = parkedSigRef.current;
      parkedSigRef.current = null;
      if (!ok && parked) setSig({ ...parked, staleSince: parked.staleSince ?? lastGoodAtRef.current });
      const untilClose = msUntilNextClose(intervalMs, Date.now()) + CLOSE_SKEW_MS + 1_000;   // one second past the cache turnover, never at it
      // R2: a good load that ended before the candle that just closed (the venue is late) is read again in LATE_REPEAT_MS, not a period later.
      const usualFail = Math.min(untilClose, 60_000);
      const wait = ok && lateLoad ? LATE_REPEAT_MS : ok && readSoon ? Math.min(untilClose, STAND_IN_REREAD_MS) : ok ? untilClose : readFailed ? Math.min(usualFail, waitAfterFailedRead(firstFail, failsInRow, hadSignal, usualFail)) : usualFail;
      readFailed = false;
      if (ok && lateLoad) lateLoad = false;
      readSoon = false;
      dueAt = Date.now() + wait;
      timer = setTimeout(tick, wait);
    };
    // Driven by the RESOLVED value, not by a rejection: load() catches its own
    // errors to surface them in the UI, so the rejection branch would be dead
    // code and every failure would wait out a full candle period.
    const tick = () => {
      if (running || cancelled) return;
      running = true;
      if (timer) { clearTimeout(timer); timer = null; }
      dueAt = null;
      /* Row 216: an unexpected rejection still reaches scheduleNext (which clears `running`), so a wake-up can always load again. Each venue read in
         fetchOHLCV ends after 12 s, so a load always ends. */
      void load().catch(() => false).then(scheduleNext);
    };

    tick();

    /* ROW 216: THE TIMER IS WOKEN WHEN A SLEEP FROZE IT. Past its due time the load runs at once. When the signal on screen belongs to a candle that is no
       longer the newest closed one, it is put aside first (the loading state, no markers of the old signal), and given back with its age if the load fails. */
    const offWake = wakeWhenOverdue(() => dueAt, () => {
      if (running || cancelled) return;
      const last = candlesRef.current?.cRibbon?.at(-1)?.time ?? null;
      if (!longTf && newerCandleClosed(last, intervalMs, Date.now())) {
        setSig(prev => {
          if (prev.loading || prev.error || prev.verdict === 'LOADING') return prev;
          parkedSigRef.current = prev;
          return STRATEGY_LOADING;
        });
      }
      tick();
    });

    return () => {
      cancelled = true;
      offWake();
      parkedSigRef.current = null;
      if (timer) clearTimeout(timer);
    };
  }, [coin, tf]);

  /* Funding/OI ticks and anti-chop filter changes: re-derive conditions from the
     cached candles - no refetch, no LOADING flash, chart markers stay put. */
  useEffect(() => {
    /* Row 216: while a signal is parked for an overdue load, a funding or OI tick must not recompute on the OLD candles and put the old signal back
       as current. The load that is running computes from the new candles. */
    if (parkedSigRef.current) return;
    computeRef.current();
     // feedGraceOver (#1651): the grace expiring changes the Funding Rate row's
     // text from "loading…" to "unavailable" with no new data arriving, so it has
     // to re-derive on the flag alone - otherwise the row stays on "loading…"
     // until the next funding tick, which for a dead feed never comes.
  }, [fundingRate, oiPct, spreadMinPct, atrMult, persistBoost, rule, selection, feedGraceOver, indicatorParams]);

  return sigKeyRef.current === `${coin}|${tf}` ? sig : STRATEGY_LOADING;
}

/* ── Grok context summary line ───────────────────────────────────────────── */
/** Past this many bars on its own timeframe, the latest signal is OLD rather than current.
 *
 * PM's ruling, 2026-11-11, under the standing rule that every figure carries its age: the verdict
 * follows the ribbon's side however far back the signal fired, so a stale one used to read as
 * current to both the model and the ribbon-agreement check. 50 is a product decision, not a
 * measured threshold, and is stated as such rather than dressed up. */
export const SIGNAL_OLD_BARS = 50;
/** How many of the newest candles the strict-switch line looks at (row 365): about what the chart shows at its default zoom. */
export const STRICT_NOTE_BARS = 150;

export function strategyToGrokLine(sig: StrategySignal, tf = '4h'): string {
  if (sig.loading || sig.verdict === 'LOADING') return 'Loading…';
  // A locked coin gives the AI no buy or sell read either: nothing here can leak what the page is not showing.
  if (sig.signalLock) return `[${tf.toUpperCase()} ribbon] signals locked for this coin on the viewer's plan - no setup read`;
  if (sig.error) return `Error: ${sig.error}`;
  const passing = sig.conditions.filter(c => c.pass === true).length;
  const total   = sig.conditions.filter(c => c.pass !== null).length;
  const condStr = `${passing}/${total} conditions passing`;
  const sltp    = sig.sl && sig.tp
    // #1631 B (PM audit): decimals by size - toFixed(4) printed PEPE's and BONK's stop and target as $0.0000.
    ? ` · SL ${priceText(sig.sl)} · TP ${priceText(sig.tp)}`
    : '';
  // judgeRibbon already ends the phase with the flag; this covers a phase that a selected indicator rewrote.
  const counter = sig.counterTrend && !sig.phase.includes('counter-trend') ? ' · COUNTER-TREND vs the daily 200 SMA' : '';
  /* THE AGE TRAVELS WITH THE SIGNAL (#1583/#1541). The verdict describes the ribbon's side, which
     holds for as long as the ribbon does - so a signal from 32 bars back produced a line the model
     read as a fresh call. Bars, not a date: the model is reasoning on this timeframe's candles. */
  /* row 388 (e): a signal the trend has turned against is said to be over, so the read never takes it as the standing call */
  const over = sig.turned && sig.signalBarsAgo != null
    ? ` · last ${sig.signalDir ?? ''} signal ${sig.signalBarsAgo} bars ago is OVER: the trend turned ${sig.turned.dir === 'short' ? 'down' : 'up'} at ${new Date(sig.turned.ts).toISOString().slice(0, 16)}Z and no ${sig.turned.dir === 'short' ? 'Sell' : 'Buy'} was given because the price had already moved too far - do not treat the ${sig.signalDir ?? ''} signal as standing`
    : null;
  const age = over != null ? over : sig.signalBarsAgo == null ? ''
    : sig.signalBarsAgo >= SIGNAL_OLD_BARS
    ? ` · last ${sig.signalDir ?? ''} signal ${sig.signalBarsAgo} bars ago - OLD, treat as context not a current call`
    : ` · last ${sig.signalDir ?? ''} signal ${sig.signalBarsAgo} bars ago`;
  /* #1631: the selected indicators' latest values ride HERE, on the emaStrategy ctx line, so they
     reach the read with no new context key and the same server-side cap + sanitising. Only
     value-bearing selected indicators are in the list (see StrategySignal.selectedReadings), which
     is what lets buildArenaPrompt tell the model to weigh ONLY these and nothing it has no value for. */
  const readings = sig.selectedReadings.length
    ? ` · selected indicator readings — ${sig.selectedReadings.map(r => r.text).join('; ')}`
    : '';
  return `[${tf.toUpperCase()} ribbon + 1D SMA200 filter] ${sig.verdict} · ${sig.phase}${counter} · ${condStr}${sltp}${age}${readings}`;
}
