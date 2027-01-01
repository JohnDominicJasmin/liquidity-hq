/* THE PAST MARKS, WORKED OUT WITHOUT THE APP'S pastSignals (QA, 28 Dec; PM's request on test/arena-a1-retime).
 * The expected set here is built from the plain detector only (def.detect), by the rules the app documents in lib/strategies/chartDrawings.ts (header of pastSignals) and lib/useStrategySignal.ts. If pastSignals itself leaves a mark out,
 * this set still has it, so a missing mark cannot be missing on both sides.
 *
 * THE RULES, each written out here (the name of the app's rule in brackets):
 *   R1 [cut-offs]   every closed candle k from the second newest down to index minCandles - 1 is a cut-off; the detector reads the `window` candles that END at k (the strategy's own window, candlesWanted), exactly as the call is read on its own.
 *   R2 [identity]   a signal is its direction and its candle; the same signal found at several cut-offs counts once, at the NEWEST cut-off that finds it.
 *   R3 [own marker] a signal that stands on the newest closed candle is the current call; it is drawn by its own marker, not as a past mark.
 *   R4 [first of a run] (MOVED 1 Jan 2027 for #3797; the crowding rule of 3 candles is gone) every raw signal is kept and a run of one direction is reduced to its FIRST candle, the candle the alert and the signal log name: a run breaks at a signal of the other direction, or at a gap of more than ALTERNATE_LOOKBACK (500) candles.
 *   R5 [cap]        at most PAST_MARKS_CAP (60) RUNS, the marks that are shown (not 60 raw signals), newest first; a run whose first candle may not have been reached is never shown, so the set here works every cut-off down to the strategy's minimum.
 *   R6 [budget]     the page stops after 4 s of work, so it may have worked only the newest part: the page's marks are compared in the range from its OLDEST drawn mark to the newest candle; every cut-off in that range is final on the page.
 *   R7 [live-only]  a strategy on live-only inputs (funding, open interest, taker volume) draws no past marks and is not compared here.
 * The numbers 3 and 60 are the app's constants (PAST_MARKS_MIN_GAP, PAST_MARKS_CAP); they are written here as values so a change of either shows as a difference. */
import type { StrategyDef, StrategyContext } from '../../lib/strategies/types.ts';

type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export interface Mark { ts: number; dir: 'long' | 'short' }
const LOOKBACK = 500, CAP = 60;

/** The expected past marks, newest first, from the plain detector, for every mark at or after `oldestTs` (R6). */
export function independentPast(def: StrategyDef, candles: readonly Candle[], ctx: StrategyContext, window: number, oldestTs: number): Mark[] {
  if (def.needsLive) return [];                                                   // R7
  const n = candles.length; const indexOf = new Map(candles.map((c, i) => [c.time, i] as const));
  const raw: Array<{ ts: number; dir: 'long' | 'short'; idx: number }> = []; const seen = new Set<string>();
  for (let k = n - 2; k >= def.minCandles - 1; k--) {                              // R1: every cut-off, so the first candle of every run is known
    const at = candles[k].time; const from = Math.max(0, k + 1 - window);
    const r = def.detect(candles.slice(from, k + 1), { ...ctx, historyComplete: false, btcCandles: ctx.btcCandles?.filter((c) => c.time <= at) });
    if (r.verdict === 'wait' || r.signalTimestamp == null || !r.signalDir) continue;
    const id = `${r.signalDir}:${r.signalTimestamp}`; if (seen.has(id)) continue; seen.add(id);       // R2
    if (r.signalTimestamp === candles[n - 1].time) continue;                        // R3
    const idx = indexOf.get(r.signalTimestamp); if (idx == null) continue;
    raw.push({ ts: r.signalTimestamp, dir: r.signalDir, idx });
  }
  raw.sort((x, y) => x.idx - y.idx);                                                // oldest first
  const firsts: Mark[] = []; let prev: { dir: string; idx: number } | null = null;
  for (const m of raw) { if (!prev || prev.dir !== m.dir || m.idx - prev.idx > LOOKBACK) firsts.push({ ts: m.ts, dir: m.dir }); prev = m; }   // R4
  return firsts.reverse().slice(0, CAP).filter((m) => m.ts >= oldestTs);           // R5, R6
}

/** What the page drew (strings "dir:ts") against the expected set in the range it worked: a sentence without numbers, or null when equal. */
export function comparePast(drawn: string[], expected: Mark[]): string | null {
  const got = drawn.map((s) => { const [d, t] = s.split(':'); return { dir: d, ts: Number(t) }; }).sort((a, b) => b.ts - a.ts || (a.dir < b.dir ? -1 : 1));
  const exp = expected.map((m) => ({ dir: m.dir as string, ts: m.ts })).sort((a, b) => b.ts - a.ts || (a.dir < b.dir ? -1 : 1));
  const has = (list: Array<{ dir: string; ts: number }>, x: { dir: string; ts: number }) => list.some((y) => y.dir === x.dir && y.ts === x.ts);
  const missing = exp.filter((x) => !has(got, x)); const extra = got.filter((x) => !has(exp, x));
  if (!missing.length && !extra.length) return null;
  return `${missing.length ? 'a past mark the plain detector finds is not drawn' : ''}${missing.length && extra.length ? '; ' : ''}${extra.length ? 'a drawn past mark the plain detector does not find' : ''}`;
}
