/* QA, row 359 (Draw Structure, the finder): lib/chartPatterns.ts findPatterns / findAllPatterns on DRAWN candles. Cases from Dev's list (.work/row359-qa-cases.md), sections A, E and F so far.
 * The controls are drawn here with Dev's candle maker: ONE LCG path, close then high then low per candle, 0.4 % wiggle and wicks, a 3 % hump over 100 candles of history, 4h timestamps.
 *   A  one drawn control per pattern: findPatterns names it (kind, and direction / variant where the pattern has one): 20 controls, the waypoints are Dev's
 *   A+ a drawn head and shoulders whose right half is also a trend change shows the head and shoulders
 *   A- CONTROL: quiet history names nothing (PM 1 Jan: a flat channel or rectangle needs at least 2 ATR of height; turns green with the head that has the rule)
 *   A-edge a flat band of 1.8 ATR is not named, one of 2.3 ATR is
 *   E1 at most 3 current shapes (MAX_SHAPES) on any control
 *   E2 no two shown shapes share a turning point
 *   T1 one candle fewer than MIN_CANDLES (every timeframe) is tooFew with no shapes; at MIN_CANDLES it is read
 *   L1 every level set: long is stop < entry < target, short is stop > entry > target, a null stop only on a triangle, every number above zero (on every drawn control and on the 120 random walks of F)
 *   L2 levels on at most one shown shape, and never on a finished one
 *   L3 the drawn double top: entry on the neckline, target one height below it, stop above it
 *   F  the random-walk control, a MEASUREMENT with no threshold: shapes per chart on 40 seeded random walks per timeframe is printed ("[DS359F] ...")
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findPatterns, type FoundPattern } from '../lib/chartPatterns.ts';
import { MIN_CANDLES, MAX_SHAPES } from '../lib/chartPatternRules.ts';

/* Dev's candle maker (.work/row359-controls/synth.mts), so the controls are the same candles Dev drew: ONE LCG for the whole path (close, then high, then low per candle), a 3 % hump over the 100 candles of history, the shape from index 100 */
const lcg = (seed: number) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); };
const H4 = 4 * 3_600_000; const T0 = 1_700_000_000_000;
type C = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };
function pathCandles(way: Array<[number, number]>, seed = 7, wig = 0.004): C[] {
  const r = lcg(seed); const out: C[] = []; let prev = way[0][1];
  for (let s = 0; s < way.length - 1; s++) {
    const [i0, p0] = way[s], [i1, p1] = way[s + 1];
    for (let i = i0; i < i1; i++) {
      const base = p0 + (p1 - p0) * ((i - i0 + 1) / (i1 - i0)); const close = base * (1 + (r() - 0.5) * wig); const open = prev;
      const hi = Math.max(open, close) * (1 + r() * wig), lo = Math.min(open, close) * (1 - r() * wig);
      out.push({ timestamp: T0 + out.length * H4, open, high: hi, low: lo, close, volume: 1 }); prev = close;
    }
  }
  return out;
}
/** 100 candles of history near `start` (a 3 % hump), then the shape's waypoints (index counted after the history). */
const draw = (start: number, waypoints: Array<[number, number]>, seed = 7): C[] => pathCandles([[0, start], [50, start * 1.03], [100, start], ...waypoints.map(([i, p]) => [100 + i, p] as [number, number])], seed);
const kinds = (c: C[], tf = '4h') => findPatterns(c, tf).patterns;
const has = (ps: FoundPattern[], kind: string, extra: Partial<Pick<FoundPattern, 'dir' | 'variant'>> = {}) => ps.some((p) => p.kind === kind && (extra.dir == null || p.dir === extra.dir) && (extra.variant == null || p.variant === extra.variant));
const list = (ps: FoundPattern[]) => ps.map((p) => `${p.kind}/${p.dir}${p.variant ? '/' + p.variant : ''}/${p.touches}t`).join(', ') || 'nothing';

