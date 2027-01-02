/* QA (1 Jan): #3781 rows 337 and 338, cut out of the real source and run (no browser).
 *   M1  markBoxesMeet (the pixel test between two mark labels): PM's live case (Sell 28 Dec and Buy 29 Dec, 4 candles apart, 48 px apart in height: no meeting), a real overlap, the edges of both axes (a past mark 40 x 7, a live or forming one 50 x 9, 2 px to spare), a failed pixel conversion (the word stays)
 *   M2  which marks get a word: the newest mark always (the live call, or else the latest past mark); an older mark has as rivals only the NEWER marks, plus the forming mark on the live candle; the older one yields only where markBoxesMeet says the boxes meet
 *   M3  the old "gap to the next mark" is gone from the chart
 *   S1  sideOfStrategy (the top row's Strategy cell): a lines-only strategy on 1W or 1M says "wait" once loaded (never "Loading"), null while it really loads or after an error; every other state as before
 *   S2  the 1W/1M count: which lines are missing and named (EMA 9/20/50/100, MA 200), and how many candles are needed
 * WHAT IT CANNOT PROVE: the picture of the labels (the pictures and the marks spec do that), the chart's own pixel conversion. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import * as MP from '../lib/markPlacement.ts';   /* 1 Jan 2027 (#3800): a mark that meets a newer mark's box moves clear of it; the pure part is lib/markPlacement.ts */

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const stripTypeScriptTypes = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const chartSrc = read('components/KLineProChart.tsx');

/* ---------- M1: markBoxesMeet ---------- */
const mStart = chartSrc.indexOf('type MarkRival ='); const mFn = chartSrc.indexOf('function markBoxesMeet(', mStart); const mWs = chartSrc.indexOf('function markWordSize(', mFn); const mEnd = chartSrc.indexOf('\n}\n', mWs) + 3;   /* markBoxesMeet and, since row 344, the size helper beside it */
assert.ok(mStart > 0 && mFn > mStart && mEnd > mFn, 'CONTROL: the pixel test was not found in the chart file');
const meet = new Function(`${stripTypeScriptTypes(chartSrc.slice(mStart, mEnd))}\nreturn markBoxesMeet;`)() as (chart: unknown, c: { x: number; y: number }, past: boolean, r: { ts: number; value: number; past: boolean }) => boolean;
const chartAt = (q: unknown) => ({ convertToPixel: () => q });
const R = (past: boolean) => ({ ts: 1, value: 1, past });

test('M1. the pixel test: PM\'s live case does not meet, a real overlap does, the edges are exact on both axes, a failed conversion keeps the word', () => {
  const c = { x: 600, y: 300 };
  assert.equal(meet(chartAt({ x: 632, y: 252 }), c, true, R(false)), false, 'Sell 28 Dec and Buy 29 Dec: 4 candles (32 px) apart and 48 px apart in height must both keep their word');
  assert.equal(meet(chartAt({ x: 632, y: 300 }), c, true, R(false)), true, 'CONTROL: the same x at the same height does meet');
  assert.equal(meet(chartAt({ x: 612, y: 303 }), c, true, R(true)), true, 'a real overlap');
  assert.equal(meet(chartAt({ x: 800, y: 300 }), c, true, R(false)), false, 'far to the right');
  assert.equal(meet(chartAt({ x: 400, y: 300 }), c, true, R(false)), false, 'far to the left');
  /* past x past: w 40, h 7, margin 2 */
  assert.equal(meet(chartAt({ x: c.x + 41, y: c.y }), c, true, R(true)), true, 'x edge, inside by 1'); assert.equal(meet(chartAt({ x: c.x + 42, y: c.y }), c, true, R(true)), false, 'x edge, on the margin');
  assert.equal(meet(chartAt({ x: c.x - 41, y: c.y }), c, true, R(true)), true); assert.equal(meet(chartAt({ x: c.x - 42, y: c.y }), c, true, R(true)), false);
  assert.equal(meet(chartAt({ x: c.x, y: c.y - 15 }), c, true, R(true)), true, 'y edge above, inside by 1'); assert.equal(meet(chartAt({ x: c.x, y: c.y - 16 }), c, true, R(true)), false);
  assert.equal(meet(chartAt({ x: c.x, y: c.y + 15 }), c, true, R(true)), true); assert.equal(meet(chartAt({ x: c.x, y: c.y + 16 }), c, true, R(true)), false);
  /* a live or forming mark (50 x 9) against a past one (40 x 7): x from c.x - 52 to c.x + 42, y from c.y - 18 to c.y + 18 */
  assert.equal(meet(chartAt({ x: c.x + 41, y: c.y }), c, false, R(true)), true); assert.equal(meet(chartAt({ x: c.x + 42, y: c.y }), c, false, R(true)), false);
  assert.equal(meet(chartAt({ x: c.x - 51, y: c.y }), c, false, R(true)), true); assert.equal(meet(chartAt({ x: c.x - 52, y: c.y }), c, false, R(true)), false);
  assert.equal(meet(chartAt({ x: c.x, y: c.y - 17 }), c, false, R(true)), true); assert.equal(meet(chartAt({ x: c.x, y: c.y - 18 }), c, false, R(true)), false);
  /* the pixel conversion may answer an array, nothing, or numbers that are not finite: then there is no meeting (the word stays) */
  assert.equal(meet(chartAt([{ x: 612, y: 303 }]), c, true, R(true)), true, 'an array answer is read');
  for (const bad of [undefined, null, {}, { x: NaN, y: 1 }, { x: 1, y: Infinity }, [], 'x']) assert.equal(meet(chartAt(bad), c, true, R(true)), false, `answer ${JSON.stringify(bad)}`);
  assert.equal(meet({}, c, true, R(true)), false, 'a chart without the conversion');
});

