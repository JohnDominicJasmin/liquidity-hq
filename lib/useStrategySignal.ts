'use client';
import { waitAfterFailedRead } from './firstFailRetry.ts';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CoinId } from './marketStore.ts';
import { fetchOHLCV, TF_BN, TF_BY, LONG_TFS, closedLong, isStandInSet } from './useEMAStrategy.ts';
import { TF_MS, CLOSE_SKEW_MS, dropForming, msUntilNextClose, endsBeforeJustClosed, LATE_REPEAT_MS } from './candles.ts';
import { findStrategy, type StrategyResult } from './strategies/index.ts';
import { EMPTY_OVERLAY, candlesWanted, historyEnds, strategyModeKey } from './strategies/types.ts';
import { detectEMASignals, DEFAULT_FILTER_PARAMS, STRICT_FILTER_PARAMS, type OHLCV } from './strategyCore.ts';
import { coinKind } from './coins.ts';
import { usCashOpen } from './marketHours.ts';
import { btcUpTo } from './strategies/supplyDemand.ts';
import { strategyUnavailable, type Unavailable } from './strategies/availability.ts';
import { fetchFundingHistory, fetchOiRelative, fetchTakerMap, fundingClassRelative, type ReadNote } from './strategies/liveInputs.ts';

/** Row 375: how many quick re-reads in a row after a refused input read, before the normal wait again. */
export const INPUT_RETRIES_MAX = 3;
import { pastSignals, withWatchedDrawing, PAST_MARKS_CANDLES, PAST_MARKS_CAP, type PastSignal, type PastSignalCache } from './strategies/chartDrawings.ts';
import { liveCandleFor, type LiveBar, type FormingSignal } from './formingMarker.ts';
import { wakeWhenOverdue, newerCandleClosed } from './candleWake.ts';
import { ALTERNATE_LOOKBACK, alternateMarks, isShown, lastShown, repeatedAsWait, type WalkOptions } from './strategyAlternate.ts';
/** The most candles one /api/market/klines read may ask for (the route answers 400 above it; fetchTakerMap below is capped the same). */
const KLINE_REQUEST_MAX = 1500;

export interface StrategySignalState {
  result: StrategyResult | null;
  loading: boolean;
  error: boolean;
  /** The picked strategy cannot run on this timeframe (it reads closed candles of 1m to 1d only). An honest end state, not a loading one. */
  unsupportedTf?: boolean;
  /** 1w and 1M: no call, only the strategy's moving-average lines (drawn by the chart from the bars it holds). `have` is the closed candles loaded; `missing` the periods that need more. */
  linesOnly?: { tf: string; have: number; missing: number[]; need: number; missingNames?: string[] };
  /** Row 368: on 1w / 1M with a call, the strategy's lines that lack the history to be drawn there, named under the call. */
  linesMissing?: { tf: string; have: number; need: number; missingNames: string[] };
  /** A tokenized stock read while the US cash session is closed (lib/marketHours.ts): the call box adds one line with the last close. Absent for every other coin and while the market is open. */
  marketClosed?: { lastClose: number };
  /** The picked strategy cannot run on this coin or timeframe BY DESIGN (lib/strategies/availability.ts): the call box says why in one line; nothing is fetched. Not an error and not a quiet WAIT. */
  unavailable?: Unavailable;
  /** Set when the LAST refresh failed and the call above is the previous one: the ms epoch it was last confirmed. The call box keeps showing it with its age (audit A10) and the hook retries within a minute. */
  staleSince?: number;
  /** Runs the read again now (the Retry button of the unavailable state). */
  retry?: () => void;
  /** Internal (row 216): the call belongs to a candle that is no longer the newest closed one and its new read is running; the hook answers loading
   *  until it lands. A failed new read clears it and keeps the call with its age (staleSince). */
  outdated?: boolean;
  /** Rule 8 (owner's order 2026-12-28): the signal that still stands while the call is a wait: its direction and when that direction was first shown,
   *  null when that was more than the walk's look-back ago (lib/strategyAlternate.ts lastShown). Absent until worked out, or when none is found. */
  lastSignal?: { dir: 'long' | 'short'; ts: number | null; /** ROW 388 (e): the signal is over (DetectedSignals.turned), for a strategy that reads the ribbon's rule */ turned?: { ts: number; dir: 'long' | 'short' } | null };
  /** Row 370: set by gateStrategyState (lib/signalCoinGate.ts) when the coin rule locks this coin's signals for the viewer's plan. */
  coinLock?: 'signed_out' | 'free' | 'trial';
}

