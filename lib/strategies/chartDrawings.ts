import { lastSwing } from './liquiditySweepMss.ts';
import { RANGE_MIN, nyOpenUtc } from './nyOpenBreakout.ts';
import { RANGE_BARS, currentRange } from './rangeBounce.ts';
import { srPrices, swingPivots3 } from './shared.ts';
import { btcUpTo } from './supplyDemand.ts';
import { gapBigEnough } from './fairValueGap.ts';
import { lineValueAt } from '../chartStructures.ts';
import { bollingerBandsArr, emaArr, type OHLCV } from '../strategyCore.ts';
import { priceText } from '../numberFormat.ts';
import type { LabelKey } from '../labelKeys.ts';
import type { OverlayLevel, OverlayLine, OverlayZone, StrategyContext, StrategyDef, StrategyOverlay, StrategyResult } from './types.ts';
import { ALTERNATE_LOOKBACK, missingData } from '../strategyAlternate.ts';

/* WHAT A STRATEGY DRAWS WHEN IT HAS NO CALL (owner, 2026-11-19: "we must show something ON THE CHART, not text alone"). Pure, from the SAME closed candles as the verdict. A strategy that says WAIT still has
 * something it is WATCHING, and the trader sees it on the chart: the channel's rails, the support / resistance levels a flip is waiting on, the open gap boxes, the session's high and low, the Bollinger
 * bands, the two EMAs. This module only ADDS drawings: it never changes a verdict, a level of a call, or what a detector already draws (a strategy that returns its own overlay keeps it), so the rules
 * QA pins stay exactly as they were. Two things live here:
 *   1. watchedDrawing(): the "watching" drawing of a WAIT that has none of its own (role 'watch', drawn dashed in the accent colour).
 *   2. recentSignals(): the arrows of the strategy's last few PAST signals on the visible candles, found by running the same detector over the earlier candles (never a different rule).
 * Strategies that read live-only inputs (funding, open interest) have no past to replay, so they get no arrows and no invented ones. */

const WATCH_BARS = 60;
const FVG_LOOKBACK = 100;
const MAX_FVG_BOXES = 3;
const MAX_SR = 6;
const BB_BARS = 80;
const EMA_BARS = 160;
const H = 3_600_000;

const SESSIONS = [{ startH: 0, endH: 8 }, { startH: 7, endH: 12 }] as const;

const level = (price: number, fromTs: number, labelKey: LabelKey, labelParams?: Record<string, string>): OverlayLevel => ({ price, role: 'watch', fromTs, labelKey, ...(labelParams ? { labelParams } : {}) });

function emaLines(candles: readonly OHLCV[]): OverlayLine[] {
  const cl = candles.map(c => c.close);
  const from = Math.max(0, candles.length - EMA_BARS);
  return [50, 200].flatMap((n): OverlayLine[] => {
    if (candles.length <= n) return [];
    /* The same SMA-seeded EMA (lib/strategyCore.ts emaArr) the cross's rule reads (new rule, 2026-12-28), so the drawn lines are the ones it judged. */
    const e = emaArr(cl, n);
    const points = [];
    for (let i = Math.max(from, n); i < candles.length; i++) if (Number.isFinite(e[i])) points.push({ ts: candles[i].time, price: e[i] });
    return points.length >= 2 ? [{ points, role: 'watch', labelKey: 'STRAT_OV_EMA', labelParams: { n: String(n) } }] : [];
  });
}

function bandLines(candles: readonly OHLCV[]): OverlayLine[] {
  const bb = bollingerBandsArr(candles.map(c => c.close), 20, 2);
  const up = [], dn = [];
  for (let i = Math.max(0, candles.length - BB_BARS); i < candles.length; i++) {
    const b = bb[i];
    if (!b) continue;
    up.push({ ts: candles[i].time, price: b.up });
    dn.push({ ts: candles[i].time, price: b.dn });
  }
  return up.length >= 2 ? [
    { points: up, role: 'watch', labelKey: 'STRAT_OV_BAND_TOP' },
    { points: dn, role: 'watch', labelKey: 'STRAT_OV_BAND_BOTTOM' },
  ] : [];
}

