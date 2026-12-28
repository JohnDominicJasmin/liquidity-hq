import type { OHLCV } from './strategyCore.ts';
import { WAIT, type StrategyContext, type StrategyDef, type StrategyResult } from './strategies/types.ts';
import { waitOverlay } from './strategies/chaseGate.ts';

/* BUY AND SELL ALTERNATE, ON EVERY STRATEGY (owner's order, 2026-12-28; PM's design decisions of the same day). A signal in the same direction as the
 * last one shown is not shown, not logged and not given to the AI read.
 *
 * NOTHING IS STORED. Once alternation runs, the last shown direction is always the direction of the newest RAW signal (raw = what the strategy answers
 * today, after its own gates, lib/strategies/chaseGate.ts). So a raw signal is shown exactly when the raw signal before it had the other direction, or
 * there was none: the answer is worked out from the candles alone, the same way on the page, in the past marks, in the fire log and in the AI read, and
 * nothing is lost on a restart or a deploy.
 *
 * THE WALK BACK reads the strategy at each earlier cut-off ON ITS OWN WINDOW (the `window` newest candles ending there, as the past marks do), so the
 * answer does not depend on how many candles a reader loaded, and stops after ALTERNATE_LOOKBACK candles: a raw signal with no other raw signal in that
 * stretch is shown. A source with fewer candles is walked as far as its data goes. The walk gives the thread back every `sliceMs` of work, so no single
 * stretch blocks the page or the server. */

/** How far back the walk looks for the previous raw signal, in candles (PM, 2026-12-28: the longest window is 1,000, so 1,500 candles still come in one
 *  exchange request). */
export const ALTERNATE_LOOKBACK = 500;
/** The longest stretch of work between two give-backs, in ms (PM: about 50 ms at most). */
export const ALTERNATE_SLICE_MS = 40;

export interface RawSignal { ts: number; dir: 'long' | 'short' }

export interface WalkOptions {
  /** The strategy's own window (candlesWanted): each cut-off is read on the `window` candles ending at it. */
  window: number;
  /** The context for the read at cut-off `k` (BTC candles up to it, taker map, ...). */
  ctxAt: (k: number) => StrategyContext;
  lookback?: number;
  sliceMs?: number;
  /** Answers already worked out, by the cut-off candle's time (the page's past-marks cache is the same thing). Only cut-offs whose window does not reach
   *  the first loaded candle are kept, since only those cannot change. */
  cache?: Map<number, RawSignal | null>;
  isCancelled?: () => boolean;
}

const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const giveBack = () => new Promise<void>(res => setTimeout(res, 0));

/** The raw signal the strategy answers at cut-off `k`, read on its own window; null on a wait or a failed read. */
export function rawAt(def: StrategyDef, candles: readonly OHLCV[], k: number, o: WalkOptions): RawSignal | null {
  const at = candles[k].time;
  const from = Math.max(0, k + 1 - o.window);
  const cacheable = from > 0;
  if (cacheable) { const hit = o.cache?.get(at); if (hit !== undefined) return hit; }
  let sig: RawSignal | null = null;
  try {
    const r = def.detect(candles.slice(from, k + 1), o.ctxAt(k));
    if (r.verdict !== 'wait' && r.signalTimestamp != null && r.signalDir) sig = { ts: r.signalTimestamp, dir: r.signalDir };
  } catch { sig = null; }
  if (cacheable) o.cache?.set(at, sig);
  return sig;
}

/** The index of the candle at time `ts`, or -1. */
function indexAt(candles: readonly OHLCV[], ts: number): number {
  let lo = 0, hi = candles.length - 1;
  while (lo <= hi) { const m = (lo + hi) >> 1; const t = candles[m].time; if (t === ts) return m; if (t < ts) lo = m + 1; else hi = m - 1; }
  return -1;
}

/** Walks back from cut-off `startK` (inclusive) and calls `visit` with each distinct raw signal older than `beforeTs`, newest first, until `visit`
 *  returns true, the walk passes `lookback` candles before `anchorK`, or the data ends. Returns whether it stopped at the lookback limit. */