/* Runs the selected Arena strategy (lib/strategies) over the CLOSED candles of the displayed coin and timeframe, and again at each candle close. No strategy selected
 * means no fetch at all. A failed read is `error`, never a quiet "wait": unknown is not neutral. `liqLevels` only adds a note to the reason, it never changes the verdict. */
const PENDING: StrategySignalState = { result: null, loading: true, error: false };

/* ONE WALK PER COIN, TIMEFRAME, STRATEGY AND CLOSED CANDLE (PM, 2026-12-28): the alternation's answers (lib/strategyAlternate.ts) cannot change until a new
   candle closes, so they are kept for the tab, in memory and in sessionStorage, and a refresh or a re-read on the same candle does not walk again.
   ROW 376: only answers worked out on the coin's first venue are kept or read: a read on stand-in candles (lib/useEMAStrategy.ts isStandInSet, the
   coin's set or BTC's beside it) works them out again and stores nothing. */
type AltAnswer = { shown?: boolean; last?: { dir: 'long' | 'short'; ts: number | null } | null };
const ALT_ANSWERS = new Map<string, AltAnswer>();
/* v2 (row 376): answers kept by tabs open before this build may come from a stand-in read, so they are left behind. */
const ALT_MAX = 300, ALT_PREFIX = 'lhq_alt_v2:';
function altRead(key: string): AltAnswer {
  const hit = ALT_ANSWERS.get(key);
  if (hit) return hit;
  try { const raw = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem(ALT_PREFIX + key) : null; if (raw) { const v = JSON.parse(raw) as AltAnswer; ALT_ANSWERS.set(key, v); return v; } } catch { /* storage may be off */ }
  return {};
}
function altWrite(key: string, patch: AltAnswer): void {
  const v = { ...altRead(key), ...patch };
  ALT_ANSWERS.set(key, v);
  if (ALT_ANSWERS.size > ALT_MAX) { const oldest = ALT_ANSWERS.keys().next().value; if (oldest !== undefined) ALT_ANSWERS.delete(oldest); }
  try { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(ALT_PREFIX + key, JSON.stringify(v)); } catch { /* storage may be full or off */ }
}
const IDLE: StrategySignalState = { result: null, loading: false, error: false };