/* ---------- M2: which marks get a word ---------- */
const aStart = chartSrc.indexOf('const live = bars.length ? bars[bars.length - 1] : null;'); const aEnd = chartSrc.indexOf('  }, [strategyOverlay, chartReady', aStart);
assert.ok(aStart > 0 && aEnd > aStart, 'CONTROL: the mark assembly was not found in the chart file');
const assemble = new Function('bars', 'idxOf', 'marks', 'strategyFormingShown', 'tl', 'add', 'const markMemos = new WeakMap(); const chart = {};\n' + stripTypeScriptTypes(chartSrc.slice(aStart, aEnd))) as (bars: unknown[], idxOf: Map<number, number>, marks: unknown[], forming: boolean, tl: (k: string) => string, add: (n: string, p: unknown[], e: Record<string, unknown>) => void) => void;
type Out = { ts: number; always: boolean; rivals: Array<{ ts: number; past: boolean }>; past: boolean; dir: string; word: string };
function run(marks: Array<{ ts: number; dir: 'long' | 'short'; past: boolean }>, forming: boolean): Out[] {
  const bars = Array.from({ length: 12 }, (_, i) => ({ timestamp: (i + 1) * 100, close: 100 + i }));   // bars at 100, 200, ... 1200 (the last one is the live candle)
  const idxOf = new Map(bars.map((b, i) => [b.timestamp, i])); const out: Out[] = [];
  assemble(bars, idxOf, marks.filter((m) => idxOf.has(m.ts)), forming, (k) => k, (_n, p, e) => out.push({ ts: (p[0] as { timestamp: number }).timestamp, always: e.always as boolean, rivals: e.rivals as Out['rivals'], past: e.past as boolean, dir: e.dir as string, word: e.word as string }));
  return out;
}
const by = (o: Out[], ts: number) => o.find((x) => x.ts === ts)!;

