/* DRAW STRUCTURE: our own rules find, name and pick the shapes; no AI call (PM, 1 Jan 2027, after the owner approved the pictures).
 *
 * lib/chartPatterns.ts holds the rules and lib/chartPatternRules.ts every number they use. This module is what the route and the chart share:
 * the timeframes the button is offered on, where the forming candle starts on each of them, and the conversion of the finder's candle
 * indices into timestamps, so the chart draws by time and never by a position in an array that may differ from the one the route read.
 *
 * Until 1 Jan 2027 an AI proposed lines here and this module turned its proposals into drawable segments (#1818 option D). That code is gone;
 * the usage column it counted in stays in the database.
 */
import type { StructureCandle } from './chartStructures.ts';
import { CLOSE_SKEW_MS, TF_MS, closedCandleKey, intervalToMs } from './candles.ts';
import type { FoundPattern, PatternKind, PatternSegment } from './chartPatterns.ts';

/** The timeframes the button appears on. 1w and 1M have calendar candles (see `drawStructureBarOpen`). */
export const DRAW_STRUCTURE_TFS = ['1h', '2h', '4h', '1d', '1w', '1M'] as const;

/* The timeframes that get the "more noise" note: the offered ones shorter than 4h. Derived, so a timeframe added above cannot forget the note. */
export const DRAW_STRUCTURE_NOISY_TFS: readonly string[] =
  DRAW_STRUCTURE_TFS.filter(tf => TF_MS[tf] != null && TF_MS[tf] < TF_MS['4h']);

/* TIED TO THE CHART'S OWN TIMEFRAME TYPE, so a timeframe the chart does not have cannot be listed. Type-only import, no runtime dependency. */
type IsChartTf<T extends import('../components/KLineProChart.tsx').ChartTf> = T;
const _drawTfsAreReal: IsChartTf<(typeof DRAW_STRUCTURE_TFS)[number]> = '4h';
void _drawTfsAreReal;

/** Whether the button appears at all for a timeframe. */
export function drawStructureAvailable(tf: string): boolean {
  return (DRAW_STRUCTURE_TFS as readonly string[]).includes(tf);
}

/**
 * The open time of the candle still forming at `nowMs`: every candle at or after it is dropped, every one before it is closed.
 *
 * 1w and 1M ARE CALENDAR CANDLES and have no fixed length, so `intervalToMs` stays null for both: a week opens on Monday 00:00 UTC and a month
 * on the 1st 00:00 UTC, as the exchanges open them. The same CLOSE_SKEW_MS grace as every other timeframe applies, so in the first seconds
 * after an opening the candle that just closed is held back too, never a forming one let through. Null for a timeframe not offered here.
 */
export function drawStructureBarOpen(tf: string, nowMs: number): number | null {
  if (!drawStructureAvailable(tf)) return null;
  const t = nowMs - CLOSE_SKEW_MS;
  if (tf === '1w') {
    const d = new Date(t);
    const sinceMonday = (d.getUTCDay() + 6) % 7;
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - sinceMonday);
  }
  if (tf === '1M') {
    const d = new Date(t);
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  }
  const ms = intervalToMs(tf);
  return ms ? closedCandleKey(ms, nowMs) : null;
}

export interface DrawnPoint { timestamp: number; price: number }
/** One shape or line as the chart draws it: every point by timestamp. */
export interface DrawnShape {
  kind: PatternKind;
  dir: FoundPattern['dir'];
  variant: FoundPattern['variant'];
  finished: boolean;
  path: DrawnPoint[];
  lines: Array<{ role: PatternSegment['role']; a: DrawnPoint; b: DrawnPoint }>;
  levels: Array<{ dir: 'long' | 'short'; entry: number; stop: number | null; target: number; breakTimestamp: number | null }>;
  touches: number;
}

/** The finder's candle indices as timestamps of `candles`, the array it read. An index outside it drops the shape rather than drawing it at a
 *  guessed time. */
export function toDrawnShape(p: FoundPattern, candles: readonly StructureCandle[]): DrawnShape | null {
  const ts = (i: number) => (Number.isInteger(i) && i >= 0 && i < candles.length ? candles[i].timestamp : null);
  const point = (q: { index: number; price: number }): DrawnPoint | null => {
    const t = ts(q.index);
    return t == null || !Number.isFinite(q.price) ? null : { timestamp: t, price: q.price };
  };
  const path = p.path.map(point);
  const lines = p.lines.map((l) => ({ role: l.role, a: point(l.a), b: point(l.b) }));
  if (path.some((x) => x == null) || lines.some((l) => l.a == null || l.b == null)) return null;
  return {
    kind: p.kind, dir: p.dir, variant: p.variant, finished: p.finished,
    path: path as DrawnPoint[],
    lines: lines as DrawnShape['lines'],
    levels: p.levels.map((lv) => ({
      dir: lv.dir, entry: lv.entry, stop: lv.stop, target: lv.target, breakTimestamp: lv.breakIndex == null ? null : ts(lv.breakIndex),
    })),
    touches: p.touches,
  };
}
