/* DRAW STRUCTURE'S PATTERN FINDER (row 359, owner 1 Jan 2027: "you have to identify more patterns", with his two pictures as the spec).
 *
 * OUR CODE FINDS THE CANDIDATES; the AI later only picks the clearest among them and may not invent points. Every name here is given only when the
 * turning points fulfil that pattern's written rule in lib/chartPatternRules.ts. Built on the swing points, line fit and touch measure that already
 * exist (lib/chartStructures.ts findSwingPivots, fitLine, lineValueAt), the ATR of lib/strategyCore.ts, the stop-too-close rule of
 * lib/strategies/shared.ts and the reached rule of the position box (lib/readOnChart.ts callStatus).
 *
 * Pure: candles in, shapes out. Indices are into the candle array passed in. Trend lines and horizontal levels are not made here; they stay as today.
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
  | 'trend_continuation' | 'trend_change_up' | 'trend_change_down';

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
  start: number;
  end: number;
  /** The swing path through the turning points (pictures 1 and 2). */
  path: PatternPoint[];
  lines: PatternSegment[];
  /** Empty when the picture has none, or when the rules leave them out (stop too close, a target at zero or below). */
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

/** Finished: since its break, a candle reached the target or the stop, by the position box's own rule (callStatus). A set with no stop is judged on
 *  its target only. */
function finished(c: Ctx, lv: PatternLevels): boolean {
  if (lv.breakIndex == null) return false;
  const ts = c.candles[lv.breakIndex].timestamp;
  const bars = c.candles.slice(lv.breakIndex + 1);
  if (lv.stop != null) return callStatus(bars, { ts, dir: lv.dir, entry: lv.entry, stop: lv.stop, target: lv.target, rr: null }) !== 'open';
  return bars.some((b) => (lv.dir === 'long' ? b.high >= lv.target : b.low <= lv.target));
}

const pt = (p: SwingPivot): PatternPoint => ({ index: p.index, price: p.price });
const endPoint = (c: Ctx, at: number): PatternPoint => ({ index: at, price: c.candles[at].close });
const recent = (c: Ctx, at: number) => at >= c.n - 1 - R.RECENT_CANDLES;

/* ── double top / bottom and head and shoulders ───────────────────────────── */

