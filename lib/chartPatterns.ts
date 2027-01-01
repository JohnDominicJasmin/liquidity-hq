/* DRAW STRUCTURE'S PATTERN FINDER (row 359, owner 1 Jan 2027: "you have to identify more patterns", with his two pictures as the spec).
 *
 * NO AI IN THIS: these rules find, name and pick the shapes, and the route returns them in this order. Every name here is given only when the
 * turning points fulfil that pattern's written rule in lib/chartPatternRules.ts. Built on the swing points and line fit that already exist
 * (lib/chartStructures.ts findSwingPivots, fitLine, lineValueAt), the ATR of lib/strategyCore.ts, the stop-too-close rule of
 * lib/strategies/shared.ts and the reached rule of the position box (lib/readOnChart.ts callStatus).
 *
 * Pure: candles in, shapes out. Indices are into the candle array passed in. Trend lines and horizontal levels (findLines) only fill the places the shapes leave under MAX_SHAPES.
 */
import { findSwingPivots, fitLine, lineValueAt, type StructureCandle, type SwingPivot } from './chartStructures.ts';
import { atrArr, type OHLCV } from './strategyCore.ts';
import { stopTooClose, STOP_TOO_CLOSE_PCT } from './strategies/shared.ts';
import { callStatus } from './readOnChart.ts';
import * as R from './chartPatternRules.ts';

export type PatternKind =
  | 'double_top' | 'double_bottom' | 'head_shoulders' | 'inverse_head_shoulders'
  | 'ascending_triangle' | 'descending_triangle' | 'symmetrical_triangle'
  | 'horizontal_channel' | 'rectangle' | 'ascending_channel' | 'descending_channel'
  | 'rising_wedge' | 'falling_wedge' | 'pennant' | 'flag'
  | 'trend_continuation' | 'trend_change_up' | 'trend_change_down'
  /** Not patterns: single lines (PM 1 Jan, so nothing the customer had before disappears). They only fill places a shape left. */
  | 'trend_line' | 'horizontal_level';

export interface PatternPoint { index: number; price: number }
export interface PatternSegment { role: 'upper' | 'lower' | 'neckline'; a: PatternPoint; b: PatternPoint }
/** One set of levels. `stop` is null on a triangle (picture 2 has none). `breakIndex` is the candle of the first close through the line; null while
 *  it has not broken, and then the entry is the line at the last closed candle. */
export interface PatternLevels { dir: 'long' | 'short'; entry: number; stop: number | null; target: number; breakIndex: number | null }
export interface FoundPattern {
  kind: PatternKind;
  dir: 'bullish' | 'bearish' | 'neutral';
  /** Wedges: by the move before them (picture 2). */
  variant: 'reversal' | 'continuation' | null;
  /** It broke and then reached its target or stop: shown paler, with "finished", without levels, and only when few current shapes exist. */
  finished: boolean;
  start: number;
  end: number;
  /** The swing path through the turning points (pictures 1 and 2); it ends at the last turning point, or at the break. */
  path: PatternPoint[];
  /** The candle indices of its turning points (the break close not among them). */
  turns: number[];
  /** Each line from its first touch to the break, or to the last candle when not broken. */
  lines: PatternSegment[];
  /** Empty when the picture has none, when the rules leave them out, when the shape is finished, or when another shape holds the levels. */
  levels: PatternLevels[];
  touches: number;
  /** Candles the shape spans. */
  size: number;
  /** Mean r² of its lines (0 when none could be measured). */
  fit: number;
  /** The swing size it was found at. */
  strength: number;
}
export interface PatternRead { patterns: FoundPattern[]; tooFew: boolean }

const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);

/** Highs and lows in time order, alternating: of two turning points of one kind in a row, the more extreme is kept. */
export function alternatingPivots(candles: readonly StructureCandle[], strength: number): SwingPivot[] {
  const { highs, lows } = findSwingPivots(candles, strength, strength);
  const all = [...highs, ...lows].sort((a, b) => a.index - b.index || (a.kind === 'high' ? -1 : 1));
  const out: SwingPivot[] = [];
  for (const p of all) {
    const last = out[out.length - 1];
    if (last && last.kind === p.kind) {
      if (p.kind === 'high' ? p.price > last.price : p.price < last.price) out[out.length - 1] = p;
      continue;
    }
    out.push(p);
  }
  return out;
}

interface Ctx {
  candles: readonly StructureCandle[];
  n: number;
  atr: number[];
  strength: number;
  maxSpan: number;
}

const atrAt = (c: Ctx, i: number): number => {
  for (let k = Math.min(i, c.n - 1); k >= 0; k--) if (fin(c.atr[k]) && c.atr[k] > 0) return c.atr[k];
  return NaN;
};

/** The clear move before a turning point: 'up', 'down' or null. */
function priorMove(c: Ctx, first: SwingPivot): 'up' | 'down' | null {
  const a = atrAt(c, first.index);
  if (!fin(a)) return null;
  let lo = Infinity, hi = -Infinity;
  for (let i = Math.max(0, first.index - R.PRIOR_LOOKBACK); i < first.index; i++) { lo = Math.min(lo, c.candles[i].close); hi = Math.max(hi, c.candles[i].close); }
  if (!fin(lo) || !fin(hi)) return null;
  const up = first.price - lo, down = hi - first.price;
  if (Math.max(up, down) < R.PRIOR_MOVE_ATR * a) return null;
  return up >= down ? 'up' : 'down';
}