/** The newest gap box whatever its state (open, returned to or filled), or null when there is none in the lookback. */
function latestGapBox(candles: readonly OHLCV[], sized = false): OverlayZone | null {
  const k = candles.length - 1;
  for (let i = k - 1; i >= Math.max(2, k - FVG_LOOKBACK); i--) {
    const bull = candles[i - 2].high < candles[i].low;
    const bear = candles[i - 2].low > candles[i].high;
    if (!bull && !bear) continue;
    const top = bull ? candles[i].low : candles[i - 2].low;
    const bot = bull ? candles[i - 2].high : candles[i].high;
    if (sized && !gapBigEnough(candles, i, top, bot)) continue;   // row 397: the fair value gap strategy's own size rule
    return { top, bottom: bot, fromTs: candles[i].time, toTs: candles[k].time, kind: bull ? 'demand' : 'supply', labelKey: 'STRAT_OV_FVG' };
  }
  return null;
}

/** The gap boxes no candle has returned into yet and none has closed through: what a fair value gap strategy is waiting for price to come back to. The nearest few to the last close. */
/* `sized` (ROW 397): only the gaps the fair value gap strategy itself would trade (gapBigEnough, its MIN_GAP_ATR); the break-of-structure drawing keeps every gap. */
function openGapBoxes(candles: readonly OHLCV[], sized = false): OverlayZone[] {
  const k = candles.length - 1;
  const boxes: OverlayZone[] = [];
  for (let i = k - 1; i >= Math.max(2, k - FVG_LOOKBACK); i--) {
    const bull = candles[i - 2].high < candles[i].low;
    const bear = candles[i - 2].low > candles[i].high;
    if (!bull && !bear) continue;
    const top = bull ? candles[i].low : candles[i - 2].low;
    const bot = bull ? candles[i - 2].high : candles[i].high;
    if (sized && !gapBigEnough(candles, i, top, bot)) continue;
    let touched = false;
    for (let j = i + 1; j <= k; j++) {
      if (bull ? candles[j].close < bot : candles[j].close > top) { touched = true; break; }   // closed through it: filled
      if (bull ? candles[j].low <= top : candles[j].high >= bot) { touched = true; break; }    // already returned to
    }
    if (touched) continue;
    boxes.push({ top, bottom: bot, fromTs: candles[i].time, toTs: candles[k].time, kind: bull ? 'demand' : 'supply', labelKey: 'STRAT_OV_FVG' });
  }
  const px = candles[k].close;
  return boxes.sort((a, b) => Math.abs((a.top + a.bottom) / 2 - px) - Math.abs((b.top + b.bottom) / 2 - px)).slice(0, MAX_FVG_BOXES);
}

/** The most recent complete (or running) session's high and low, on the last candle's UTC day, else the day before. Needs candles of 1h or finer. */
function sessionRange(candles: readonly OHLCV[], ctx: StrategyContext): { hi: number; lo: number; fromTs: number } | null {
  if (!(ctx.tfMs > 0) || ctx.tfMs > H) return null;
  const last = candles[candles.length - 1];
  const d = new Date(last.time);
  const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  for (const day of [day0, day0 - 24 * H]) {
    for (const s of [...SESSIONS].reverse()) {
      const inS = candles.filter(c => c.time >= day + s.startH * H && c.time < day + s.endH * H);
      if (inS.length < 0.8 * (((s.endH - s.startH) * H) / ctx.tfMs)) continue;
      return { hi: Math.max(...inS.map(c => c.high)), lo: Math.min(...inS.map(c => c.low)), fromTs: inS[0].time };
    }
  }
  return null;
}