test('M2. the newest mark always keeps its word; an older one has only newer marks (and the forming one) as rivals', () => {
  /* two past marks, no live call: the newer is the newest (SOL 4h: Buy and Sell of 23 Dec two candles apart: the newer has its word) */
  let o = run([{ ts: 300, dir: 'short', past: true }, { ts: 500, dir: 'long', past: true }], false);
  assert.equal(o.length, 2); assert.equal(by(o, 500).always, true, 'the newer of two past marks keeps its word'); assert.deepEqual(by(o, 500).rivals, []);
  assert.equal(by(o, 300).always, false, 'the older one can yield'); assert.deepEqual(by(o, 300).rivals.map((r) => r.ts), [500], 'its only rival is the newer mark');
  /* the order of the list does not matter */
  o = run([{ ts: 500, dir: 'long', past: true }, { ts: 300, dir: 'short', past: true }], false); assert.equal(by(o, 500).always, true); assert.equal(by(o, 300).always, false);
  /* a live call: it is the newest; every past mark can yield, to the newer ones only */
  o = run([{ ts: 200, dir: 'long', past: true }, { ts: 400, dir: 'short', past: true }, { ts: 600, dir: 'long', past: false }], false);
  assert.equal(by(o, 600).always, true); assert.equal(by(o, 400).always, false); assert.equal(by(o, 200).always, false);
  assert.deepEqual(by(o, 200).rivals.map((r) => r.ts).sort((a, b) => a - b), [400, 600]); assert.deepEqual(by(o, 400).rivals.map((r) => r.ts), [600]);
  /* a single mark has its word, whatever it is */
  assert.equal(run([{ ts: 300, dir: 'long', past: true }], false)[0].always, true); assert.equal(run([{ ts: 300, dir: 'long', past: false }], false)[0].always, true);
  /* the forming mark on the live candle is a rival of every mark that can yield, and never of the newest */
  o = run([{ ts: 300, dir: 'short', past: true }, { ts: 500, dir: 'long', past: true }], true);
  assert.equal(by(o, 500).always, true, 'the newest finished mark keeps its word even with a forming mark'); assert.deepEqual(by(o, 500).rivals, []);
  assert.deepEqual(by(o, 300).rivals.map((r) => r.ts).sort((a, b) => a - b), [500, 1200], 'the older mark has the newer mark and the forming mark (the live candle) as rivals');
  assert.equal(by(o, 300).rivals.find((r) => r.ts === 1200)!.past, false, 'the forming mark is a live-size rival');
  /* the words: Buy for long, Sell for short */
  assert.equal(by(run([{ ts: 300, dir: 'long', past: true }], false), 300).word, 'CHART_EMA_MARK_BUY'); assert.equal(by(run([{ ts: 300, dir: 'short', past: true }], false), 300).word, 'CHART_EMA_MARK_SELL');
});

/** the page's rule for one mark, as the drawing applies it: the newest keeps its word, the others keep it unless a newer mark's box meets theirs (the chart stub puts candle k at x = k * px, all on one height unless 'y' says otherwise) */
function shown(marks: Array<{ ts: number; dir: 'long' | 'short'; past: boolean }>, forming: boolean, px: number, yOf: (ts: number) => number = () => 300): Record<number, boolean> {
  const out = run(marks, forming); const chart = { convertToPixel: (p: { timestamp: number }) => ({ x: (p.timestamp / 100) * px, y: yOf(p.timestamp) }) };
  const res: Record<number, boolean> = {};
  for (const m of out) { const c = { x: (m.ts / 100) * px, y: yOf(m.ts) }; res[m.ts] = m.always === true || !m.rivals.some((r) => meet(chart, c, m.past === true, { ts: r.ts, value: 0, past: r.past })); }
  return res;
}
test('M2b. three marks close together: only the newest has its word; moved apart (the chart dragged or zoomed) the older ones get it back; a forming mark never takes the newest finished mark word', () => {
  const three = [{ ts: 300, dir: 'long' as const, past: true }, { ts: 400, dir: 'short' as const, past: true }, { ts: 500, dir: 'long' as const, past: true }];
  assert.deepEqual(shown(three, false, 4), { 300: false, 400: false, 500: true }, 'all boxes meet: only the newest keeps its word');
  /* zoomed in so that the middle one clears the newest (60 px per candle) but the oldest is still near nobody: all three show */
  assert.deepEqual(shown(three, false, 60), { 300: true, 400: true, 500: true }, 'far apart: every word shows');
  /* the oldest alone is clear of the other two (they stay close together) */
  const spread = [{ ts: 100, dir: 'long' as const, past: true }, { ts: 900, dir: 'short' as const, past: true }, { ts: 1000, dir: 'long' as const, past: true }];
  assert.deepEqual(shown(spread, false, 10), { 100: true, 900: false, 1000: true }, 'the oldest is clear of both and gets its word back; the middle one still yields to the newest');
  /* PM's live case: two marks 4 candles apart and 48 px apart in height keep both words */
  assert.deepEqual(shown([{ ts: 500, dir: 'short', past: true }, { ts: 900, dir: 'long', past: true }], false, 8, (ts) => (ts === 500 ? 300 : 252)), { 500: true, 900: true });
  /* the forming mark sits on the live candle: it takes the word of an older mark it overlaps, never the newest finished mark's */
  const live = [{ ts: 1100, dir: 'long' as const, past: true }, { ts: 900, dir: 'short' as const, past: true }];
  const f = shown(live, true, 8); assert.equal(f[1100], true, 'the newest finished mark keeps its word beside a forming mark on the live candle (it overlaps it)'); assert.equal(f[900], false, 'an older mark that the forming mark overlaps yields');
});