/** The clear move INTO a two-line shape: price came from outside it, at least PRIOR_MOVE_ATR below its lower line ('up') or above its upper
 *  line ('down') within the PRIOR_LOOKBACK candles before its first turning point. Inside a channel, the channel's own last leg is not a move
 *  before (found by the horizontal channel control, 1 Jan). */
function priorMoveInto(c: Ctx, first: SwingPivot, lowerAtFirst: number, upperAtFirst: number): 'up' | 'down' | null {
  const a = atrAt(c, first.index);
  if (!fin(a)) return null;
  let lo = Infinity, hi = -Infinity;
  for (let i = Math.max(0, first.index - R.PRIOR_LOOKBACK); i < first.index; i++) { lo = Math.min(lo, c.candles[i].close); hi = Math.max(hi, c.candles[i].close); }
  if (!fin(lo) || !fin(hi)) return null;
  const up = lowerAtFirst - lo, down = hi - upperAtFirst;
  if (Math.max(up, down) < R.PRIOR_MOVE_ATR * a) return null;
  return up >= down ? 'up' : 'down';
}

/** A pole into the turning point: at least POLE_ATR within POLE_MAX_CANDLES. */
function pole(c: Ctx, first: SwingPivot): 'up' | 'down' | null {
  const a = atrAt(c, first.index);
  if (!fin(a)) return null;
  let best = 0;
  for (let m = 1; m <= R.POLE_MAX_CANDLES && first.index - m >= 0; m++) {
    const d = first.price - c.candles[first.index - m].close;
    if (Math.abs(d) > Math.abs(best)) best = d;
  }
  if (Math.abs(best) < R.POLE_ATR * a) return null;
  return best > 0 ? 'up' : 'down';
}

/** The first candle after `from` whose close is through `line` in `dir` ('up' = above, 'down' = below); null when none. */
function firstCloseThrough(c: Ctx, from: number, line: (i: number) => number, dir: 'up' | 'down'): number | null {
  for (let i = from + 1; i < c.n; i++) {
    const v = line(i), cl = c.candles[i].close;
    if (!fin(v) || !fin(cl)) continue;
    if (dir === 'up' ? cl > v : cl < v) return i;
  }
  return null;
}

/** A level set, or null when the rules leave it out: a target at zero or below, or entry and stop (or, with no stop, entry and target) too close. */
function levelSet(dir: 'long' | 'short', entry: number, stop: number | null, target: number, breakIndex: number | null): PatternLevels | null {
  if (!fin(entry) || !fin(target) || entry <= 0 || target <= 0) return null;
  if (stop != null && (!fin(stop) || stop <= 0 || stopTooClose(entry, stop))) return null;
  if (stop == null && Math.abs(target - entry) / entry <= STOP_TOO_CLOSE_PCT + 1e-12) return null;
  return { dir, entry, stop, target, breakIndex };
}

/** What happened since the break, candle by candle: 'finished' when a candle reached the target or the stop by the position box's own rule
 *  (callStatus, the stop first; a set with no stop is judged on its target), 'over' when a close came back past the entry by more than T before that,
 *  else 'open'. */
function settle(c: Ctx, lv: PatternLevels, T: number): 'open' | 'finished' | 'over' {
  if (lv.breakIndex == null) return 'open';
  const ts = c.candles[lv.breakIndex].timestamp;
  const stop = lv.stop ?? (lv.dir === 'long' ? -Infinity : Infinity);
  const call = { ts, dir: lv.dir, entry: lv.entry, stop, target: lv.target, rr: null };
  for (let i = lv.breakIndex + 1; i < c.n; i++) {
    const b = c.candles[i];
    if (callStatus([b], call) !== 'open') return 'finished';
    if (lv.dir === 'long' ? b.close < lv.entry - T : b.close > lv.entry + T) return 'over';
  }
  return 'open';
}

const pt = (p: SwingPivot): PatternPoint => ({ index: p.index, price: p.price });
const closeAt = (c: Ctx, at: number): PatternPoint => ({ index: at, price: c.candles[at].close });
const recent = (c: Ctx, at: number) => at >= c.n - 1 - R.RECENT_CANDLES;
/** A current shape is recent by its anchor (the break, or its last turning point); a finished one by its last turning point. */
const shownInTime = (c: Ctx, finishedShape: boolean, anchor: number, lastTurn: number) =>
  finishedShape ? lastTurn >= c.n - 1 - R.FINISHED_WITHIN : recent(c, anchor);

/* ── double top / bottom and head and shoulders ───────────────────────────── */

function doubleAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  const [p1, mid, p2] = w;
  const top = p1.kind === 'high';
  if (mid.kind === p1.kind || p2.kind !== p1.kind) return null;
  const span = p2.index - p1.index;
  if (span < R.DOUBLE_MIN_GAP || span > c.maxSpan) return null;
  const a = atrAt(c, p2.index);
  if (!fin(a)) return null;
  const T = R.TOUCH_ATR * a;
  const extreme = top ? Math.max(p1.price, p2.price) : Math.min(p1.price, p2.price);
  const h = Math.abs(extreme - mid.price);
  if (Math.abs(p1.price - p2.price) > Math.max(R.DOUBLE_EQUAL_ATR * a, R.DOUBLE_EQUAL_SHARE * h)) return null;
  if (Math.min(Math.abs(p1.price - mid.price), Math.abs(p2.price - mid.price)) < R.DOUBLE_DEPTH_ATR * a) return null;
  if (priorMove(c, p1) !== (top ? 'up' : 'down')) return null;
  const neck = mid.price;
  const br = firstCloseThrough(c, p2.index, () => neck, top ? 'down' : 'up');
  /* a close past the last top (bottom) by more than T before the break: the shape failed, as a two-line shape fails past its opposite line */
  const failAt = firstCloseThrough(c, p2.index, () => p2.price + (top ? 1 : -1) * T, top ? 'up' : 'down');
  if (failAt != null && (br == null || failAt < br)) return null;
  const stop = neck + (top ? 1 : -1) * R.NECKLINE_STOP_SHARE * Math.abs(p2.price - neck);
  const lv = levelSet(top ? 'short' : 'long', neck, stop, top ? neck - h : neck + h, br);
  const state = lv ? settle(c, lv, T) : 'open';
  if (state === 'over') return null;
  const done = state === 'finished';
  if (!shownInTime(c, done, br ?? p2.index, p2.index)) return null;
  const end = br ?? c.n - 1;
  return {
    kind: top ? 'double_top' : 'double_bottom', dir: top ? 'bearish' : 'bullish', variant: null, finished: done,
    start: p1.index, end, path: [pt(p1), pt(mid), pt(p2), ...(br != null ? [closeAt(c, br)] : [])], turns: [p1.index, mid.index, p2.index],
    lines: [{ role: 'neckline', a: { index: mid.index, price: neck }, b: { index: end, price: neck } }],
    levels: lv && !done ? [lv] : [], touches: 3, size: end - p1.index, fit: 0, strength: c.strength,
  };
}

function headShouldersAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  const [s1, n1, hd, n2, s2] = w;
  const top = s1.kind === 'high';
  if (n1.kind === s1.kind || hd.kind !== s1.kind || n2.kind === s1.kind || s2.kind !== s1.kind) return null;
  const span = s2.index - s1.index;
  if (span < R.MIN_SPAN || span > c.maxSpan) return null;
  const a = atrAt(c, s2.index);
  if (!fin(a)) return null;
  const T = R.TOUCH_ATR * a;
  const sign = top ? 1 : -1;
  if (sign * (hd.price - s1.price) < R.HS_HEAD_ATR * a || sign * (hd.price - s2.price) < R.HS_HEAD_ATR * a) return null;
  const neckFit = fitLine([pt(n1), pt(n2)]);
  if (!neckFit) return null;
  const neckAt = (i: number) => lineValueAt(neckFit, i);
  const headH = Math.abs(hd.price - neckAt(hd.index));
  if (Math.abs(s1.price - s2.price) > Math.max(R.HS_SHOULDER_ATR * a, R.HS_SHOULDER_SHARE * headH)) return null;
  if (Math.abs(neckAt(s2.index) - neckAt(s1.index)) > Math.max(R.HS_NECK_ATR * a, R.HS_NECK_SHARE * headH)) return null;
  if (priorMove(c, s1) !== (top ? 'up' : 'down')) return null;
  const br = firstCloseThrough(c, s2.index, neckAt, top ? 'down' : 'up');
  const failAt = firstCloseThrough(c, s2.index, () => s2.price + sign * T, top ? 'up' : 'down');
  if (failAt != null && (br == null || failAt < br)) return null;
  const at = br ?? c.n - 1;
  const entry = neckAt(at);
  const stop = neckAt(s2.index) + sign * R.NECKLINE_STOP_SHARE * Math.abs(s2.price - neckAt(s2.index));
  const lv = levelSet(top ? 'short' : 'long', entry, stop, entry - sign * headH, br);
  const state = lv ? settle(c, lv, T) : 'open';
  if (state === 'over') return null;
  const done = state === 'finished';
  if (!shownInTime(c, done, br ?? s2.index, s2.index)) return null;
  const end = br ?? c.n - 1;
  return {
    kind: top ? 'head_shoulders' : 'inverse_head_shoulders', dir: top ? 'bearish' : 'bullish', variant: null, finished: done,
    start: s1.index, end, path: [pt(s1), pt(n1), pt(hd), pt(n2), pt(s2), ...(br != null ? [closeAt(c, br)] : [])], turns: w.map((p) => p.index),
    lines: [{ role: 'neckline', a: { index: n1.index, price: neckAt(n1.index) }, b: { index: end, price: neckAt(end) } }],
    levels: lv && !done ? [lv] : [], touches: 5, size: end - s1.index, fit: 0, strength: c.strength,
  };
}

/* ── the two-line shapes ───────────────────────────────────────────────────── */

function twoLineAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  const first = w[0], last = w[w.length - 1];
  const span = last.index - first.index;
  if (span < R.MIN_SPAN || span > c.maxSpan) return null;
  const highs = w.filter((p) => p.kind === 'high'), lows = w.filter((p) => p.kind === 'low');
  if (highs.length + lows.length < R.MIN_TURNS || highs.length < 2 || lows.length < 2) return null;
  if (Math.max(highs.length, lows.length) < R.MIN_ON_ONE_LINE) return null;
  const up = fitLine(highs.map(pt)), lo = fitLine(lows.map(pt));
  if (!up || !lo) return null;
  const U = (i: number) => lineValueAt(up, i), L = (i: number) => lineValueAt(lo, i);
  const a = atrAt(c, last.index);
  if (!fin(a)) return null;
  const w0 = U(first.index) - L(first.index), w1 = U(last.index) - L(last.index);
  if (!(w0 > 0) || !(w1 > 0)) return null;
  const H = Math.max(w0, w1);
  const T = R.TOUCH_ATR * a;
  /* every turning point on its line, and no candle closing outside the lines between the first and the last (no line runs through candles) */
  const band = Math.max(T, R.LINE_TOUCH_SHARE * H);
  const onU = highs.filter((p) => Math.abs(p.price - U(p.index)) <= band), onL = lows.filter((p) => Math.abs(p.price - L(p.index)) <= band);
  const touchU = onU.length, touchL = onL.length;
  if (touchU + touchL < R.MIN_TURNS || Math.max(touchU, touchL) < R.MIN_ON_ONE_LINE) return null;
  /* the first leg is the move before, not the shape: each line needs two touches after the first turning point */
  if (onU.filter((p) => p !== first).length < 2 || onL.filter((p) => p !== first).length < 2) return null;
  if (highs.some((p) => p.price - U(p.index) > R.TURN_OUTSIDE_ATR * a) || lows.some((p) => L(p.index) - p.price > R.TURN_OUTSIDE_ATR * a)) return null;
  const legs = w.slice(1).map((p, i) => Math.abs(p.price - w[i].price));
  if (legs.length < 2 || legs[0] > R.FIRST_LEG_MAX * Math.max(...legs.slice(1))) return null;
  for (let i = first.index; i <= last.index; i++) {
    const cl = c.candles[i].close;
    if (cl > U(i) + T || cl < L(i) - T) return null;
  }
  const du = U(last.index) - U(first.index), dl = L(last.index) - L(first.index);
  const flat = (d: number) => Math.abs(d) < Math.min(R.FLAT_ATR * a, R.FLAT_SHARE * H);
  const parallel = Math.abs(w1 - w0) <= R.PARALLEL_MAX * w0;
  const prior = priorMoveInto(c, first, L(first.index), U(first.index));
  const pl = pole(c, first);
  const short = span <= R.SHORT_SHAPE_MAX;

  let kind: PatternKind | null = null;
  let dir: FoundPattern['dir'] = 'neutral';
  let variant: FoundPattern['variant'] = null;
  if (parallel) {
    if (flat(du) && flat(dl)) {
      if (Math.min(w0, w1) < R.RANGE_MIN_HEIGHT_ATR * a) return null;   // a noise band, not a range (RANGE_MIN_HEIGHT_ATR)
      if (prior) { kind = 'rectangle'; dir = prior === 'up' ? 'bullish' : 'bearish'; } else kind = 'horizontal_channel';
    }
    else if (du > 0 && dl > 0 && !flat(du) && !flat(dl)) { if (short && pl === 'down') { kind = 'flag'; dir = 'bearish'; } else kind = 'ascending_channel'; }
    else if (du < 0 && dl < 0 && !flat(du) && !flat(dl)) { if (short && pl === 'up') { kind = 'flag'; dir = 'bullish'; } else kind = 'descending_channel'; }
  } else if (w1 <= R.TRIANGLE_END_MAX * w0) {
    if (flat(du) && dl > 0 && !flat(dl)) kind = 'ascending_triangle';
    else if (flat(dl) && du < 0 && !flat(du)) kind = 'descending_triangle';
    else if (du < 0 && dl > 0 && !flat(du) && !flat(dl)) { if (short && pl) { kind = 'pennant'; dir = pl === 'up' ? 'bullish' : 'bearish'; } else kind = 'symmetrical_triangle'; }
    else if (du > 0 && dl > 0 && !flat(du) && !flat(dl)) kind = 'rising_wedge';
    else if (du < 0 && dl < 0 && !flat(du) && !flat(dl)) kind = 'falling_wedge';
  } else if (w1 <= R.WEDGE_END_MAX * w0) {
    if (du > 0 && dl > 0 && !flat(du) && !flat(dl)) kind = 'rising_wedge';
    else if (du < 0 && dl < 0 && !flat(du) && !flat(dl)) kind = 'falling_wedge';
  }
  if (!kind) return null;
  if (kind === 'rising_wedge') { dir = 'bearish'; variant = prior === 'up' ? 'reversal' : prior === 'down' ? 'continuation' : null; }
  if (kind === 'falling_wedge') { dir = 'bullish'; variant = prior === 'down' ? 'reversal' : prior === 'up' ? 'continuation' : null; }

  /* levels: picture 2's shapes; the channels of picture 1 have none */
  const levels: PatternLevels[] = [];
  let br: number | null = null;
  let done = false;
  const triangle = kind === 'ascending_triangle' || kind === 'descending_triangle' || kind === 'symmetrical_triangle';
  const noLevels = kind === 'horizontal_channel' || kind === 'ascending_channel' || kind === 'descending_channel';
  if (noLevels) {
    /* over when a candle closes more than FAILED_ATR outside the lines after the last turning point */
    for (let i = last.index + 1; i < c.n; i++) {
      const cl = c.candles[i].close;
      if (cl > U(i) + R.FAILED_ATR * a || cl < L(i) - R.FAILED_ATR * a) return null;
    }
  } else if (triangle) {
    const bu = firstCloseThrough(c, last.index, U, 'up'), bd = firstCloseThrough(c, last.index, L, 'down');
    const side = bu != null && (bd == null || bu < bd) ? { i: bu, d: 'long' as const } : bd != null ? { i: bd, d: 'short' as const } : null;
    if (side) {
      br = side.i;
      const e = side.d === 'long' ? U(br) : L(br);
      const lv = levelSet(side.d, e, null, side.d === 'long' ? e + H : e - H, br);
      const state = lv ? settle(c, lv, T) : 'open';
      if (state === 'over') return null;
      done = state === 'finished';
      if (lv && !done) levels.push(lv);
    } else {
      const eu = U(c.n - 1), ed = L(c.n - 1);
      const l1 = levelSet('long', eu, null, eu + H, null), l2 = levelSet('short', ed, null, ed - H, null);
      if (l1) levels.push(l1);
      if (l2) levels.push(l2);
    }
  } else {
    /* one direction: wedges by their kind, rectangles, pennants and flags by the move before them */
    const long = dir === 'bullish';
    const entryLine = long ? U : L, stopLine = long ? L : U;
    br = firstCloseThrough(c, last.index, entryLine, long ? 'up' : 'down');
    /* a close past the stop side before any break: the shape failed */
    const failAt = firstCloseThrough(c, last.index, (i) => stopLine(i) + (long ? -T : T), long ? 'down' : 'up');
    if (failAt != null && (br == null || failAt < br)) return null;
    const at = br ?? c.n - 1;
    const e = entryLine(at), s = stopLine(at) + (long ? -T : T);
    const lv = levelSet(long ? 'long' : 'short', e, s, long ? e + H : e - H, br);
    const state = lv ? settle(c, lv, T) : 'open';
    if (state === 'over') return null;
    done = state === 'finished';
    if (lv && !done) levels.push(lv);
  }
  if (!shownInTime(c, done, br ?? last.index, last.index)) return null;
  const end = br ?? c.n - 1;
  const firstU = Math.min(...onU.map((p) => p.index)), firstL = Math.min(...onL.map((p) => p.index));
  const r2s = [up.r2, lo.r2].filter(fin);
  return {
    kind, dir, variant, finished: done, start: first.index, end,
    path: [...w.map(pt), ...(br != null ? [closeAt(c, br)] : [])], turns: w.map((p) => p.index),
    lines: [
      { role: 'upper', a: { index: firstU, price: U(firstU) }, b: { index: end, price: U(end) } },
      { role: 'lower', a: { index: firstL, price: L(firstL) }, b: { index: end, price: L(end) } },
    ],
    levels, touches: touchU + touchL, size: end - first.index, fit: r2s.length ? r2s.reduce((x, y) => x + y, 0) / r2s.length : 0, strength: c.strength,
  };
}