/** The "watching" drawing for strategy `id` on `candles` (closed, oldest first), or null when there is truly nothing to draw. */
export function watchedDrawing(id: string, candles: readonly OHLCV[], ctx: StrategyContext): StrategyOverlay | null {
  const n = candles.length;
  if (n < 5) return null;
  const px = candles[n - 1].close;
  const from = candles[Math.max(0, n - WATCH_BARS)].time;
  const out: StrategyOverlay = { levels: [], zones: [], lines: [], marker: null };
  switch (id) {
    case 'sr_flip': {
      // the support / resistance levels the chart draws (at most MAX_SR, the nearest to the price): what a flip is waiting for price to break and come back to
      const lv = srPrices(candles, px).sort((a, b) => Math.abs(a - px) - Math.abs(b - px)).slice(0, MAX_SR);
      out.levels = lv.map(p => level(p, from, 'STRAT_OV_SR_LEVEL'));
      break;
    }
    case 'fvg': {
      out.zones = openGapBoxes(candles, true);
      /* NO OPEN GAP: the most recent gap, already returned to or filled, is still drawn so the chart shows what the strategy is about (PM, 2026-11-20). */
      if (!out.zones.length) { const g = latestGapBox(candles, true); if (g) out.zones = [g]; }
      break;
    }
    case 'bos_fvg': {
      // the break-of-structure levels it waits on: the latest confirmed swing high and swing low
      const hi = lastSwing(candles, n - 1, 'high'), lo = lastSwing(candles, n - 1, 'low');
      if (hi >= 0) out.levels.push(level(candles[hi].high, candles[hi].time, 'STRAT_OV_BOS'));
      if (lo >= 0) out.levels.push(level(candles[lo].low, candles[lo].time, 'STRAT_OV_BOS'));
      out.zones = openGapBoxes(candles);
      break;
    }
    case 'liq_sweep_mss': {
      // the swing high and swing low it waits to see swept
      const hi = lastSwing(candles, n - 1, 'high'), lo = lastSwing(candles, n - 1, 'low');
      if (hi >= 0) out.levels.push(level(candles[hi].high, candles[hi].time, 'STRAT_OV_SWING_HIGH'));
      if (lo >= 0) out.levels.push(level(candles[lo].low, candles[lo].time, 'STRAT_OV_SWING_LOW'));
      break;
    }
    case 'ny_open_breakout': {
      // the most recent New York opening range that is complete (today's, else the day before's): its open, high and low, which is what the strategy waits for price to leave
      const rangeMs = RANGE_MIN * 60_000;
      if (!(ctx.tfMs > 0) || ctx.tfMs > rangeMs || rangeMs % ctx.tfMs !== 0) break;
      const last = candles[n - 1];
      for (const back of [0, 1, 2, 3]) {
        const open = nyOpenUtc(last.time - back * 86_400_000);
        if (open == null || open > last.time) continue;
        const inRange = candles.filter(c => c.time >= open && c.time < open + rangeMs);
        if (inRange.length !== rangeMs / ctx.tfMs) continue;
        out.levels = [
          { price: inRange[0].open, role: 'ref', fromTs: open, labelKey: 'STRAT_OV_NY_OPEN' },
          level(Math.max(...inRange.map(c => c.high)), open, 'STRAT_OV_RANGE_HIGH'),
          level(Math.min(...inRange.map(c => c.low)), open, 'STRAT_OV_RANGE_LOW'),
        ];
        break;
      }
      break;
    }
    case 'rsi_divergence': {
      // the swing points the divergence is read between: the last two swing highs joined, the last two swing lows joined
      const { highs, lows } = swingPivots3(candles, 80);
      const join = (pts: Array<{ i: number; p: number }>): OverlayLine[] => pts.length >= 2
        ? [{ points: pts.slice(-2).map(x => ({ ts: candles[x.i].time, price: x.p })), role: 'watch', labelKey: 'STRAT_OV_DIVERGENCE' }]
        : [];
      out.lines = [...join(highs), ...join(lows)];
      break;
    }
    case 'session_sweep': {
      const s = sessionRange(candles, ctx);
      if (s) out.levels = [level(s.hi, s.fromTs, 'STRAT_OV_SESSION_HIGH'), level(s.lo, s.fromTs, 'STRAT_OV_SESSION_LOW')];
      break;
    }
    case 'bb_squeeze':
      out.lines = bandLines(candles);
      break;
    case 'ema_cross':
      out.lines = emaLines(candles);
      break;
    case 'range_bounce': {
      // the band it trades (last 30 candles before the newest, two touches on each edge): the edges a bounce is waited for
      const r = currentRange(candles);
      if (r) out.levels = [level(r.high, r.fromTs, 'STRAT_OV_RANGE_HIGH'), level(r.low, r.fromTs, 'STRAT_OV_RANGE_LOW')];
      else {
        /* NO RANGE: the high and low of the last RANGE_BARS candles, the band the strategy measures (it is not a range: too tall or too few touches), labelled as what it is. */
        const win = candles.slice(0, -1).slice(-RANGE_BARS);
        if (win.length) out.levels = [level(Math.max(...win.map(c => c.high)), win[0].time, 'STRAT_OV_LAST30_HIGH'), level(Math.min(...win.map(c => c.low)), win[0].time, 'STRAT_OV_LAST30_LOW')];
      }
      break;
    }
    case 'funding_oi_squeeze':
    case 'cvd_absorption': {
      /* THESE READ LIVE FUTURES DATA AND HAD NOTHING TO DRAW WHILE WAITING (QA drawings audit #1263): the last swing high and swing low, the levels a close through them would trigger on. */
      const hi = lastSwing(candles, n - 1, 'high'), lo = lastSwing(candles, n - 1, 'low');
      if (hi >= 0) out.levels.push(level(candles[hi].high, candles[hi].time, 'STRAT_OV_SWING_HIGH'));
      if (lo >= 0) out.levels.push(level(candles[lo].low, candles[lo].time, 'STRAT_OV_SWING_LOW'));
      break;
    }
    default:
      return null;
  }
  return out.levels.length || out.zones.length || out.lines.length ? out : null;
}