const CONTROLS: Array<{ id: string; kind: string; extra?: Partial<Pick<FoundPattern, 'dir' | 'variant'>>; start: number; pts: Array<[number, number]> }> = [
  { id: 'double_top', kind: 'double_top', start: 100, pts: [[30, 150], [45, 132], [60, 150], [72, 133], [76, 128]] },
  { id: 'double_bottom', kind: 'double_bottom', start: 150, pts: [[30, 100], [45, 118], [60, 100], [72, 117], [76, 122]] },
  { id: 'head_shoulders', kind: 'head_shoulders', start: 100, pts: [[30, 140], [42, 128], [55, 152], [68, 128], [80, 140], [92, 127], [95, 124]] },
  { id: 'inverse_head_shoulders', kind: 'inverse_head_shoulders', start: 160, pts: [[30, 120], [42, 132], [55, 108], [68, 132], [80, 120], [92, 133], [95, 136]] },
  { id: 'ascending_triangle', kind: 'ascending_triangle', start: 100, pts: [[10, 120], [20, 105], [30, 120], [40, 110], [50, 120], [58, 114], [64, 120], [68, 117]] },
  { id: 'descending_triangle', kind: 'descending_triangle', start: 140, pts: [[10, 120], [20, 135], [30, 120], [40, 130], [50, 120], [58, 126], [64, 120], [68, 123]] },
  { id: 'symmetrical_triangle', kind: 'symmetrical_triangle', start: 100, pts: [[10, 140], [20, 110], [30, 135], [40, 116], [50, 130], [58, 121], [64, 126], [68, 123]] },
  { id: 'rectangle_bullish', kind: 'rectangle', extra: { dir: 'bullish' }, start: 100, pts: [[20, 140], [30, 125], [40, 140], [50, 125], [60, 140], [70, 125], [78, 138]] },
  { id: 'rectangle_bearish', kind: 'rectangle', extra: { dir: 'bearish' }, start: 170, pts: [[20, 130], [30, 145], [40, 130], [50, 145], [60, 130], [70, 145], [78, 132]] },
  { id: 'rising_wedge', kind: 'rising_wedge', extra: { variant: 'reversal' }, start: 100, pts: [[20, 130], [30, 120], [40, 138], [50, 130], [60, 144], [70, 139], [78, 148], [82, 145]] },
  { id: 'falling_wedge', kind: 'falling_wedge', extra: { variant: 'reversal' }, start: 150, pts: [[20, 120], [30, 130], [40, 112], [50, 120], [60, 106], [70, 111], [78, 102], [82, 105]] },
  { id: 'ascending_channel', kind: 'ascending_channel', start: 100, pts: [[10, 110], [20, 104], [30, 118], [40, 112], [50, 126], [60, 120], [70, 134], [76, 130]] },
  { id: 'descending_channel', kind: 'descending_channel', start: 140, pts: [[10, 130], [20, 136], [30, 122], [40, 128], [50, 114], [60, 120], [70, 106], [76, 110]] },
  { id: 'pennant_bullish', kind: 'pennant', extra: { dir: 'bullish' }, start: 100, pts: [[6, 130], [11, 121], [16, 128], [21, 123.5], [25, 126.5], [28, 125]] },
  { id: 'flag_bullish', kind: 'flag', extra: { dir: 'bullish' }, start: 100, pts: [[6, 130], [10, 124], [14, 128], [18, 122], [22, 126], [26, 120.5], [28, 122]] },
  { id: 'trend_continuation_bullish', kind: 'trend_continuation', extra: { dir: 'bullish' }, start: 100, pts: [[10, 106], [18, 103], [28, 112], [36, 108], [46, 126], [54, 119], [62, 150], [66, 146]] },
  { id: 'trend_change_up', kind: 'trend_change_up', start: 100, pts: [[8, 110], [14, 104], [22, 118], [30, 111], [38, 126], [46, 118], [54, 134], [62, 124], [70, 130], [78, 118]] },
  { id: 'trend_change_down', kind: 'trend_change_down', start: 160, pts: [[8, 150], [14, 156], [22, 142], [30, 149], [38, 134], [46, 142], [54, 126], [62, 136], [70, 130], [78, 142]] },
  { id: 'horizontal_channel', kind: 'horizontal_channel', start: 106, pts: [[15, 108], [30, 100], [45, 108], [60, 100], [75, 108], [90, 100], [100, 106]] },
];
for (const c of CONTROLS) test(`A. a drawn ${c.id} is named`, () => {
  const ps = kinds(draw(c.start, c.pts));
  console.log(`[DS359A] ${c.id}: ${list(ps)}`);
  assert.ok(has(ps, c.kind, c.extra), `the drawn ${c.id} was not named; the finder named: ${list(ps)}`);
});