/* ── the trend shapes of picture 1 (no levels) ─────────────────────────────── */

/** No one giant leg: the longest step between turning points is at most TREND_LEG_RATIO times the shortest. */
function evenLegs(w: SwingPivot[]): boolean {
  const legs = w.slice(1).map((p, i) => Math.abs(p.price - w[i].price));
  const mn = Math.min(...legs);
  return mn > 0 && Math.max(...legs) <= R.TREND_LEG_RATIO * mn;
}

function trendAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  if (w.length !== R.TREND_POINTS) return null;
  const span = w[w.length - 1].index - w[0].index;
  if (span < R.MIN_SPAN || span > c.maxSpan) return null;
  const hs = w.filter((p) => p.kind === 'high'), ls = w.filter((p) => p.kind === 'low');
  if (hs.length !== 3 || ls.length !== 3) return null;
  const rising = (xs: SwingPivot[]) => xs.every((p, i) => i === 0 || p.price > xs[i - 1].price);
  const falling = (xs: SwingPivot[]) => xs.every((p, i) => i === 0 || p.price < xs[i - 1].price);
  const bull = rising(hs) && rising(ls), bear = falling(hs) && falling(ls);
  if (!bull && !bear) return null;
  if (!evenLegs(w)) return null;
  const last = w[w.length - 1];
  /* still running: no later close beyond the last turning point of the other kind (the last low for a rising trend) */
  const guard = bull ? ls[2].price : hs[2].price;
  for (let i = last.index + 1; i < c.n; i++) if (bull ? c.candles[i].close < guard : c.candles[i].close > guard) return null;
  if (!recent(c, last.index)) return null;
  return {
    kind: 'trend_continuation', dir: bull ? 'bullish' : 'bearish', variant: null, finished: false, start: w[0].index, end: last.index,
    path: w.map(pt), turns: w.map((p) => p.index), lines: [], levels: [], touches: R.TREND_POINTS, size: last.index - w[0].index, fit: 0, strength: c.strength,
  };
}

function trendChangeAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  /* at least TREND_CHANGE_STEPS higher highs and higher lows, then a lower high, then a close below the last higher low (mirrored) */
  const need = 2 * (R.TREND_CHANGE_STEPS + 1) + 2;   // the rising (falling) run, the last low (high) and the lower high (higher low)
  if (w.length !== need) return null;
  const span = w[w.length - 1].index - w[0].index;
  if (span < R.MIN_SPAN || span > c.maxSpan) return null;
  const lastTurn = w[w.length - 1];
  const up = lastTurn.kind === 'high';   // ends on a lower high: a change during an uptrend
  const run = w.slice(0, -1);
  const hs = run.filter((p) => p.kind === 'high'), ls = run.filter((p) => p.kind === 'low');
  const inc = (xs: SwingPivot[]) => xs.every((p, i) => i === 0 || p.price > xs[i - 1].price);
  const dec = (xs: SwingPivot[]) => xs.every((p, i) => i === 0 || p.price < xs[i - 1].price);
  if (up ? !(inc(hs) && inc(ls)) : !(dec(hs) && dec(ls))) return null;
  if (hs.length < R.TREND_CHANGE_STEPS + 1 || ls.length < R.TREND_CHANGE_STEPS + 1) return null;
  const lastHigh = hs[hs.length - 1], lastLow = ls[ls.length - 1];
  if (up ? !(lastTurn.price < lastHigh.price) : !(lastTurn.price > lastLow.price)) return null;
  if (!evenLegs(w)) return null;
  const level = up ? lastLow.price : lastHigh.price;
  const br = firstCloseThrough(c, lastTurn.index, () => level, up ? 'down' : 'up');
  if (br == null || !recent(c, br)) return null;
  return {
    kind: up ? 'trend_change_up' : 'trend_change_down', dir: up ? 'bearish' : 'bullish', variant: null, finished: false, start: w[0].index, end: br,
    path: [...w.map(pt), closeAt(c, br)], turns: w.map((p) => p.index), lines: [], levels: [], touches: w.length, size: br - w[0].index, fit: 0, strength: c.strength,
  };
}

/* ── the read ──────────────────────────────────────────────────────────────── */

const overlapShare = (a: FoundPattern, b: FoundPattern) => {
  const inter = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  return inter <= 0 ? 0 : inter / Math.max(1, a.end - a.start);
};
/** The same turning point in both (the break close does not count). */
const sharePoint = (a: FoundPattern, b: FoundPattern) => a.turns.some((i) => b.turns.includes(i));
/** The touches a shape needs to be named at all: a trend change always has 8 and a double top 3, so raw touches would always rank the trend first. */
function touchesNeeded(kind: PatternKind): number {
  if (kind === 'double_top' || kind === 'double_bottom') return 3;
  if (kind === 'head_shoulders' || kind === 'inverse_head_shoulders') return 5;
  if (kind === 'trend_continuation') return R.TREND_POINTS;
  if (kind === 'trend_line' || kind === 'horizontal_level') return R.LINE_MIN_TOUCHES;
  if (kind === 'trend_change_up' || kind === 'trend_change_down') return 2 * (R.TREND_CHANGE_STEPS + 1) + 2;
  return R.MIN_TURNS;
}
/** Touches above what the shape needs: the first rank key, and the "equal touches" of pick. */
const extraTouches = (p: FoundPattern) => p.touches - touchesNeeded(p.kind);

/** Every shape the rules find, before the limit (findPatterns picks from these; the measurement reads them all). */
export function findAllPatterns(candles: readonly StructureCandle[], timeframe: string): PatternRead {
  const n = candles.length;
  if (n < (R.MIN_CANDLES[timeframe] ?? 100)) return { patterns: [], tooFew: true };
  const atr = atrArr(candles.map((k) => ({ time: k.timestamp, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume ?? 0 })) as OHLCV[], R.PATTERN_ATR_PERIOD);
  const strengths = timeframe === '1w' || timeframe === '1M' ? R.PIVOT_STRENGTHS_LONG : R.PIVOT_STRENGTHS_SHORT;
  const found: FoundPattern[] = [];
  strengths.forEach((strength, si) => {
    const piv = alternatingPivots(candles, strength);
    const c: Ctx = { candles, n, atr, strength, maxSpan: si === 0 ? R.MAX_SPAN_SMALL : R.MAX_SPAN_LARGE };
    const oldest = n - 1 - Math.max(R.RECENT_CANDLES, R.FINISHED_WITHIN) - c.maxSpan;
    for (let j = piv.length - 1; j >= 0 && piv[j].index >= oldest; j--) {
      const win = (k: number) => (j - k + 1 >= 0 ? piv.slice(j - k + 1, j + 1) : null);
      const w3 = win(3); if (w3) { const p = doubleAt(c, w3); if (p) found.push(p); }
      const w5 = win(5); if (w5) { const p = headShouldersAt(c, w5); if (p) found.push(p); }
      const w6 = win(R.TREND_POINTS); if (w6) { const p = trendAt(c, w6); if (p) found.push(p); }
      const w8 = win(2 * (R.TREND_CHANGE_STEPS + 1) + 2); if (w8) { const p = trendChangeAt(c, w8); if (p) found.push(p); }
      for (let k = R.MIN_TURNS; k <= 12; k++) { const w = win(k); if (!w) break; const p = twoLineAt(c, w); if (p) found.push(p); }
    }
  });
  return { patterns: found, tooFew: false };
}

/* ── trend lines and horizontal levels ──────────────────────────────────────── */

/** One line through the highs (`upper`) or the lows (`lower`) at one swing size: at least LINE_MIN_TOUCHES turning points within T of it, no
 *  close more than T through it between its first and last touch, the last touch within RECENT_CANDLES of the last candle. Flat by the flat rule
 *  (it moves less than FLAT_ATR over its touches) makes it a horizontal level, drawn at the mean of its touches. */
