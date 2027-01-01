/* QA, row 359 (Draw Structure, the finder): lib/chartPatterns.ts findPatterns / findAllPatterns on DRAWN candles. Cases from Dev's list (.work/row359-qa-cases.md), sections A, E and F so far.
 * The controls are drawn here, not recorded: 100 candles of quiet history at the start price, then straight segments between waypoints [index after the history, price] with a seeded 0.4 % wiggle and 0.4 % wicks, 4h timestamps.
 *   A  one drawn control per pattern: findPatterns names it (kind, and direction / variant where the pattern has one): 20 controls, the waypoints are Dev's
 *   A+ a drawn head and shoulders whose right half is also a trend change shows the head and shoulders
 *   A- CONTROL: plain quiet history names nothing
 *   E1 at most 3 current shapes (MAX_SHAPES) on any control
 *   E2 no two shown shapes share a turning point
 *   T1 one candle fewer than MIN_CANDLES (every timeframe) is tooFew with no shapes; at MIN_CANDLES it is read
 *   F  the random-walk control, a MEASUREMENT with no threshold: shapes per chart on 40 seeded random walks per timeframe is printed ("[DS359F] ...")
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { findPatterns, type FoundPattern } from '../lib/chartPatterns.ts';
import { MIN_CANDLES, MAX_SHAPES } from '../lib/chartPatternRules.ts';

const rng = (seed: number) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const H4 = 4 * 3_600_000; const T0 = Date.UTC(2026, 0, 5);
type C = { timestamp: number; open: number; high: number; low: number; close: number };

/** 100 quiet candles at `start`, then straight segments through the waypoints (index counted after the history). */
function draw(start: number, waypoints: Array<[number, number]>, seed = 7, history = 100, tfMs = H4): C[] {
  const r = rng(seed); const path: number[] = [];
  for (let i = 0; i < history; i++) path.push(start);
  let prev: [number, number] = [0, start];
  for (const w of waypoints) { const [i1, p1] = w; for (let i = prev[0] + 1; i <= i1; i++) path.push(prev[1] + (p1 - prev[1]) * ((i - prev[0]) / (i1 - prev[0]))); prev = w; }
  const out: C[] = []; let last = path[0];
  for (let i = 0; i < path.length; i++) {
    const close = path[i] * (1 + (r() - 0.5) * 0.008); const open = last; last = close;
    out.push({ timestamp: T0 + i * tfMs, open, close, high: Math.max(open, close) * (1 + r() * 0.004), low: Math.min(open, close) * (1 - r() * 0.004) });
  }
  return out;
}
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
  const ps = kinds(draw(100, [[60, 100]]));
  assert.deepEqual(ps, [], `quiet candles were named: ${list(ps)}`);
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
    const mk = (len: number) => draw(100, [[Math.max(1, len - 100), 100]], 3, 100, H4).slice(0, len);
    const few = findPatterns(mk(n - 1), tf), enough = findPatterns(mk(n), tf);
    assert.equal(few.tooFew, true, `${tf}: ${n - 1} candles are read`); assert.deepEqual(few.patterns, [], `${tf}: shapes from too few candles`);
    assert.equal(enough.tooFew, false, `${tf}: ${n} candles are called too few`);
  }
});

test('F. the random-walk control: shapes per chart on 40 seeded walks per timeframe (a measurement, no threshold)', () => {
  for (const tf of ['4h', '1d', '1w']) {
    let total = 0, charts = 0; const byKind = new Map<string, number>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = rng(seed * 101); const n = tf === '1w' ? 200 : 500; let p = 100; const c: C[] = [];
      for (let i = 0; i < n; i++) { const o = p; p = o * (1 + (r() - 0.5) * 0.04); c.push({ timestamp: T0 + i * H4, open: o, close: p, high: Math.max(o, p) * (1 + r() * 0.01), low: Math.min(o, p) * (1 - r() * 0.01) }); }
      const ps = findPatterns(c, tf).patterns.filter((x) => !x.finished); total += ps.length; charts++; for (const x of ps) byKind.set(x.kind, (byKind.get(x.kind) ?? 0) + 1);
    }
    console.log(`[DS359F] ${tf}: ${(total / charts).toFixed(2)} current shapes per random chart over ${charts} charts; by kind ${JSON.stringify([...byKind])}`);
    assert.ok(Number.isFinite(total / charts));
  }
});