export function useStrategySignal(coin: CoinId, tf: string, strategyId: string | null, liqLevels?: readonly number[], fundingRate?: number | null, strict = false): StrategySignalState {
  /* S3 (owner finding, 25 Dec 2026, #1413): the state is tagged with the coin, timeframe and strategy it was read for. Until the effect for a NEW
     key has run (one render later), and for any late answer of an old key, the hook answers "loading" with no result, so the old strategy's marks
     and box never stay on screen after a switch. */
  /* ROW 388: a strategy that follows the stricter-signals switch is read again, with its own remembered answers, when the switch is pressed (no reload) */
  const strictOn = !!findStrategy(strategyId)?.followsStrictSwitch && strict;
  const key = `${coin}|${tf}|${strategyId ?? ''}${strictOn ? '|strict' : ''}`;
  const [tagged, setTagged] = useState<{ k: string; s: StrategySignalState }>({ k: key, s: { result: null, loading: false, error: false } });
  const [nonce, setNonce] = useState(0);
  const retry = useCallback(() => setNonce(n => n + 1), []);
  const liqRef = useRef(liqLevels);
  liqRef.current = liqLevels;
  const fundingRef = useRef(fundingRate);
  fundingRef.current = fundingRate;

  useEffect(() => {
    if (!tf) return;   // no timeframe yet (the Arena has not decided it, item U): nothing is read, the state stays loading
    const k = key;
    const setState = (v: StrategySignalState | ((prev: StrategySignalState) => StrategySignalState)) =>
      setTagged(prev => {
        const base = prev.k === k ? prev.s : { result: null, loading: true, error: false };
        return { k, s: typeof v === 'function' ? v(base) : v };
      });
    const def = findStrategy(strategyId);
    /* 1w AND 1M: NO CALL, THE LINES ONLY (PM, 2026-12-10, from QA's Arena matrix: the EMA stack and the cross drew nothing there). Analysis stays on 1d and below, so there is no verdict; but the
       strategy's averages are drawn for as much history as the chart holds (the chart recomputes them from its own bars), and the panel says which ones need more. Counted from one read of the
       closed candles; a failed read leaves the lines drawn and the count out. */
    if (def?.lineOnlyPeriods && !def.callOnLongTf && (tf === '1w' || tf === '1M')) {
      const periods = def.lineOnlyPeriods;
      const stubs = periods.map(n => ({ points: [], role: 'ref' as const, labelKey: def.lineOnlyMa?.includes(n) ? 'STRAT_OV_MA' as const : 'STRAT_OV_EMA' as const, labelParams: { n: String(n) } }));
      const result: StrategyResult = { verdict: 'wait', signalTimestamp: null, signalDir: null, params: {}, overlay: { levels: [], zones: [], lines: stubs, marker: null } };
      setState({ result, loading: false, error: false, linesOnly: { tf, have: 0, missing: [], need: 0 } });
      let gone = false;
      void fetchOHLCV(coin, tf === '1w' ? '1w' : '1M', tf === '1w' ? 'W' : 'M', 1000).then(raw => {
        if (gone || raw.length < 2) return;
        const have = raw.length - 1;   // the newest candle is still forming
        /* a line needs one candle more than its length to be drawn at all (its first value is at the n-th close, and one point is no line): with 100 monthly
           candles the EMA 100 is not drawn either, so it is named with the 200 (PM, 31 Dec) */
        const missing = periods.filter(n => n >= have);
        const missingNames = missing.map(n => `${def.lineOnlyMa?.includes(n) ? 'MA' : 'EMA'} ${n}`);
        setState(prev => (prev.result === result ? { ...prev, linesOnly: { tf, have, missing, missingNames, need: missing.length ? Math.max(...missing) + 1 : 0 } } : prev));
      }).catch(() => { /* the lines stay drawn; the count is simply not shown */ });
      return () => { gone = true; };
    }
    /* ROW 368: 1w AND 1M (a strategy with callOnLongTf): weeks open on Monday and months are 28 to 31 days, so the fixed-step timing is not used; a
       weekly candle is closed 7 days after it opened, a monthly one when the next UTC month has begun (closedLong), and the read repeats hourly. */
    const longTf = LONG_TFS.has(tf);
    const tfMs = longTf ? (tf === '1w' ? 7 : 30) * 86_400_000 : TF_MS[tf];
    /* ON 1w AND 1M ONLY A STRATEGY MADE FOR THEM GIVES A CALL (callOnLongTf; the lines-only strategies are handled above). TF_BN holds 1w and 1M since
       row 368 for the ribbon, and without this every other strategy gave Buy and Sell calls and past marks there; they say they are not available there. */
    if (!def || !tfMs || !TF_BN[tf] || (longTf && !def.callOnLongTf)) { setState({ result: null, loading: false, error: false, unsupportedTf: !!def }); return; }
    const na = strategyUnavailable(def.id, coin, tfMs);
    if (na) { setState({ result: null, loading: false, error: false, unavailable: na }); return; }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /* ROW 216: when the timer below was due, whether a read is running, and the newest closed candle of the last good read (lib/candleWake.ts). */
    let dueAt: number | null = null;
    let running = false;
    /* The past marks' answers per cut-off for THIS coin, timeframe and strategy while the hook lives (chartDrawings.ts pastSignals): a new candle works out only the new cut-offs. */
    let pastCache: PastSignalCache = new Map();
    /* The past marks drawn last, for this coin, timeframe and strategy: carried into the next read until it has worked them out again. */
    let drawnHistory: PastSignal[] = [];
    let lastClosedOpen: number | null = null;
    let lastOkAt = Date.now();
    /* THE UNAVAILABLE STATE ONLY AFTER THE SECOND FAILED READ IN A ROW (failing-text sweep 2, owner's rule via PM 2026-11-20): the first failure with no earlier call keeps the loading skeleton and the 45 s retry runs; a second one shows it. A failure after a good call keeps that call (below). */
    let fails = 0;
    /* whether a call has been shown for this coin, timeframe and strategy (lib/firstFailRetry.ts: only a first failure before that is read again sooner) */
    let called = false;
    const firstFail = { used: false };   // the short wait, once for this coin, timeframe and strategy
    /* ROW 375: A REFUSED INPUT IS READ AGAIN WITHIN A MINUTE. A taker, open interest or funding read the venue refused leaves the call as it is (its
       honest "needs" line) and the next read comes after 45 s instead of at the next candle close; at most INPUT_RETRIES_MAX times in a row, then the
       normal wait, so a long outage does not make every open tab read every 45 s. */
    let inputRetries = 0;
    /* ROW 376: CANDLES FROM A STAND-IN VENUE ARE READ AGAIN SOON. When the candles came from another venue than the coin's first (lib/useEMAStrategy.ts
       isStandInSet), the call is shown as usual and the next read comes after 45 s, at most INPUT_RETRIES_MAX times per candle, so the strategy and the
       chart read one venue again within about a minute of the first venue answering. */
    let standInCandle: number | null = null, standInRetries = 0;
    /* ROW 397: reads whose BTC set ended before the coin's newest closed candle, for this candle (read again soon, like the stand-in reads above) */
    let btcBehindRetries = 0;
    /* ROW 376: the venue of the last read (stand-in or first). When it changes, the past marks' answers (pastCache) are worked out again: answers from the
       other venue's candles are never reused. The marks already drawn stay until the new walk replaces them. */
    let lastReadStandIn: boolean | null = null;
    /* ROW 376: EACH READ HAS ITS NUMBER. The walks of a read (the past marks, the last signal) can still run when the next read starts; `stale` is true
       for them from then on, so they stop, and nothing they answer is stored or shown. */
    let readNo = 0;
    const run = async () => {
      /* ONE READ AT A TIME (row 216): a wake-up while a read is running starts no second one; the running read schedules the next. */
      if (running || cancelled) return;
      running = true;
      const myRead = ++readNo;
      const stale = () => cancelled || myRead !== readNo;
      if (timer) { clearTimeout(timer); timer = undefined; }
      dueAt = null;
      let failed = false;
      /* rows 375 and 376: the read itself answered, but the next one comes after 45 s (a refused input, or stand-in candles); only the wait reads it */
      let readSoon = false;
      let late = false;   // R2: the answer ended before the candle that just closed (lib/candles.ts endsBeforeJustClosed)
      try {
        const wantsBtc = !!def.needsBtc && coin !== 'btc';
        const wanted = candlesWanted(def, tfMs, Date.now());
        /* THE PAST MARKS COVER WHAT THE CHART LOADS (owner via PM, 2026-12-26): most strategies read 300 candles, the chart about 1000. The read asks for the
           larger of the two; the CALL is still worked out on the strategy's own `wanted` newest candles, exactly as before and as the fire log reads it, and
           each past mark on the `wanted` candles that ended at its own candle (pastSignals `window`). */
        /* BUY AND SELL ALTERNATE (lib/strategyAlternate.ts): the walk back needs ALTERNATE_LOOKBACK candles before the call's own window. */
        /* AT MOST WHAT ONE CANDLE READ MAY ASK (code review, PM 2 Jan 2027): /api/market/klines refuses more than KLINE_REQUEST_MAX, so VWAP reclaim on 1m
           (the day so far plus the walk back) asked more from 16:40 UTC, was refused, ran on the stand-in market and was read again every 45 s until midnight.
           The call's own window is at most a day of 1m candles, within the cap; only the walk back gets shorter late in the day. */
        const fetchN = Math.min(KLINE_REQUEST_MAX, Math.max(wanted + ALTERNATE_LOOKBACK, PAST_MARKS_CANDLES));
        /* ROW 216: the moment the request STARTED. A read that was running when the device fell asleep answers with candles from before the sleep; a
           cutoff taken after the answer would count the candle that was still forming at the request as closed, with unfinished numbers. */
        const requestedAt = Date.now();
        const [raw, btcRaw] = await Promise.all([
          fetchOHLCV(coin, TF_BN[tf], TF_BY[tf], fetchN),
          wantsBtc ? fetchOHLCV('btc', TF_BN[tf], TF_BY[tf], Math.max(300, fetchN)) : Promise.resolve(undefined),
        ]);
        if (cancelled) return;
        /* CLOSED MEANS CLOSED IN THE CACHE TOO (PM's review, 2026-12-25): the closed-candle cache turns over CLOSE_SKEW_MS after a boundary, so a candle that ended less than that ago may still be
           an unfinished copy. It counts as forming until then, and the reload below waits past the turnover. */
        const cutoff = requestedAt - CLOSE_SKEW_MS;   // row 216: the request's own moment; `late` below still compares with now, so a stale answer is read again soon
        const closedOf = <T extends { time: number }>(c: readonly T[]) => (longTf ? closedLong(c, tf, cutoff) : dropForming(c, tfMs, cutoff));
        const btcCandles = btcRaw ? closedOf(btcRaw) : undefined;
        const loaded = closedOf(raw);
        const closed = loaded.length > wanted ? loaded.slice(-wanted) : loaded;   // the call's own window, as before
        const newestClosed = closed.length ? closed[closed.length - 1].time : null;
        if (newestClosed !== standInCandle) { standInCandle = newestClosed; standInRetries = 0; btcBehindRetries = 0; }
        const standIn = isStandInSet(raw) || isStandInSet(btcRaw);
        /* a NEW map, never a cleared one: the walk of the read before keeps its own map and cannot write into this one. Every stand-in read gets its own
           (two stand-in venues are possible, and isStandInSet does not tell them apart). */
        if (standIn || (lastReadStandIn !== null && lastReadStandIn !== standIn)) pastCache = new Map();
        lastReadStandIn = standIn;
        const cacheForRead = pastCache;
        if (standIn && standInRetries < INPUT_RETRIES_MAX) { readSoon = true; standInRetries += 1; }   // row 376: the coin's set or BTC's beside it
        /* ROW 397: the call reads BTC on the coin's own newest closed candle; a BTC set that ends earlier is not read on an older one (the strategy says it cannot check BTC) and is read again soon */
        const btcBehind = !!def.needsBtc && coin !== 'btc' && newestClosed != null && !!btcCandles?.length && !btcUpTo(btcCandles, newestClosed);
        if (btcBehind && btcBehindRetries < INPUT_RETRIES_MAX) { readSoon = true; btcBehindRetries += 1; }
        late = !longTf && endsBeforeJustClosed(closed.length ? closed[closed.length - 1].time : null, tfMs, Date.now() - CLOSE_SKEW_MS);
        /* TOO LITTLE HISTORY SAYS SO (PM, 2026-11-19): a coin with fewer closed candles than the strategy needs (the EMA cross wants 601, so a recent listing or a coarse timeframe has too few) used to land in the generic error with a Retry
           button that could never help. It is an honest end state: the call box says how many the strategy needs and how many this coin has. */
        /* NO CANDLES AT ALL IS A FAILED READ, NOT "THE COIN HAS 0" (QA drawings audit #1263: BTC 1d said "BTC has 0"): the catch below keeps the last good call or shows the retry state. */
        if (!closed.length) throw new Error('no candles');
        fails = 0;   /* a read that yields candles resets the count; an empty one is a failed read and must not (QA review of #2732) */
        if (closed.length < def.minCandles) { setState({ result: null, loading: false, error: false, unavailable: { reasonKey: 'STRAT_NA_TOO_FEW', vars: { need: String(def.minCandles), tf, coin: coin.toUpperCase(), have: String(closed.length) } } }); }
        else {
          /* THE LIVE INPUTS OF THE DERIVATIVES STRATEGIES (phase 2): funding from the page's own feed, open interest history and taker volume read now. A failed read is simply absent, which the strategy answers as "needs live data" / "needs taker data", never as no signal. */
          const note: ReadNote = {};
          const [history, oi] = def.needsLive ? await Promise.all([fetchFundingHistory(coin, undefined, Date.now(), note).catch(() => { note.refused = true; return null; }), fetchOiRelative(coin, tf, tfMs, undefined, note).catch(() => { note.refused = true; return null; })]) : [null, null];
          /* "Paying heavily" is judged against the coin's own last 90 days (lib/strategies/liveInputs.ts fundingClassRelative); no history is no reading (absent), never a guess. */
          const fc = def.needsLive ? fundingClassRelative(fundingRef.current, history, Date.now()) : null;
          const taker = def.needsTaker ? await fetchTakerMap(coin, TF_BN[tf], Math.min(1500, fetchN), undefined, note).catch(() => { note.refused = true; return undefined; }) : undefined;
          if (note.refused && inputRetries < INPUT_RETRIES_MAX) { readSoon = true; inputRetries += 1; } else if (!note.refused) inputRetries = 0;   // row 375: the call itself is set as usual
          if (cancelled) return;
          const shut = coinKind(coin) === 'stock' && !usCashOpen(Date.now());
          const ctx = { coin, tf, tfMs, ...(strictOn ? { strict: true } : {}), historyComplete: loaded.length <= wanted && historyEnds(loaded.length, fetchN)   /* only when the call's window really begins at the first loaded candle */, liqLevels: liqRef.current, btcCandles, ...(fc ?? {}), oiChange6Pct: oi?.oiChange6Pct ?? null, oiExtreme: oi?.oiExtreme ?? null, taker };
          /* THE CALL FIRST, THE PICTURE AFTER (owner, 2026-11-19: show it on the chart): the verdict and what a WAIT is watching are drawn at once; the arrows of the strategy's past signals come from replaying the
             same detector over the earlier candles, which can take a moment, so they are added in a second step and never delay the call. */
          /* ALTERNATE (owner's order 2026-12-28): a signal in the same direction as the last shown one is a wait that says so. Every earlier cut-off is read on
             its own window, so the answer does not depend on how many candles were loaded; the answers are shared with the past marks (pastCache). */
          const loadedComplete = historyEnds(loaded.length, fetchN);
          /* ROW 386: AN EARLIER CANDLE IS NOT JUDGED WITH TODAY'S FUNDING. The live inputs (funding, open interest) are readings of now and exist for the
             newest closed candle only; an earlier cut-off gets none, so the strategy answers "needs live data", rawRead makes that UNKNOWN and the walk ends
             there like the end of the data: each signal counts as shown, as the signal log counts it (app/api/strategies/track/route.ts). No answer of such
             a strategy is kept either (the walk's cache, the tab's kept answers): one read on the newest candle is kept under that candle's time and would
             be read again as an earlier candle's answer one candle later. */
          const newestLoaded = loaded.length - 1;
          const noLiveBefore = def.needsLive ? { fundingClass: undefined, fundingPct: undefined, fundingPinned: undefined, oiChange6Pct: null, oiExtreme: null } : null;
          const ctxAt = (k: number) => ({ ...ctx, ...(noLiveBefore && k < newestLoaded ? noLiveBefore : {}), historyComplete: k + 1 - wanted <= 0 ? loadedComplete : false, btcCandles: btcUpTo(btcCandles, loaded[k].time) });
          const walk: WalkOptions = { window: wanted, ctxAt, cache: def.needsLive ? undefined : cacheForRead, isCancelled: stale };
          const keepAnswers = !standIn && !def.needsLive;
          const loadedIndex = new Map(loaded.map((c, i) => [c.time, i]));
          const raw = def.detect(closed, def.needsBtc && coin !== 'btc' ? { ...ctx, btcCandles: btcUpTo(btcCandles, closed[closed.length - 1].time) } : ctx);
          let standingDir: 'long' | 'short' | null = raw.verdict !== 'wait' && raw.signalDir ? raw.signalDir : null;
          const altKey = `${coin}|${tf}|${strategyModeKey(def, strictOn)}|${closed[closed.length - 1].time}`;
          let shown = true;
          if (raw.verdict !== 'wait' && raw.signalTimestamp != null && raw.signalDir) {
            const known = keepAnswers ? altRead(altKey).shown : undefined;
            if (known !== undefined) shown = known;
            else {
              shown = await isShown(def, loaded, { ts: raw.signalTimestamp, dir: raw.signalDir }, walk);
              if (stale()) return;   // a walk stopped by a newer read may answer "shown": never stored or shown
              if (keepAnswers) altWrite(altKey, { shown });
            }
          }
          if (cancelled) return;
          const read = withWatchedDrawing(def, shown ? raw : repeatedAsWait(raw), closed, ctx);
          /* The same detector with the live candle added: a signal it fires on that candle is drawn hollow. It never changes the call above. */
          const formingFrom = (bars: readonly LiveBar[]): FormingSignal[] => {
            const live = liveCandleFor(closed, bars);
            if (!live) return [];
            const r = def.detect([...closed, live], ctx);
            const m = r.overlay?.marker;
            /* a forming signal in the direction that already stands would not be shown either */
            return m && m.ts === live.time && r.verdict !== 'wait' && m.dir !== standingDir ? [{ timestamp: live.time, dir: m.dir }] : [];
          };
          const first = { ...read, overlay: { ...(read.overlay ?? EMPTY_OVERLAY), formingFrom } };
          lastOkAt = Date.now();
          lastClosedOpen = closed[closed.length - 1].time;
          /* THE PAST MARKS STAY THROUGH A RE-READ (a new candle, a wake-up, a retry): the ones already drawn are carried into the new call until its own are
             worked out, so the arrows do not vanish for the time the slices take. Only on the same coin, timeframe and strategy: a switch starts from none
             (this effect's first setState), and only marks on candles the new read still holds, before its newest one. */
          const newest = closed[closed.length - 1].time, oldest = loaded[0].time;
          const carried = drawnHistory.filter(h => h.ts >= oldest && h.ts < newest);
          /* ROW 368: on 1w / 1M, the strategy's lines without the history to be drawn there are named under the call (a line needs one candle more than its
             length), as the lines-only note names them. */
          const periods = longTf ? def.lineOnlyPeriods ?? [] : [];
          const short = periods.filter(n => n >= loaded.length);
          const linesMissing = short.length ? { tf, have: loaded.length, need: Math.max(...short) + 1, missingNames: short.map(n => `${def.lineOnlyMa?.includes(n) ? 'MA' : 'EMA'} ${n}`) } : undefined;
          setState({ result: carried.length ? { ...first, overlay: { ...first.overlay, history: carried } } : first, loading: false, error: false, ...(linesMissing ? { linesMissing } : {}), ...(shut ? { marketClosed: { lastClose: closed[closed.length - 1].close } } : {}) });
          called = true;
          /* The past marks over every loaded candle (chartDrawings.ts pastSignals), in slices: each slice that found more is drawn at once, so the
             newest arrows come first and the page never waits for the oldest. */
          /* MERGED, NOT REPLACED (PM): the carried marks stand for the part of the chart not yet worked out again (older than `workedFrom`), so a candle close
             never shrinks 40 arrows to the first slice's one or two. */
          let shownKey = '';
          /* "LAST SIGNAL" CARRIES THE TIME OF ITS MARK (PM 2026-12-28): the direction is the last-signal walk's answer, the time is that of the newest mark
             the chart draws in that direction, so the box, the top row and the chart always name the same candle. The walk itself could not time a run
             that began further back than the strategy's own window reaches in the loaded candles, while the chart reads those early candles on the
             shorter window there is and draws the mark. Set once both are known: the walk has answered, and that mark is drawn or the marks are done
             (then no mark stands, and it says so without a time). */
          let standing: { dir: 'long' | 'short'; ts: number | null } | null | undefined;
          let marksDone = false, lastKey = '';
          const showLast = () => {
            if (stale() || !standing) return;
            const mark = drawnHistory[0];
            const ts = mark && mark.dir === standing.dir ? mark.ts : null;
            if (ts == null && !marksDone) return;
            const key = `${standing.dir}:${ts}`;
            if (key === lastKey) return;
            lastKey = key;
            /* ROW 388 (e): the EMA strategy reads the ribbon's rule, so the ribbon's detection on the same closed candles says whether its last signal is over; only
               when that detection's own last mark is the one named here */
            const det = def.followsStrictSwitch ? detectEMASignals(loaded as OHLCV[], tf, strictOn ? STRICT_FILTER_PARAMS : DEFAULT_FILTER_PARAMS) : null;
            const detLast = det ? [...det.signalLongs, ...det.signalShorts].sort((x, y) => y.timestamp - x.timestamp)[0] : undefined;
            const turned = det?.turned && detLast && detLast.dir === standing.dir && (ts == null || detLast.timestamp === ts) ? det.turned : null;
            /* an over signal whose own candle the walk did not reach is named by the detection's candle (the same rule, so the same mark) */
            const lastSignal = { dir: standing.dir, ts: ts ?? (turned && detLast ? detLast.timestamp : null), ...(turned ? { turned } : {}) };
            setState(prev => (prev.result?.overlay && (prev.result === first || prev.result.overlay.formingFrom === formingFrom) ? { ...prev, lastSignal } : prev));
          };
          const showPast = (past: PastSignal[], workedFrom: number) => {
            if (stale()) return;
            const older = carried.filter(h => h.ts < workedFrom && !past.some(p => p.ts === h.ts && p.dir === h.dir));
            /* alternated (lib/strategyAlternate.ts alternateMarks): on screen Buy and Sell always alternate; the oldest loaded raw signal is drawn (PM). */
            const idxOf = (ts: number) => loadedIndex.get(ts) ?? -1;
            const all = [...past, ...older];
            let history = alternateMarks(all, idxOf);
            /* A MARK IS SHOWN ONLY ONCE IT IS DECIDED (PM 2026-12-28: a mark shown early must be the one that stands when the walk is done). Whether a raw
               signal is drawn depends on the raw signal just before it (alternateMarks): it is decided once the walk has found that one, or has worked
               ALTERNATE_LOOKBACK candles back from it without one. Until the walk is done, an undecided mark waits; one already drawn by the previous read
               (carried) stays, since each cut-off is read on its own window and an older mark's answer does not change. */
            if (workedFrom !== -Infinity) {
              const worked = idxOf(workedFrom);
              const asc = [...all].sort((a, b) => a.ts - b.ts);
              const decided = new Set(asc.filter((m, i) => i > 0 || idxOf(m.ts) - worked >= ALTERNATE_LOOKBACK).map(m => `${m.dir}:${m.ts}`));
              const before = new Set(carried.map(h => `${h.dir}:${h.ts}`));
              history = history.filter(m => decided.has(`${m.dir}:${m.ts}`) || before.has(`${m.dir}:${m.ts}`));
            }
            history = history.slice(0, PAST_MARKS_CAP);
            const key = history.map(h => h.dir + h.ts).join(',');
            if (workedFrom === -Infinity) marksDone = true;
            if (key !== shownKey) {
              shownKey = key;
              drawnHistory = history;
              setState(prev => (prev.result?.overlay && (prev.result === first || prev.result.overlay.formingFrom === formingFrom)
                ? { ...prev, result: { ...prev.result, overlay: { ...prev.result.overlay, history } } }
                : prev));
            }
            showLast();
          };
          /* RULE 8: while the call is a wait, the signal that still stands (its direction and since when). The past marks start AT ONCE beside it
             (PM 2026-12-28, visible first: they walk from the newest candle back, so the visible ones come in the first slices); both reuse the same
             answers. "Last signal" shows only when its own walk has answered; until then the box and the header say a plain Wait, never a guess. */
          const marks = () => pastSignals(def, loaded, ctx, { window: wanted, historyComplete: loadedComplete, cache: cacheForRead, isCancelled: stale, onSlice: showPast })
            .then(past => showPast(past, -Infinity));
          void marks();
          if (read.verdict === 'wait') {
            const known = keepAnswers ? altRead(altKey).last : undefined;
            void (known !== undefined ? Promise.resolve(known) : lastShown(def, loaded, walk).then(l => { if (!stale() && keepAnswers) altWrite(altKey, { last: l }); return l; })).then(last => {
              if (stale()) return;
              standing = last;
              if (last) {
                standingDir = last.dir;
                showLast();
              }
            });
          }
        }
      /* A FAILED REFRESH KEEPS THE PREVIOUS CALL (audit A10, owner's feature-freeze order: last good value with its age, not a failure line). Only when there never was a call does the unavailable state show. */
      } catch {
        fails += 1;
        if (!cancelled) setState(prev => (!prev.result ? (fails >= 2 ? { result: null, loading: false, error: true } : { result: null, loading: true, error: false }) : { ...prev, loading: false, error: false, staleSince: prev.staleSince ?? lastOkAt }));
        failed = true;
        if (!cancelled) setState(prev => (prev.outdated ? { ...prev, outdated: false } : prev));   // row 216: a failed new read gives the call back, with its age
      } finally {
        /* Row 216: whatever happens in the read (an early return, a throw anywhere), `running` never stays true, so a later wake-up can always read again.
           The read itself always ends: fetchOHLCV gives each venue 12 s (lib/useEMAStrategy.ts deadlineSignal). */
        running = false;
      }
      /* a failed read tries again within a minute; waiting for the next candle close meant 15 min to 24 h of nothing */
      /* rows 375 and 376: a read that answered but should come again soon (a refused input, stand-in candles) takes the same 45 s wait. It is not a failed read:
         its call was set as usual above, and nothing else reads this flag. */
      /* The same 45 s, or the next candle close if that comes sooner (as useEMAStrategy does): on 1m a flat 45 s could pass the next close. A read that really
         failed keeps its 45 s. */
      if (!cancelled) {
        const untilClose = Math.max(5_000, msUntilNextClose(tfMs, Date.now()) + CLOSE_SKEW_MS + 1_000);
        const wait = failed ? waitAfterFailedRead(firstFail, fails, called, 45_000) : readSoon ? (longTf ? 45_000 : Math.min(45_000, untilClose)) : late ? LATE_REPEAT_MS : longTf ? 3_600_000 : untilClose;
        dueAt = Date.now() + wait;
        timer = setTimeout(run, wait);
      }
    };
    setState({ result: null, loading: true, error: false });
    run();
    /* ROW 216: THE TIMER ABOVE IS WOKEN WHEN A SLEEP FROZE IT. Past its due time (a candle has closed, or the 45 s retry is due), the read runs at once;
       until it lands, a call whose candle is no longer the newest closed one answers loading (no box, no marks), like a switch (S3). */
    const offWake = wakeWhenOverdue(() => dueAt, () => {
      if (running || cancelled) return;
      if (!longTf && newerCandleClosed(lastClosedOpen, tfMs, Date.now())) setState(prev => (prev.result ? { ...prev, outdated: true } : prev));
      void run();
    });
    return () => { cancelled = true; offWake(); if (timer) clearTimeout(timer); };
  }, [coin, tf, strategyId, strictOn, nonce]);

  /* An outdated call (row 216) answers like a switch: loading, no result, so no old box or marks look current while the new read runs. */
  const state = tagged.k === key ? (tagged.s.outdated ? PENDING : tagged.s) : strategyId ? PENDING : IDLE;
  return useMemo(() => ({ ...state, retry }), [state, retry]);
}