/* ---------- M3: strategyMarkShape (row 344: what a mark draws, one answer; the line names keep off the same box) ---------- */
const shFn = chartSrc.indexOf('function strategyMarkShape('), shEnd = chartSrc.indexOf("/** A strategy mark's point in pane pixels", shFn);   /* 1 Jan 2027 (#3800): the slice now holds strategyMarkShape and its helpers (MARK_REACH_X, paneHeightOf, rivalPixel, markMemoOf, newestOf, sortedByTs, strategyRivalBox, ribbonMarkBox) */
assert.ok(shFn > mFn && shEnd > shFn, 'CONTROL: strategyMarkShape was not found in the chart file');
type Shape = { kind: 'word' | 'arrow'; dy?: number; w?: number; h?: number; tip?: number; half?: number; depth?: number; gap?: number; box: { x: number; y: number; w: number; h: number } };
type MarkData = { past?: boolean; forming?: boolean; word?: string; always?: boolean; rivals?: Array<{ ts: number; value: number; past: boolean }> };
const shapes = new Function('markShiftClear', 'boxesMeet', 'MARK_CLEAR_GAP', `${stripTypeScriptTypes(chartSrc.slice(mStart, mEnd))}\n${stripTypeScriptTypes(chartSrc.slice(shFn, shEnd))}\nreturn { strategyMarkShape, markWordSize };`)(MP.markShiftClear, MP.boxesMeet, MP.MARK_CLEAR_GAP) as { strategyMarkShape: (chart: unknown, c: { x: number; y: number }, d: MarkData) => Shape; markWordSize: (past: boolean) => { w: number; h: number; tip: number } };
const at = (q: unknown) => ({ convertToPixel: () => q });
const C0 = { x: 600, y: 300 };

test('M3. which marks draw their word: the newest always; an older one only where no newer mark\'s box meets it, else the plain arrow; a mark with no word is an arrow', () => {
  const meets = { ts: 1, value: 1, past: false }, apart = { ts: 1, value: 1, past: false };
  const near = at({ x: 612, y: 303 }), far = at({ x: 900, y: 300 });
  for (const past of [true, false]) {
    const tag = past ? 'past' : 'live';
    assert.equal(shapes.strategyMarkShape(near, C0, { past, word: 'Buy', always: true, rivals: [meets] }).kind, 'word', `${tag}: the newest keeps its word even where a rival meets it`);
    /* ROW 383 (2 Jan 2027): an older word that a newer box meets MOVES (at most two word heights) and keeps its word; the plain arrow only comes when moving is not enough (M3d) */
    const mv = shapes.strategyMarkShape(near, C0, { past, word: 'Buy', always: false, rivals: [meets] }); const hMax = 2 * 2 * shapes.markWordSize(past).h;
    assert.equal(mv.kind, 'word', `${tag}: an older word that a newer box meets keeps its word (moved)`);
    assert.ok(mv.dy !== undefined && mv.dy !== 0 && Math.abs(mv.dy) <= hMax, `${tag}: the word moved by ${mv.dy}, which must be a real move of at most ${hMax} px`);
    /* the newer mark is a LIVE one: its drawn word box is 50 x 18 at (612, 303): x 562..612, y 294..312; the word is just clear of it (2 px) on the side its own price lies on (up: its price 300 is above the rival's centre 303): a past word (h 14) ends at 292 so it moves 15, a live word (h 18) ends at 292 so it moves 17 */
    assert.equal(mv.dy, past ? -15 : -17, `${tag}: the word moves up to stand just clear of the newer box`);
    assert.equal(shapes.strategyMarkShape(near, C0, { past, word: 'Buy', always: true, rivals: [meets] }).dy, undefined, `${tag}: the newest never moves`);
    assert.ok(!shapes.strategyMarkShape(near, C0, { past, forming: true, word: 'Buy', always: false, rivals: [meets] }).dy, `${tag}: a forming mark never moves`);
    assert.equal(shapes.strategyMarkShape(far, C0, { past, word: 'Buy', always: false, rivals: [apart] }).kind, 'word', `${tag}: an older mark with its rival apart keeps its word`);
    assert.equal(shapes.strategyMarkShape(far, C0, { past, word: 'Buy', rivals: [] }).kind, 'word', `${tag}: no rival: the word`);
    assert.equal(shapes.strategyMarkShape(far, C0, { past, always: true, rivals: [] }).kind, 'arrow', `${tag}: no word to draw: the arrow`);
  }
  assert.ok(!/gapBars/.test(chartSrc), 'gapBars is still in the chart file');
});