test('A+. a head and shoulders whose right half is also a trend change shows the head and shoulders', () => {
  const ps = kinds(draw(100, [[5, 116], [11, 108], [18, 126], [24, 116], [32, 140], [42, 126], [55, 152], [68, 128], [80, 140], [92, 125], [95, 122]]));
  console.log(`[DS359A] hs_over_trend_change: ${list(ps)}`);
  assert.ok(has(ps, 'head_shoulders'), `the head and shoulders is not shown; the finder named: ${list(ps)}`);
});

test('A-. CONTROL: quiet history names nothing', () => {
  const ps = kinds(pathCandles([[0, 100], [160, 100]]));   /* flat: 160 candles at one price with the 0.4 % wiggle and wicks (the 3 % hump of the lead-in is a real descending channel and is named as one) */
  assert.deepEqual(ps, [], `quiet candles were named: ${list(ps)}`);
});

/** ATR of the last 14 candles (Wilder), to size a band in ATRs. */
const atr14 = (c: C[]) => { let a = 0; for (let i = 1; i < c.length; i++) { const tr = Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close)); a = i <= 14 ? a + tr / 14 : (a * 13 + tr) / 14; } return a; };
/** The band's height as its touches stand: mean high of the three peak candles minus mean low of the three trough candles (the wicks are in it, as the finder's lines are fitted through the swing highs and lows). */
const bandHeight = (c: C[]) => { const peak = [115, 145, 175], trough = [130, 160, 190]; const win = (i: number) => c.slice(i - 3, i + 4); const hi = peak.map((i) => Math.max(...win(i).map((x) => x.high))), lo = trough.map((i) => Math.min(...win(i).map((x) => x.low))); return hi.reduce((s, v) => s + v, 0) / 3 - lo.reduce((s, v) => s + v, 0) / 3; };
/** A flat band of drawn height 1 (price 100 to 101) whose noise is tuned until its TOUCHED height is k ATRs of its own candles: the finder's rule is about the band against the average candle, so the band stays put and the candles change (bisection on the wiggle). */
const bandAt = (wig: number) => pathCandles([[0, 100.5], [100, 100.5], [115, 101], [130, 100], [145, 101], [160, 100], [175, 101], [190, 100], [200, 100.5]], 7, wig);
function band(k: number) {
  let lo = 0.0003, hi = 0.05;
  for (let it = 0; it < 40; it++) { const mid = (lo + hi) / 2; const c = bandAt(mid); const ratio = bandHeight(c) / atr14(c); if (ratio > k) lo = mid; else hi = mid; }
  const wig = (lo + hi) / 2; const c = bandAt(wig); return { candles: c, wig, atr: atr14(c), touched: bandHeight(c), h: 1 };
}
test('A-edge. a flat band of 1.8 ATR is not named (horizontal channel or rectangle), one of 2.3 ATR is', () => {
  const low = band(1.8), high = band(2.3);
  const nameLow = kinds(low.candles).filter((p) => p.kind === 'horizontal_channel' || p.kind === 'rectangle'), nameHigh = kinds(high.candles).filter((p) => p.kind === 'horizontal_channel' || p.kind === 'rectangle');
  console.log(`[DS359A] band 1.8 ATR: wiggle ${low.wig.toFixed(4)}, touched height ${low.touched.toFixed(2)}, ATR ${low.atr.toFixed(3)}, named ${list(nameLow)}; band 2.3 ATR: wiggle ${high.wig.toFixed(4)}, touched height ${high.touched.toFixed(2)}, ATR ${high.atr.toFixed(3)}, named ${list(nameHigh)}`);
  assert.equal(nameLow.length, 0, `a flat band of 1.8 ATR was named: ${list(nameLow)}`);
  assert.ok(nameHigh.length > 0, 'a flat band of 2.3 ATR was not named');
});