const empty = (o: StrategyOverlay | undefined): boolean => !o || (!o.levels.length && !o.zones.length && !o.lines.length && !o.marker);

/** `result` with a watching drawing added when it is a WAIT whose own overlay is empty, and `lastClose` (the price the "waiting" line is read against). A call, or a WAIT that already draws, is untouched. */
export function withWatchedDrawing(def: StrategyDef, result: StrategyResult, candles: readonly OHLCV[], ctx: StrategyContext): StrategyResult {
  const lastClose = candles.length ? candles[candles.length - 1].close : undefined;
  const base = lastClose != null && Number.isFinite(lastClose) ? { ...result, lastClose } : result;
  if (result.verdict !== 'wait' || !empty(result.overlay)) return base;
  const w = watchedDrawing(def.id, candles, ctx);
  /* A FAIR VALUE GAP WITH NO OPEN GAP says so (QA drawings audit #1263: fvg 1h drew only past arrows and no box): every recent gap has been returned to or filled, so the call box reads "No open gap..." instead of a bare wait. */
  if (def.id === 'fvg' && openGapBoxes(candles, true).length === 0) return { ...(w ? { ...base, overlay: w } : base), params: { ...base.params, none: true } };
  return w ? { ...base, overlay: w } : base;
}

export interface PastSignal { ts: number; dir: 'long' | 'short' }

/** The last `count` signals of `def` BEFORE the newest candle, newest first, found by running the same detector over the earlier candles (the identity of a signal is its direction and candle, so one that
 *  stayed current for two candles counts once). Stops at `windowBars` candles back or when `budgetMs` has passed (a slow detector returns what it found). Strategies on live-only inputs return none. */