test('M3b. the sizes do not change with the move: a past word is 40 x 14 with a tip of 8, a live word 50 x 18 with a tip of 10; the arrow is 16 / 20 deep, half 5 / 7, gap 8', () => {
  assert.deepEqual(shapes.markWordSize(true), { w: 40, h: 7, tip: 8 }); assert.deepEqual(shapes.markWordSize(false), { w: 50, h: 9, tip: 10 });
  const far = at({ x: 900, y: 300 });
  assert.deepEqual(shapes.strategyMarkShape(far, C0, { past: true, word: 'Buy' }).box, { x: C0.x - 40, y: C0.y - 14 / 2, w: 40, h: 14 }, 'a past word box');
  assert.deepEqual(shapes.strategyMarkShape(far, C0, { past: false, word: 'Buy' }).box, { x: C0.x - 50, y: C0.y - 18 / 2, w: 50, h: 18 }, 'a live word box');
  const pa = shapes.strategyMarkShape(far, C0, { past: true }), la = shapes.strategyMarkShape(far, C0, { past: false });
  assert.deepEqual([pa.half, pa.depth, pa.gap], [5, 16, 8], 'a past arrow'); assert.deepEqual([la.half, la.depth, la.gap], [7, 20, 8], 'a live arrow');
  assert.deepEqual(pa.box, { x: C0.x - 16, y: C0.y - 5, w: 16, h: 10 }); assert.deepEqual(la.box, { x: C0.x - 20, y: C0.y - 7, w: 20, h: 14 });
});

test('M3c. the box the line names keep off is the box that is DRAWN: for the word and for the arrow, past, live and forming, the returned box is the bounds of the figure\'s own lines and polygons', () => {
  const start = chartSrc.indexOf("...base, name: 'strategyMarker',"), cp = chartSrc.indexOf('createPointFigures:', start), end = chartSrc.indexOf('\n          },\n        });', cp);
  assert.ok(start > 0 && cp > start && end > cp, 'CONTROL: the strategyMarker figure was not found');
  const figure = new Function('strategyMarkShape', 'resolveCssColor', 'inkOnFill', 'withAlpha', `${stripTypeScriptTypes('const f = ' + chartSrc.slice(cp + 'createPointFigures:'.length, end + '\n          }'.length) + ';')}\nreturn f;`)(shapes.strategyMarkShape, (v: string) => v, () => '#000', (v: string) => v) as (a: { chart: unknown; overlay: { extendData: Record<string, unknown> }; coordinates: Array<{ x: number; y: number }> }) => Array<{ type: string; attrs: { coordinates?: Array<{ x: number; y: number }> } }>;
  const far = at({ x: 900, y: 300 }), near = at({ x: 612, y: 303 });
  for (const [name, chart, d] of [['past word', far, { dir: 'long', past: true, word: 'Buy' }], ['live word', far, { dir: 'short', word: 'Sell' }], ['forming word', far, { dir: 'long', forming: true, word: 'Buy' }], ['past arrow (no word)', far, { dir: 'long', past: true }], ['live arrow (no word)', far, { dir: 'short' }], ['past arrow (a newer box meets it)', near, { dir: 'long', past: true, word: 'Buy', always: false, rivals: [{ ts: 1, value: 1, past: false }] }], ['live arrow (a newer box meets it)', near, { dir: 'short', word: 'Sell', always: false, rivals: [{ ts: 1, value: 1, past: false }] }]] as const) {
    const figs = figure({ chart, overlay: { extendData: d as unknown as Record<string, unknown> }, coordinates: [C0] }).filter((f) => f.type === 'line' || f.type === 'polygon');
    assert.ok(figs.length >= 2, `CONTROL: ${name}: no line and polygon were drawn`);
    const pts = figs.flatMap((f) => f.attrs.coordinates ?? []); const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x)), y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
    assert.deepEqual(shapes.strategyMarkShape(chart, C0, d as unknown as MarkData).box, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, `${name}: the box the names keep off is not the drawn mark`);
  }
});

/* ---------- S1: the top row ---------- */