function doubleAt(c: Ctx, w: SwingPivot[]): FoundPattern | null {
  const [p1, mid, p2] = w;
  const top = p1.kind === 'high';
  if (mid.kind === p1.kind || p2.kind !== p1.kind) return null;
  const span = p2.index - p1.index;
  if (span < R.DOUBLE_MIN_GAP || span > c.maxSpan) return null;
  const a = atrAt(c, p2.index);
  if (!fin(a)) return null;
  const extreme = top ? Math.max(p1.price, p2.price) : Math.min(p1.price, p2.price);
  const h = Math.abs(extreme - mid.price);
  if (Math.abs(p1.price - p2.price) > Math.max(R.DOUBLE_EQUAL_ATR * a, R.DOUBLE_EQUAL_SHARE * h)) return null;
  if (Math.min(Math.abs(p1.price - mid.price), Math.abs(p2.price - mid.price)) < R.DOUBLE_DEPTH_ATR * a) return null;
  if (priorMove(c, p1) !== (top ? 'up' : 'down')) return null;
  const neck = mid.price;
  const br = firstCloseThrough(c, p2.index, () => neck, top ? 'down' : 'up');
  const anchor = br ?? p2.index;
  if (!recent(c, anchor)) return null;
  const stop = neck + (top ? 1 : -1) * R.NECKLINE_STOP_SHARE * Math.abs(p2.price - neck);
  /* a close past the last top (bottom) by more than T before the break: the shape failed, as a two-line shape fails past its opposite line */
  const failAt = firstCloseThrough(c, p2.index, () => p2.price + (top ? 1 : -1) * R.TOUCH_ATR * a, top ? 'up' : 'down');
  if (failAt != null && (br == null || failAt < br)) return null;
  const lv = levelSet(top ? 'short' : 'long', neck, stop, top ? neck - h : neck + h, br);
  if (lv && finished(c, lv)) return null;
  const end = br ?? c.n - 1;
  return {
    kind: top ? 'double_top' : 'double_bottom', dir: top ? 'bearish' : 'bullish', variant: null,
    start: p1.index, end, path: [pt(p1), pt(mid), pt(p2), endPoint(c, end)],
    lines: [{ role: 'neckline', a: { index: p1.index, price: neck }, b: { index: end, price: neck } }],
    levels: lv ? [lv] : [], touches: 3, size: end - p1.index, fit: 0, strength: c.strength,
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
  const anchor = br ?? s2.index;
  if (!recent(c, anchor)) return null;
  const at = br ?? c.n - 1;
  const entry = neckAt(at);
  const stop = neckAt(s2.index) + sign * R.NECKLINE_STOP_SHARE * Math.abs(s2.price - neckAt(s2.index));
  const failAt = firstCloseThrough(c, s2.index, () => s2.price + sign * R.TOUCH_ATR * a, top ? 'up' : 'down');
  if (failAt != null && (br == null || failAt < br)) return null;
  const lv = levelSet(top ? 'short' : 'long', entry, stop, entry - sign * headH, br);
  if (lv && finished(c, lv)) return null;
  const end = br ?? c.n - 1;
  return {
    kind: top ? 'head_shoulders' : 'inverse_head_shoulders', dir: top ? 'bearish' : 'bullish', variant: null,
    start: s1.index, end, path: [pt(s1), pt(n1), pt(hd), pt(n2), pt(s2), endPoint(c, end)],
    lines: [{ role: 'neckline', a: { index: s1.index, price: neckAt(s1.index) }, b: { index: end, price: neckAt(end) } }],
    levels: lv ? [lv] : [], touches: 5, size: end - s1.index, fit: 0, strength: c.strength,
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
  const touchU = highs.filter((p) => Math.abs(p.price - U(p.index)) <= band).length;
  const touchL = lows.filter((p) => Math.abs(p.price - L(p.index)) <= band).length;
  if (touchU + touchL < R.MIN_TURNS || touchU < 2 || touchL < 2 || Math.max(touchU, touchL) < R.MIN_ON_ONE_LINE) return null;
  for (let i = first.index; i <= last.index; i++) {
    const cl = c.candles[i].close;
    if (cl > U(i) + T || cl < L(i) - T) return null;
  }
  const du = U(last.index) - U(first.index), dl = L(last.index) - L(first.index);
  const flat = (d: number) => Math.abs(d) < R.FLAT_ATR * a;
  const parallel = Math.abs(w1 - w0) <= R.PARALLEL_MAX * w0;
  const prior = priorMove(c, first);
  const pl = pole(c, first);
  const short = span <= R.SHORT_SHAPE_MAX;

  let kind: PatternKind | null = null;
  let dir: FoundPattern['dir'] = 'neutral';
  let variant: FoundPattern['variant'] = null;
  if (parallel) {
    if (flat(du) && flat(dl)) { if (prior) { kind = 'rectangle'; dir = prior === 'up' ? 'bullish' : 'bearish'; } else kind = 'horizontal_channel'; }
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
  let end = c.n - 1;
  let anchor = last.index;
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
    const br = bu != null && (bd == null || bu < bd) ? { i: bu, d: 'long' as const } : bd != null ? { i: bd, d: 'short' as const } : null;
    if (br) {
      const e = br.d === 'long' ? U(br.i) : L(br.i);
      const lv = levelSet(br.d, e, null, br.d === 'long' ? e + H : e - H, br.i);
      if (lv && finished(c, lv)) return null;
      if (lv) levels.push(lv);
      end = br.i; anchor = br.i;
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
    const br = firstCloseThrough(c, last.index, entryLine, long ? 'up' : 'down');
    /* a close past the stop side before any break: the shape failed */
    const failAt = firstCloseThrough(c, last.index, (i) => stopLine(i) + (long ? -T : T), long ? 'down' : 'up');
    if (failAt != null && (br == null || failAt < br)) return null;
    const at = br ?? c.n - 1;
    const e = entryLine(at), s = stopLine(at) + (long ? -T : T);
    const lv = levelSet(long ? 'long' : 'short', e, s, long ? e + H : e - H, br);
    if (lv && finished(c, lv)) return null;
    if (lv) levels.push(lv);
    if (br != null) { end = br; anchor = br; }
  }
  if (!recent(c, anchor)) return null;
  const r2s = [up.r2, lo.r2].filter(fin);
  return {
    kind, dir, variant, start: first.index, end,
    path: [...w.map(pt), endPoint(c, end)],
    lines: [
      { role: 'upper', a: { index: first.index, price: U(first.index) }, b: { index: end, price: U(end) } },
      { role: 'lower', a: { index: first.index, price: L(first.index) }, b: { index: end, price: L(end) } },
    ],
    levels, touches: touchU + touchL, size: end - first.index, fit: r2s.length ? r2s.reduce((x, y) => x + y, 0) / r2s.length : 0, strength: c.strength,
  };
}

/* ── the trend shapes of picture 1 (no levels) ─────────────────────────────── */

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
  const last = w[w.length - 1];
  /* still running: no later close beyond the last turning point of the other kind (the last low for a rising trend) */
  const guard = bull ? ls[2].price : hs[2].price;
  for (let i = last.index + 1; i < c.n; i++) if (bull ? c.candles[i].close < guard : c.candles[i].close > guard) return null;
  if (!recent(c, last.index)) return null;
  return {
    kind: 'trend_continuation', dir: bull ? 'bullish' : 'bearish', variant: null, start: w[0].index, end: c.n - 1,
    path: [...w.map(pt), endPoint(c, c.n - 1)], lines: [], levels: [], touches: R.TREND_POINTS, size: c.n - 1 - w[0].index, fit: 0, strength: c.strength,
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
  const level = up ? lastLow.price : lastHigh.price;
  const br = firstCloseThrough(c, lastTurn.index, () => level, up ? 'down' : 'up');
  if (br == null || !recent(c, br)) return null;
  return {
    kind: up ? 'trend_change_up' : 'trend_change_down', dir: up ? 'bearish' : 'bullish', variant: null, start: w[0].index, end: br,
    path: [...w.map(pt), endPoint(c, br)], lines: [], levels: [], touches: w.length, size: br - w[0].index, fit: 0, strength: c.strength,
  };
}

/* ── the read ──────────────────────────────────────────────────────────────── */

const overlapShare = (a: FoundPattern, b: FoundPattern) => {
  const inter = Math.min(a.end, b.end) - Math.max(a.start, b.start);
  return inter <= 0 ? 0 : inter / Math.max(1, a.end - a.start);
};

/** Every shape the rules find, before the limit: for the measurement and for the AI's list. */
export function findAllPatterns(candles: readonly StructureCandle[], timeframe: string): PatternRead {
  const n = candles.length;
  if (n < (R.MIN_CANDLES[timeframe] ?? 100)) return { patterns: [], tooFew: true };
  const atr = atrArr(candles.map((k) => ({ time: k.timestamp, open: k.open, high: k.high, low: k.low, close: k.close, volume: k.volume ?? 0 })) as OHLCV[], R.PATTERN_ATR_PERIOD);
  const strengths = timeframe === '1w' || timeframe === '1M' ? R.PIVOT_STRENGTHS_LONG : R.PIVOT_STRENGTHS_SHORT;
  const found: FoundPattern[] = [];
  strengths.forEach((strength, si) => {
    const piv = alternatingPivots(candles, strength);
    const c: Ctx = { candles, n, atr, strength, maxSpan: si === 0 ? R.MAX_SPAN_SMALL : R.MAX_SPAN_LARGE };
    for (let j = piv.length - 1; j >= 0 && piv[j].index >= n - 1 - R.RECENT_CANDLES - c.maxSpan; j--) {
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

/** The shapes to draw: ranked by touches, then size, then fit; overlaps resolved by the more specific name; at most MAX_SHAPES. */
export function findPatterns(candles: readonly StructureCandle[], timeframe: string): PatternRead {
  const all = findAllPatterns(candles, timeframe);
  if (all.tooFew) return all;
  const ranked = [...all.patterns].sort((a, b) => b.touches - a.touches || b.size - a.size || b.fit - a.fit);
  const kept: FoundPattern[] = [];
  for (const p of ranked) {
    const clash = kept.findIndex((k) => overlapShare(p, k) > R.OVERLAP_MAX || overlapShare(k, p) > R.OVERLAP_MAX);
    if (clash >= 0) {
      const k = kept[clash];
      if (p.touches === k.touches && (R.SPECIFICITY[p.kind] ?? 0) > (R.SPECIFICITY[k.kind] ?? 0)) kept[clash] = p;
      continue;
    }
    if (kept.length < R.MAX_SHAPES) kept.push(p);
  }
  return { patterns: kept, tooFew: false };
}