function linesAt(c: Ctx, piv: readonly SwingPivot[], side: 'upper' | 'lower'): FoundPattern[] {
  const want = side === 'upper' ? 'high' : 'low';
  const lastOk = c.n - 1 - R.RECENT_CANDLES;
  const ps = piv.filter((p) => p.kind === want && p.index >= lastOk - c.maxSpan);
  const out: FoundPattern[] = [];
  /* T at each candle's own ATR: on a weekly chart today's ATR is many times the ATR of two years ago. */
  const T = (i: number) => R.TOUCH_ATR * atrAt(c, i);
  const through = (i: number, v: number) => (side === 'upper' ? c.candles[i].close > v + T(i) : c.candles[i].close < v - T(i));
  /* The touches of a candidate line, or null when a close crosses it by more than T between its first and last touch. */
  const touchesOf = (at: (i: number) => number, first: number): SwingPivot[] | null => {
    const ts = ps.filter((p) => p.index >= first && fin(T(p.index)) && Math.abs(p.price - at(p.index)) <= T(p.index));
    if (ts.length < R.LINE_MIN_TOUCHES) return null;
    for (let i = ts[0].index; i <= ts[ts.length - 1].index; i++) if (!fin(T(i)) || through(i, at(i))) return null;
    return ts;
  };
  for (let a = 0; a < ps.length; a++) {
    for (let b = a + 1; b < ps.length; b++) {
      const pa = ps[a], pb = ps[b];
      if (pb.index - pa.index < 2) continue;
      const slope = (pb.price - pa.price) / (pb.index - pa.index);
      const pair = (i: number) => pa.price + slope * (i - pa.index);
      let ts = touchesOf(pair, pa.index);
      if (!ts) continue;
      const last = ts[ts.length - 1];
      if (last.index < lastOk) continue;
      const span = last.index - ts[0].index;
      if (span < R.MIN_SPAN || span > c.maxSpan) continue;
      /* Refit through all its touches; kept only when the refit still has every touch and no close through it. */
      let at = pair;
      const f = fitLine(ts.map((p) => ({ index: p.index, price: p.price })));
      if (f) { const g = (i: number) => lineValueAt(f, i); const t2 = touchesOf(g, ts[0].index); if (t2 && t2.length >= ts.length) { at = g; ts = t2; } }
      const a0 = atrAt(c, ts[ts.length - 1].index);
      const flat = Math.abs(at(ts[ts.length - 1].index) - at(ts[0].index)) < R.FLAT_ATR * a0;
      if (flat) {
        const mean = ts.reduce((x, p) => x + p.price, 0) / ts.length;
        const t3 = touchesOf(() => mean, ts[0].index);
        if (!t3) continue;
        at = () => mean; ts = t3;
      }
      const first = ts[0], lastT = ts[ts.length - 1];
      const br = firstCloseThrough(c, lastT.index, (i) => at(i) + (side === 'upper' ? 1 : -1) * T(i), side === 'upper' ? 'up' : 'down');
      const end = br ?? c.n - 1;
      out.push({
        kind: flat ? 'horizontal_level' : 'trend_line', dir: 'neutral', variant: null, finished: false, start: first.index, end,
        path: [], turns: ts.map((p) => p.index),
        lines: [{ role: side, a: { index: first.index, price: at(first.index) }, b: { index: end, price: at(end) } }],
        levels: [], touches: ts.length, size: lastT.index - first.index, fit: f?.r2 ?? 0, strength: c.strength,
      });
    }
  }
  return out;
}

/** Two lines are the same line when they share two touches, or when one lies within T of the other at both of its ends. */
function sameLine(c: Ctx, a: FoundPattern, b: FoundPattern): boolean {
  if (a.turns.filter((i) => b.turns.includes(i)).length >= 2) return true;
  const T = R.TOUCH_ATR * atrAt(c, c.n - 1);
  const la = a.lines[0];
  return b.lines.some((lb) => {
    const at = (s: PatternSegment, i: number) => s.a.price + (s.b.price - s.a.price) * (s.b.index === s.a.index ? 0 : (i - s.a.index) / (s.b.index - s.a.index));
    const lo = Math.max(la.a.index, lb.a.index), hi = Math.min(la.b.index, lb.b.index);
    return hi > lo && Math.abs(at(la, lo) - at(lb, lo)) <= T && Math.abs(at(la, hi) - at(lb, hi)) <= T;
  });
}

/** TWINS (row 367): two lines of the same side that stay within TWIN_LINE_ATR of each other over what the chart shows of both, from the later start
 *  to the last candle (the lines are straight, so the largest gap is at one of those two ends), or that cross there within TWIN_CROSS_ATR. They
 *  read as one line, twice in the list. */