async function walkBack(def: StrategyDef, candles: readonly OHLCV[], startK: number, anchorK: number, beforeTs: number, o: WalkOptions,
  visit: (s: RawSignal) => boolean): Promise<{ hitLimit: boolean; cancelled: boolean }> {
  const lookback = o.lookback ?? ALTERNATE_LOOKBACK, sliceMs = o.sliceMs ?? ALTERNATE_SLICE_MS;
  const floor = Math.max(def.minCandles - 1, anchorK - lookback);
  const seen = new Set<string>();
  let t0 = nowMs();
  for (let k = startK; k >= Math.max(0, floor); k--) {
    if (nowMs() - t0 > sliceMs) {
      await giveBack();
      if (o.isCancelled?.()) return { hitLimit: false, cancelled: true };
      t0 = nowMs();
    }
    const s = rawAt(def, candles, k, o);
    if (!s || s.ts >= beforeTs) continue;
    const id = `${s.dir}:${s.ts}`;
    if (seen.has(id)) continue;
    seen.add(id);
    if (visit(s)) return { hitLimit: false, cancelled: false };
  }
  return { hitLimit: floor > def.minCandles - 1 && anchorK - lookback >= 0, cancelled: false };
}

/** The raw signal before `sig` (within the lookback), or null. */
export async function previousRaw(def: StrategyDef, candles: readonly OHLCV[], sig: RawSignal, o: WalkOptions): Promise<RawSignal | null> {
  const i = indexAt(candles, sig.ts);
  if (i < 0) return null;
  let found: RawSignal | null = null;
  const res = await walkBack(def, candles, i - 1, i, sig.ts, o, s => { found = s; return true; });
  /* a walk stopped by its caller (time limit, a switch) found nothing it can stand by */
  return res.cancelled ? null : found;
}

/** Whether `sig` is shown, and whether the walk was stopped by its caller (then `shown` is only the fallback and must not be kept as an answer). */
export async function shownResult(def: StrategyDef, candles: readonly OHLCV[], sig: RawSignal, o: WalkOptions): Promise<{ shown: boolean; cancelled: boolean }> {
  const i = indexAt(candles, sig.ts);
  if (i < 0) return { shown: true, cancelled: false };
  let found: RawSignal | null = null;
  const res = await walkBack(def, candles, i - 1, i, sig.ts, o, s => { found = s; return true; });
  const prev = found as RawSignal | null;
  return { shown: res.cancelled || !prev || prev.dir !== sig.dir, cancelled: res.cancelled };
}

/** True when `sig` is shown: the raw signal before it (within the lookback) has the other direction, or there is none. */
export async function isShown(def: StrategyDef, candles: readonly OHLCV[], sig: RawSignal, o: WalkOptions): Promise<boolean> {
  const prev = await previousRaw(def, candles, sig, o);
  return !prev || prev.dir !== sig.dir;
}

/** The signal that stands now: the newest raw signal at or before the last candle (its direction is the last shown one) and the moment that direction
 *  was first shown, i.e. the first raw signal of the current run of the same direction. `ts` is null when that run started more than the lookback ago
 *  (PM: no time rather than a wrong one). Null when no raw signal is found in the lookback. */
export async function lastShown(def: StrategyDef, candles: readonly OHLCV[], o: WalkOptions): Promise<{ dir: 'long' | 'short'; ts: number | null } | null> {
  const n = candles.length;
  if (n === 0) return null;
  let dir: 'long' | 'short' | null = null, first: number | null = null, closed = false;
  const res = await walkBack(def, candles, n - 1, n - 1, Infinity, o, s => {
    if (dir == null) { dir = s.dir; first = s.ts; return false; }
    if (s.dir !== dir) { closed = true; return true; }
    first = s.ts;
    return false;
  });
  if (dir == null) return null;
  return { dir, ts: closed || !res.hitLimit ? first : null };
}

/** Past marks, alternated: oldest first, a mark is kept when the mark before it in the list has the other direction; the first one is always kept (PM: in a
 *  loaded range only the first raw signal can be undecided, and it is drawn). Returned newest first, like the input order of the past marks. */
export function alternateMarks<T extends RawSignal>(marks: readonly T[]): T[] {
  const asc = [...marks].sort((a, b) => a.ts - b.ts);
  const out: T[] = [];
  let last: 'long' | 'short' | null = null;
  for (const m of asc) { if (m.dir !== last) out.push(m); last = m.dir; }
  return out.reverse();
}

/** A raw signal that repeats the last shown direction, as the readers answer it: a wait that says so (its reason is STRAT_WAIT_REPEAT, through the
 *  registry's reasonKeyFor), with the trade levels and the marker taken off the drawing like any skipped call. */
export function repeatedAsWait(r: StrategyResult): StrategyResult {
  return { ...WAIT, params: { ...r.params, repeat: true }, overlay: waitOverlay(r.overlay) };
}