export function recentSignals(def: StrategyDef, candles: readonly OHLCV[], ctx: StrategyContext, opts: { count?: number; windowBars?: number; budgetMs?: number } = {}): PastSignal[] {
  if (def.needsLive) return [];
  const count = opts.count ?? 6, windowBars = opts.windowBars ?? 160, budgetMs = opts.budgetMs ?? 250;
  const out: PastSignal[] = [];
  const seen = new Set<string>();
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const n = candles.length;
  const prefixMemo = new Map<string, unknown>();   // one run, one series: a detector may keep prefix-only results here (types.ts prefixMemo)
  for (let k = n - 2; k >= Math.max(def.minCandles - 1, n - 1 - windowBars); k--) {
    if (now() - t0 > budgetMs) break;
    const upTo = candles.slice(0, k + 1);
    const at = candles[k].time;
    const r = def.detect(upTo, { ...ctx, prefixMemo, btcCandles: btcUpTo(ctx.btcCandles, at) });
    if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
    const id = `${r.signalDir}:${r.signalTimestamp}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (r.signalTimestamp === candles[n - 1].time) continue;   // the current call is drawn by its own marker
    out.push({ ts: r.signalTimestamp, dir: r.signalDir });
    if (out.length >= count) break;
  }
  return out;
}

/* MORE OF THE STRATEGY'S OWN PAST MARKS (owner via PM, 2026-12-26): recentSignals above stops at 160 candles and 6 marks, so on most screens the strategy
   showed one or two arrows. This covers every candle the Arena has loaded, newest first, in SLICES OF ABOUT 12 MS of work (at least one cut-off each), giving
   the page back between them, so drawing and scrolling never wait. It stops at PAST_MARKS_CAP marks or PAST_MARKS_BUDGET_MS of work.
   No repeats (a signal is its direction and candle). EVERY RAW SIGNAL IS KEPT (PM, 1 Jan 2027): a run of the same direction is reduced to its FIRST candle by
   the caller's alternation (lib/strategyAlternate.ts alternateMarks), the candle the alert and the signal log name. A gap rule used to keep the NEWEST of
   a run instead (the walk goes back from the newest), so a mark stood one to three candles late and moved when a candle closed. THE CAP COUNTS RUNS, the
   marks that will be shown, not raw signals: the walk stops at PAST_MARKS_CAP runs, and a walk that stops before the first loaded candle leaves out its
   oldest run, whose first candle it may not have reached. Same detector, same chase rule (lib/strategies/chaseGate.ts) as the call.
   NOTHING IS WORKED OUT TWICE (PM): the answer at an old cut-off does not change when a candle closes, so `cache` (one per coin, timeframe and strategy, kept
   by the caller while it lives) holds each cut-off's answer by its candle time, and a new candle costs only the new cut-offs. A cut-off whose window reaches
   back to the first loaded candle is not cached: its answer depends on where the loaded series begins. The only live input a detector reads is the
   liquidation levels, and those may strengthen a reason but never make or move a signal (types.ts), so no cached answer goes stale. */
/** How many candles the Arena reads for the past marks (about what the chart loads); the call keeps its own window. */
export const PAST_MARKS_CANDLES = 1000;
export const PAST_MARKS_CAP = 60;
/** No longer read (PM, 1 Jan 2027: it kept the newest of a run, not the first); kept for the tests that name it. */
export const PAST_MARKS_MIN_GAP = 3;
const PAST_MARKS_SLICE_MS = 10;   // 10 ms slices (PM 2026-12-28), as the alternation's walks
const PAST_MARKS_BUDGET_MS = 4_000;

export type PastSignalCache = Map<number, PastSignal | null>;

export async function pastSignals(
  def: StrategyDef, candles: readonly OHLCV[], ctx: StrategyContext,
  /** `window`: each cut-off is read on the `window` candles that ended at it, as the call is read on its own; absent = every candle up to it.
   *  `historyComplete`: the venue had no older candle than the first loaded one; told to a cut-off only when its window really begins there.
   *  `onSlice(found, workedFrom)`: after each slice, the marks so far and the oldest candle time worked out (the caller keeps its older marks until then). */
  opts: { window?: number; historyComplete?: boolean; cache?: PastSignalCache; isCancelled?: () => boolean; onSlice?: (found: PastSignal[], workedFrom: number) => void } = {},
): Promise<PastSignal[]> {
  if (def.needsLive) return [];
  const out: PastSignal[] = [];
  const seen = new Set<string>();
  /* runs, oldest found last: a run is a stretch of one direction with no gap over ALTERNATE_LOOKBACK candles, as alternateMarks reads it */
  let runs = 0, runStart = 0, prevDir: 'long' | 'short' | null = null, prevIdx = Infinity;
  const indexOf = new Map(candles.map((c, i) => [c.time, i]));
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const n = candles.length;
  const prefixMemo = new Map<string, unknown>();   // only while every read starts at the first candle: a sliding window is a different series each time
  const floor = def.minCandles - 1;
  const take = (sig: PastSignal | null) => {
    if (!sig) return;
    const id = `${sig.dir}:${sig.ts}`;
    if (seen.has(id)) return;
    seen.add(id);
    if (sig.ts === candles[n - 1].time) return;   // the current call is drawn by its own marker
    const idx = indexOf.get(sig.ts);
    if (idx == null) return;
    if (sig.dir !== prevDir || prevIdx - idx > ALTERNATE_LOOKBACK) { runs++; runStart = out.length; }
    prevDir = sig.dir; prevIdx = idx;
    out.push(sig);
  };
  let spent = 0;
  let k = n - 2;
  const full = () => runs > PAST_MARKS_CAP;
  /* the oldest run of a walk that stopped early may not start where it was cut off: it is left out (its first candle is not known) */
  const finish = () => (k >= floor && runs > 0 ? out.slice(0, runStart) : out);
  while (k >= floor && !full() && spent < PAST_MARKS_BUDGET_MS) {
    const t0 = now();
    let worked = 0;
    while (k >= floor && !full() && (worked === 0 || now() - t0 < PAST_MARKS_SLICE_MS)) {
      const at = candles[k].time;
      const from = opts.window != null ? Math.max(0, k + 1 - opts.window) : 0;
      const cacheable = from > 0;
      const hit = cacheable ? opts.cache?.get(at) : undefined;
      if (hit !== undefined) { take(hit); k--; continue; }
      const r = def.detect(candles.slice(from, k + 1), {
        ...ctx,
        ...(from === 0 ? { prefixMemo } : {}),
        historyComplete: from === 0 ? opts.historyComplete === true : false,
        btcCandles: btcUpTo(ctx.btcCandles, at),
      });
      const sig: PastSignal | null = r.verdict !== 'wait' && r.signalTimestamp != null && r.signalDir ? { ts: r.signalTimestamp, dir: r.signalDir } : null;
      /* a wait whose data was missing (no taker data, no live inputs, no BTC reading) is not an answer to keep (lib/strategyAlternate.ts missingData) */
      if (cacheable && !(sig == null && missingData(r.params))) opts.cache?.set(at, sig);
      take(sig);
      worked++;
      k--;
    }
    spent += now() - t0;
    if (opts.isCancelled?.()) return finish();
    opts.onSlice?.(out.slice(), candles[Math.max(0, k + 1)].time);
    if (k < floor || full() || spent >= PAST_MARKS_BUDGET_MS) break;
    await new Promise<void>(res => setTimeout(res, 0));   // give the page back between slices
    if (opts.isCancelled?.()) return finish();
  }
  return finish();
}

export interface WatchedItem { labelKey: LabelKey; labelParams?: Record<string, string>; price: string }

/** What the "Watching" line names, from the drawing: its levels, the box edges of a zone, and where each line ends now. Nearest to the last close first.
 *  Every drawn line is always named; levels and zones together are cut to the four nearest. */
export function watchedItems(result: StrategyResult | null): WatchedItem[] {
  if (!result || result.verdict !== 'wait' || !result.overlay) return [];
  const o = result.overlay;
  const ref = result.lastClose;
  const items: Array<WatchedItem & { at: number }> = [];
  const lineItems: Array<WatchedItem & { at: number }> = [];
  for (const l of o.levels) if (l.role === 'watch' || l.role === 'confirm') items.push({ labelKey: l.labelKey, labelParams: l.labelParams, price: priceText(l.price), at: l.price });
  for (const z of o.zones) items.push({ labelKey: z.labelKey, price: `${priceText(z.bottom)} - ${priceText(z.top)}`, at: (z.top + z.bottom) / 2 });
  for (const ln of o.lines) {
    const end = ln.points[ln.points.length - 1];
    if (end && Number.isFinite(end.price)) lineItems.push({ labelKey: ln.labelKey, labelParams: ln.labelParams, price: priceText(end.price), at: end.price });
  }
  const order = (list: Array<WatchedItem & { at: number }>) => (ref != null && Number.isFinite(ref)
    ? list.sort((a, b) => Math.abs(a.at - ref) - Math.abs(b.at - ref))
    : list.sort((a, b) => a.at - b.at));
  return order([...order(items).slice(0, 4), ...lineItems]).map(({ labelKey, labelParams, price }) => ({ labelKey, labelParams, price }));
}