function twinLine(c: Ctx, a: FoundPattern, b: FoundPattern): boolean {
  const la = a.lines[0], lb = b.lines[0];
  if (!la || !lb || la.role !== lb.role || a.kind !== b.kind) return false;
  const at = (s: PatternSegment, i: number) => s.a.price + (s.b.price - s.a.price) * (s.b.index === s.a.index ? 0 : (i - s.a.index) / (s.b.index - s.a.index));
  const lo = Math.max(la.a.index, lb.a.index), hi = c.n - 1;
  if (hi <= lo) return false;
  const atr = atrAt(c, c.n - 1);
  const g0 = at(la, lo) - at(lb, lo), g1 = at(la, hi) - at(lb, hi), wide = Math.max(Math.abs(g0), Math.abs(g1));
  return wide <= R.TWIN_LINE_ATR * atr || (g0 * g1 <= 0 && wide <= R.TWIN_CROSS_ATR * atr);
}

/** Trend lines and levels that fill the places `shown` leaves under MAX_SHAPES: ranked by touches, then the latest last touch, then span; none
 *  the same line as a shown shape's line or as a kept line. */
export function findLines(candles: readonly StructureCandle[], timeframe: string, shown: readonly FoundPattern[] = []): FoundPattern[] {
  const room = R.MAX_SHAPES - shown.length;
  if (room <= 0 || candles.length < (R.MIN_CANDLES[timeframe] ?? 100)) return [];
  const n = candles.length;
  const atr = atrArr(candles.map((k) => ({ time: k.timestamp, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume ?? 0 })) as OHLCV[], R.PATTERN_ATR_PERIOD);
  const strengths = timeframe === '1w' || timeframe === '1M' ? R.PIVOT_STRENGTHS_LONG : R.PIVOT_STRENGTHS_SHORT;
  const found: FoundPattern[] = [];
  /* T and ATR are read at the last candle, which is the same at every swing size. */
  const c0: Ctx = { candles, n, atr, strength: strengths[0], maxSpan: R.MAX_SPAN_SMALL };
  strengths.forEach((strength, si) => {
    const c: Ctx = { candles, n, atr, strength, maxSpan: si === 0 ? R.MAX_SPAN_SMALL : R.MAX_SPAN_LARGE };
    const piv = findSwingPivots(candles, strength, strength);
    const all = [...piv.highs, ...piv.lows].sort((a, b) => a.index - b.index);
    found.push(...linesAt(c, all, 'upper'), ...linesAt(c, all, 'lower'));
  });
  const ranked = found.sort((a, b) => b.touches - a.touches || b.turns[b.turns.length - 1] - a.turns[a.turns.length - 1] || b.size - a.size || b.fit - a.fit);
  const kept: FoundPattern[] = [];
  for (const l of ranked) {
    if (kept.length >= room) break;
    if (shown.some((s) => s.lines.length ? sameLine(c0, l, s) : l.turns.filter((i) => s.turns.includes(i)).length >= 2)) continue;
    if (kept.some((k) => sameLine(c0, l, k) || (twinLine(c0, l, k) && k.touches < 0))) continue;   // ranked by touches first, so the kept one has the more
    kept.push(l);
  }
  return kept;
}

/** Picks from ranked shapes: no more than `max`, none overlapping a kept one by more than OVERLAP_MAX or sharing a turning point with it; on such a
 *  clash at equal touches above need the more specific name replaces the kept one. */
function pick(ranked: FoundPattern[], max: number, kept: FoundPattern[] = []): FoundPattern[] {
  const out: FoundPattern[] = [];
  for (const p of ranked) {
    const pool = [...kept, ...out];
    const clash = pool.find((k) => overlapShare(p, k) > R.OVERLAP_MAX || overlapShare(k, p) > R.OVERLAP_MAX || sharePoint(p, k));
    if (clash) {
      const i = out.indexOf(clash);
      if (i >= 0 && extraTouches(p) === extraTouches(clash) && (R.SPECIFICITY[p.kind] ?? 0) > (R.SPECIFICITY[clash.kind] ?? 0)
        && !out.some((k, ki) => ki !== i && (overlapShare(p, k) > R.OVERLAP_MAX || overlapShare(k, p) > R.OVERLAP_MAX || sharePoint(p, k)))) out[i] = p;
      continue;
    }
    if (out.length < max) out.push(p);
  }
  return out;
}

/** The shapes to draw: current ones ranked by touches above need, then specificity, then size, then fit, at most MAX_SHAPES; when fewer than MIN_CURRENT, up to FINISHED_MAX
 *  finished ones beside them. Levels stay on the highest ranked current shape that has them, and on no other. */
export function findPatterns(candles: readonly StructureCandle[], timeframe: string): PatternRead {
  const all = findAllPatterns(candles, timeframe);
  if (all.tooFew) return all;
  const rank = (xs: FoundPattern[]) => [...xs].sort((a, b) => extraTouches(b) - extraTouches(a)
    || (R.SPECIFICITY[b.kind] ?? 0) - (R.SPECIFICITY[a.kind] ?? 0) || b.size - a.size || b.fit - a.fit);
  const current = pick(rank(all.patterns.filter((p) => !p.finished)), R.MAX_SHAPES);
  const finishedShown = current.length < R.MIN_CURRENT ? pick(rank(all.patterns.filter((p) => p.finished)), R.FINISHED_MAX, current) : [];
  let levelsGiven = false;
  const withLevels = current.map((p) => {
    if (p.levels.length && !levelsGiven) { levelsGiven = true; return p; }
    return p.levels.length ? { ...p, levels: [] } : p;
  });
  const shapes = [...withLevels, ...finishedShown];
  return { patterns: [...shapes, ...findLines(candles, timeframe, shapes)], tooFew: false };
}