test('A-note. NOTE (no assertion): what the finder names on QA\'s first drawing (a flat history) of the two controls Dev\'s history was needed for', () => {
  const flat = (start: number, pts: Array<[number, number]>) => pathCandles([[0, start], [100, start], ...pts.map(([i, p]) => [100 + i, p] as [number, number])]);
  for (const id of ['pennant_bullish', 'trend_continuation_bullish']) { const c = CONTROLS.find((x) => x.id === id)!; console.log(`[DS359A] note, flat history, ${id}: ${list(kinds(flat(c.start, c.pts)))}`); }
  assert.ok(true);
});

test('E1 E2. at most MAX_SHAPES shapes, none sharing a turning point', () => {
  assert.equal(MAX_SHAPES, 3);
  for (const c of CONTROLS) {
    const ps = kinds(draw(c.start, c.pts)); const current = ps.filter((p) => !p.finished);
    assert.ok(current.length <= MAX_SHAPES, `${c.id}: ${current.length} current shapes shown`);
    const seen = new Map<number, string>();
    for (const p of ps) for (const t of p.turns) { const other = seen.get(t); assert.ok(other === undefined, `${c.id}: turning point ${t} is shared by ${other} and ${p.kind}`); seen.set(t, p.kind); }
  }
});

test('T1. one candle fewer than MIN_CANDLES is too few, at MIN_CANDLES it is read', () => {
  for (const tf of ['1h', '2h', '4h', '1d', '1w', '1M']) {
    const n = MIN_CANDLES[tf]; assert.ok(n > 0, `${tf} has a minimum`);
    const mk = (len: number) => draw(100, [[Math.max(1, len - 100), 100]], 3).slice(0, len);
    const few = findPatterns(mk(n - 1), tf), enough = findPatterns(mk(n), tf);
    assert.equal(few.tooFew, true, `${tf}: ${n - 1} candles are read`); assert.deepEqual(few.patterns, [], `${tf}: shapes from too few candles`);
    assert.equal(enough.tooFew, false, `${tf}: ${n} candles are called too few`);
  }
});

const TRIANGLES = new Set(['ascending_triangle', 'descending_triangle', 'symmetrical_triangle']);
const levelProblems = (p: FoundPattern): string[] => {
  const out: string[] = [];
  for (const lv of p.levels) {
    const nums = [lv.entry, lv.target, ...(lv.stop == null ? [] : [lv.stop])];
    if (!nums.every((n) => Number.isFinite(n) && n > 0)) out.push(`${p.kind}: a level number is not above zero (${nums.join(', ')})`);
    if (lv.stop == null && !TRIANGLES.has(p.kind)) out.push(`${p.kind}: no stop on a shape that is not a triangle`);
    if (lv.dir === 'long') { if (!(lv.target > lv.entry)) out.push(`${p.kind}: long with target ${lv.target} not above entry ${lv.entry}`); if (lv.stop != null && !(lv.stop < lv.entry)) out.push(`${p.kind}: long with stop ${lv.stop} not below entry ${lv.entry}`); }
    else { if (!(lv.target < lv.entry)) out.push(`${p.kind}: short with target ${lv.target} not below entry ${lv.entry}`); if (lv.stop != null && !(lv.stop > lv.entry)) out.push(`${p.kind}: short with stop ${lv.stop} not above entry ${lv.entry}`); }
  }
  return out;
};
const setProblems = (ps: FoundPattern[]): string[] => {
  const out: string[] = []; const withLevels = ps.filter((p) => p.levels.length > 0);
  if (withLevels.length > 1) out.push(`levels on ${withLevels.length} shapes (${withLevels.map((p) => p.kind).join(', ')})`);
  for (const p of ps) if (p.finished && p.levels.length > 0) out.push(`${p.kind} is finished and carries levels`);
  return out;
};
test('L1 L2. on every drawn control the levels are ordered, above zero, on at most one current shape', () => {
  let sets = 0;
  for (const c of CONTROLS) { const ps = kinds(draw(c.start, c.pts)); const bad = [...ps.flatMap(levelProblems), ...setProblems(ps)]; sets += ps.reduce((n, p) => n + p.levels.length, 0); assert.deepEqual(bad, [], `${c.id}: ${bad.join('; ')}`); }
  assert.ok(sets > 0, 'CONTROL: no drawn control produced a level set, so L1 and L2 looked at nothing');
});