/* ---------- M3d / M3e / M3f (row 383, 2 Jan 2027): THE WORD MOVES BEFORE IT IS DROPPED; row 382: a moved ARROW sits on the chart's own ground ---------- */
const atBy = (m: Record<number, { x: number; y: number }>) => ({ convertToPixel: (p: { timestamp: number }) => m[p.timestamp] });
const stack = (n: number) => atBy({ 1: { x: 612, y: 290 }, 2: { x: 612, y: 310 }, 3: { x: 612, y: 330 } }) as unknown;   /* live words 50 x 18: y 281..299, 301..319, 321..339, each exactly 2 px clear of the next */
const riv = (ts: number) => ({ ts, value: 1, past: false });
test('M3d. a word moves while the move is at most two word heights, else it is the arrow: one, two and three newer boxes stacked just apart', () => {
  /* newer live boxes 50 x 18 at y 281..299, 301..319, 321..339 (each 2 px clear of the next), x 562..612; the word (past, 600,300) is 293..307 */
  const one = shapes.strategyMarkShape(stack(1), C0, { past: true, word: 'Buy', always: false, rivals: [riv(1)] });
  assert.equal(one.kind, 'word', 'one newer box: the word moves'); assert.equal(one.dy, 8, 'one newer box (281..299): down to 301, a move of 8');
  const two = shapes.strategyMarkShape(stack(2), C0, { past: true, word: 'Buy', always: false, rivals: [riv(1), riv(2)] });
  assert.equal(two.kind, 'word', 'two newer boxes: the word still moves'); assert.equal(two.dy, 28, 'two newer boxes: down to 321, a move of 28: exactly two word heights, still a word');
  const three = shapes.strategyMarkShape(stack(3), C0, { past: true, word: 'Buy', always: false, rivals: [riv(1), riv(2), riv(3)] });
  assert.equal(three.kind, 'arrow', 'three newer boxes: the move would be 48, over 28 px: the arrow'); assert.ok(Math.abs(three.dy ?? 0) > 0, 'the arrow itself stands clear of the newer boxes (moved)');
  /* a word with no word to draw stays an arrow, as before */
  assert.equal(shapes.strategyMarkShape(stack(1), C0, { past: true, always: false, rivals: [riv(1)] }).kind, 'arrow', 'no word: the arrow');
});
test('M3g. five marks on ten candles at one price (a candle is 16 px): every one is drawn as a word or an arrow, none lies on another, and the newest is not moved', () => {
  const X = (i: number) => 500 + 16 * 2 * i, Y = 300;   /* five marks, two candles apart: ten candles in all; all at one price */
  const pix: Record<number, { x: number; y: number }> = {}; for (let i = 0; i < 5; i++) pix[i + 1] = { x: X(i), y: Y };
  const chart = atBy(pix) as unknown; const marks = [1, 2, 3, 4, 5].map((ts) => ({ ts, value: 1, past: true }));
  const out = marks.map((m, i) => ({ ts: m.ts, shape: shapes.strategyMarkShape(chart, { x: X(i), y: Y }, { past: true, word: i % 2 ? 'Sell' : 'Buy', always: m.ts === 5, rivals: marks.filter((o) => o.ts > m.ts) }) }));
  console.log('[M3g] ' + out.map((o) => o.shape.kind + (o.shape.dy ? '(' + o.shape.dy + ')' : '')).join(', '));
  for (const o of out) assert.ok(o.shape.kind === 'word' || o.shape.kind === 'arrow', 'ts ' + o.ts + ' is drawn');
  assert.equal(out[4].shape.dy, undefined, 'the newest is not moved'); assert.equal(out[4].shape.kind, 'word', 'the newest keeps its word');
  /* what is drawn as a mark: a word's polygon (its box without the short line back to its candle, which may pass a neighbour's edge) or the arrow's box */
  const solid = out.map((o, i) => { const sh = o.shape; const c = { x: X(i), y: Y }; return sh.kind === 'word' ? { x: c.x - sh.w!, y: c.y + (sh.dy ?? 0) - sh.h!, w: sh.w! - sh.tip!, h: 2 * sh.h! } : sh.box; });
  for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) assert.ok(!MP.boxesMeet(solid[i], solid[j], 0), 'marks ' + out[i].ts + ' and ' + out[j].ts + ' lie on each other: ' + JSON.stringify([solid[i], solid[j]]));
});