test('L3. the drawn double top: entry on the neckline, target one height below it, stop above it', () => {
  const c = CONTROLS.find((x) => x.id === 'double_top')!; const ps = kinds(draw(c.start, c.pts)); const p = ps.find((x) => x.kind === 'double_top');
  assert.ok(p, 'the double top was not found'); assert.equal(p.levels.length, 1, 'a double top has one level set'); const lv = p.levels[0];
  const neck = p.lines[0].a.price; const top = Math.max(...p.path.map((q) => q.price)); const height = top - neck;
  console.log(`[DS359L] double_top: neckline ${neck.toFixed(2)}, top ${top.toFixed(2)}, entry ${lv.entry.toFixed(2)}, stop ${lv.stop?.toFixed(2)}, target ${lv.target.toFixed(2)}`);
  assert.equal(lv.dir, 'short'); assert.ok(Math.abs(lv.entry - neck) <= neck * 0.01, `entry ${lv.entry} is not on the neckline ${neck}`);
  assert.ok(Math.abs(lv.target - (neck - height)) <= Math.max(neck * 0.01, height * 0.05), `target ${lv.target} is not one height (${height.toFixed(2)}) below the neckline ${neck}`);
  assert.ok(lv.stop != null && lv.stop > lv.entry, `stop ${lv.stop} is not above the entry ${lv.entry}`);
});

test('F. the random-walk control: shapes per chart on 40 seeded walks per timeframe (a measurement, no threshold)', () => {
  for (const tf of ['4h', '1d', '1w']) {
    let total = 0, charts = 0; const byKind = new Map<string, number>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = lcg(seed); const n = tf === '1w' ? 200 : 500; const vol = tf === '4h' ? 0.012 : tf === '1d' ? 0.03 : 0.07; let p = 100; const c: C[] = [];
      const gauss = () => { let u = 0, v = 0; while (u === 0) u = r(); while (v === 0) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
      for (let i = 0; i < n; i++) { const o = p; p = o * Math.exp(vol * gauss()); c.push({ timestamp: T0 + i * H4, open: o, close: p, high: Math.max(o, p) * (1 + Math.abs(vol * 0.5 * gauss())), low: Math.min(o, p) * (1 - Math.abs(vol * 0.5 * gauss())), volume: 1 }); }
      const all = findPatterns(c, tf).patterns; const bad = [...all.flatMap(levelProblems), ...setProblems(all)]; assert.deepEqual(bad, [], `random walk ${seed} ${tf}: ${bad.join('; ')}`);
      const ps = all.filter((x) => !x.finished); total += ps.length; charts++; for (const x of ps) byKind.set(x.kind, (byKind.get(x.kind) ?? 0) + 1);
    }
    console.log(`[DS359F] ${tf}: ${(total / charts).toFixed(2)} current shapes per random chart over ${charts} charts; by kind ${JSON.stringify([...byKind])}`);
    assert.ok(Number.isFinite(total / charts));
  }
});