const figureOf = () => {
  const start = chartSrc.indexOf("...base, name: 'strategyMarker',"), cp = chartSrc.indexOf('createPointFigures:', start), end = chartSrc.indexOf('\n          },\n        });', cp);
  assert.ok(start > 0 && cp > start && end > cp, 'CONTROL: the strategyMarker figure was not found');
  return new Function('strategyMarkShape', 'resolveCssColor', 'inkOnFill', 'withAlpha', `${stripTypeScriptTypes('const f = ' + chartSrc.slice(cp + 'createPointFigures:'.length, end + '\n          }'.length) + ';')}\nreturn f;`)(shapes.strategyMarkShape, (v: string) => v, () => '#000', (v: string) => v) as (a: { chart: unknown; overlay: { extendData: Record<string, unknown> }; coordinates: Array<{ x: number; y: number }> }) => Array<{ type: string; attrs: { coordinates?: Array<{ x: number; y: number }>; x?: number; y?: number; width?: number; height?: number; text?: string }; styles?: { color?: string; style?: string } }>;
};
test('M3e. a moved word is drawn where it was moved to: its line runs from the moved tip back to the candle and price, its polygon and its text stand at the moved height', () => {
  const near = at({ x: 612, y: 303 }); const d = { dir: 'long', past: true, word: 'Buy', always: false, rivals: [{ ts: 1, value: 1, past: false }] };
  const sh = shapes.strategyMarkShape(near, C0, d as unknown as MarkData); assert.equal(sh.kind, 'word'); const dy = sh.dy!; assert.notEqual(dy, 0);
  const figs = figureOf()({ chart: near, overlay: { extendData: d as unknown as Record<string, unknown> }, coordinates: [C0] }); const line = figs.find((x) => x.type === 'line')!, poly = figs.find((x) => x.type === 'polygon')!, text = figs.find((x) => x.type === 'text')!;
  assert.deepEqual(line.attrs.coordinates, [{ x: C0.x - 8, y: C0.y + dy }, { x: C0.x, y: C0.y }], 'the line runs from the moved tip to the candle and its price');
  assert.deepEqual(poly.attrs.coordinates![0], { x: C0.x - 8, y: C0.y + dy }, 'the polygon starts at the moved tip'); assert.equal(text.attrs.y, C0.y + dy, 'the text is at the moved height');
  /* not moved: the figure is as it always was */
  const still = figureOf()({ chart: at({ x: 900, y: 300 }), overlay: { extendData: { dir: 'long', past: true, word: 'Buy' } }, coordinates: [C0] }); assert.deepEqual(still.find((x) => x.type === 'line')!.attrs.coordinates, [{ x: C0.x - 8, y: C0.y }, { x: C0.x, y: C0.y }], 'a word in its own place is unchanged');
});
test('M3f. row 382: a past arrow that was MOVED clear of a newer mark sits on the chart\'s own ground, 1 px around the arrow; an arrow in its own place, a live arrow and a word have none', () => {
  const d = { dir: 'long', past: true, word: 'Buy', always: false, rivals: [riv(1), riv(2), riv(3)] };
  const sh = shapes.strategyMarkShape(stack(3), C0, d as unknown as MarkData); assert.equal(sh.kind, 'arrow'); const dy = sh.dy!; assert.notEqual(dy, 0);
  const figs = figureOf()({ chart: stack(3), overlay: { extendData: d as unknown as Record<string, unknown> }, coordinates: [C0] });
  assert.equal(figs[0].type, 'rect', 'the figures begin with the backing rect'); const half = sh.half!, depth = sh.depth!, gap = sh.gap!;
  assert.deepEqual(figs[0].attrs, { x: C0.x - depth - 1, y: C0.y + dy - half - 1, width: depth - gap + 2, height: 2 * half + 2 }, 'the backing is 1 px around the moved arrow');
  assert.equal(figs[0].styles?.style, 'fill'); assert.equal(figs[0].styles?.color, 'var(--bg)', 'filled with the chart ground colour');
  assert.equal(figs.filter((x) => x.type === 'rect').length, 1, 'exactly one backing');
  const own = figureOf()({ chart: at({ x: 900, y: 300 }), overlay: { extendData: { dir: 'long', past: true } }, coordinates: [C0] }); assert.equal(own.filter((x) => x.type === 'rect').length, 0, 'an arrow in its own place has no backing');
  const live = figureOf()({ chart: stack(3), overlay: { extendData: { dir: 'short', rivals: [riv(1), riv(2), riv(3)] } }, coordinates: [C0] }); assert.equal(live.filter((x) => x.type === 'rect').length, 0, 'a live arrow has no backing');
});
const sStart = read('components/ArenaPhoneControls.tsx').indexOf('export function sideOfStrategy('); const phoneSrc = read('components/ArenaPhoneControls.tsx'); const sEnd = phoneSrc.indexOf('\n}\n', sStart) + 3;
assert.ok(sStart > 0 && sEnd > sStart, 'CONTROL: sideOfStrategy was not found');
const side = new Function(`${stripTypeScriptTypes(phoneSrc.slice(sStart, sEnd).replace('export function', 'function'))}\nreturn sideOfStrategy;`)() as (s: Record<string, unknown>) => string | null;
const lines = { tf: '1w', have: 0, missing: [], need: 0 };

test('S1. the top row: Wait on 1W and 1M once loaded, nothing while loading or after an error, the usual answers otherwise', () => {
  for (const tf of ['1w', '1M']) {
    assert.equal(side({ result: { verdict: 'wait' }, loading: false, error: false, linesOnly: { ...lines, tf } }), 'wait', `${tf}: lines only, loaded`);
    assert.equal(side({ result: { verdict: 'wait' }, loading: false, error: false, linesOnly: { tf, have: 60, missing: [100, 200], need: 201, missingNames: ['EMA 100', 'MA 200'] } }), 'wait', `${tf}: with the count`);
  }
  assert.equal(side({ result: { verdict: 'wait' }, loading: true, error: false, linesOnly: lines }), null, 'while it really loads: no word');
  assert.equal(side({ result: { verdict: 'wait' }, loading: false, error: true, linesOnly: lines }), null, 'after an error: no word');
  assert.equal(side({ result: { verdict: 'buy' }, loading: false, error: false }), 'long'); assert.equal(side({ result: { verdict: 'sell' }, loading: false, error: false }), 'short'); assert.equal(side({ result: { verdict: 'wait' }, loading: false, error: false }), 'wait');
  assert.equal(side({ result: null, loading: false, error: false }), null, 'no result yet'); assert.equal(side({ result: { verdict: 'buy' }, loading: true, error: false }), null); assert.equal(side({ result: { verdict: 'buy' }, loading: false, error: false, unavailable: true }), null); assert.equal(side({ result: { verdict: 'buy' }, loading: false, error: false, unsupportedTf: true }), null);
});

/* ---------- S2: the count on 1W and 1M ---------- */
const hook = read('lib/useStrategySignal.ts'); const h1 = hook.indexOf('const missing = periods.filter('); const h2 = hook.indexOf('\n', hook.indexOf('const missingNames = missing.map(', h1)); const need = /need: (missing\.length \? Math\.max\(\.\.\.missing\) \+ 1 : 0)/.exec(hook.slice(h2, h2 + 400));
assert.ok(h1 > 0 && h2 > h1 && need, 'CONTROL: the count code was not found');
const count = new Function('periods', 'have', 'def', `${stripTypeScriptTypes(hook.slice(h1, h2))}\nreturn { missing, missingNames, need: ${need![1]} };`) as (p: number[], have: number, def: { lineOnlyMa?: number[] }) => { missing: number[]; missingNames: string[]; need: number };

test('S2. the count: a line is missing when it needs more candles than there are; the 200 is named MA; need is the longest missing line plus one', () => {
  const P = [9, 20, 50, 100, 200]; const def = { lineOnlyMa: [200] };
  assert.deepEqual(count(P, 8, def), { missing: [9, 20, 50, 100, 200], missingNames: ['EMA 9', 'EMA 20', 'EMA 50', 'EMA 100', 'MA 200'], need: 201 });
  assert.deepEqual(count(P, 60, def), { missing: [100, 200], missingNames: ['EMA 100', 'MA 200'], need: 201 });
  assert.deepEqual(count(P, 100, def), { missing: [100, 200], missingNames: ['EMA 100', 'MA 200'], need: 201 }, 'with 100 candles the EMA 100 is not drawn either');
  assert.deepEqual(count(P, 101, def), { missing: [200], missingNames: ['MA 200'], need: 201 });
  assert.deepEqual(count(P, 201, def), { missing: [], missingNames: [], need: 0 });
  assert.deepEqual(count([20, 50], 30, {}), { missing: [50], missingNames: ['EMA 50'], need: 51 }, 'a strategy with no MA line names only EMAs');
});
