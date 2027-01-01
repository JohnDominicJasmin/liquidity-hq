/* QA, row 350: the strategy box's caption gives way to the chart's lowest-price number (components/KLineProChart.tsx). The block from `const drawnTexts = new WeakMap` up to `const base = { totalStep: 1` is CUT OUT of the component (drawnTexts, textFigureBox, noteDrawnTexts, drawnStrategyTexts,
 * lowMarkBox, gexTagBoxes, CAPTION_ROW, captionPlace) and run over a fake chart, with the seven free names stood in: textW (5 px a character at size 10, 6 at 12, 4.5 at 9), BOX_GLYPH_H 10, BOX_TEXT_PAD 0, BOX_TEXT_PAD_X 3, fmtPx, strategyMarkBoxes, srTagBoxesDrawn.
 * The pane is 400 x 300; the caption is 86 px wide and 10 tall, so its home box is x 6 to 92, y 284 to 294; one row up (14 px) y 270 to 280. The number "10.00" at the candle x 50 is the box x 48 to 90 (42 wide), y 291 to 303; the place right of it starts at 48 + 42 + 6 = 96.
 *   K1 it does not move when the caption's box does not meet the number's whole box: the low far below, the lowest candle in the RIGHT half (the number is written on the other side of its arrow), the marks off
 *   K2 it meets: one row up, (6, 280)
 *   K3 the upper row is taken by each kind (a box label or the status word, a strategy line name, a GEX tag, a Buy or Sell mark, an S/R tag): right of the number, (96, 294)
 *   K4 the right place is taken by each kind that can reach it: back on the upper row
 *   K5 both taken, every pairing: home. PM's case: a past Sell mark right of the number and a tag above keeps (6, 294); and PM's other case: a MAX PAIN tag on the upper row sends it right of the number
 *   K6 price marks off (show false, or low.show false): it never moves
 *   K7 an overlay removed since its last paint (or hidden) no longer blocks; only text figures are noted; noteDrawnTexts hands the figures back unchanged
 *   K8 the right edge: a place must end at W - 4 or sooner (W 186 passes, W 185 does not)
 *   K9 high == low: the number is written above the low, so the upper row meets it and the caption goes right
 *   K10 a GEX line above the pane draws no tag, so it blocks nothing
 *   K11 the wiring: the four strategy overlays note their texts, the box asks captionPlace with its labels and status word, the status word is drawn after the caption at capH - 20
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (from: string, to: string): string => {
  const a = SRC.indexOf(from); assert.ok(a >= 0, `not found: ${from}`); assert.equal(SRC.indexOf(from, a + 1), -1, `found twice: ${from}`);
  const b = SRC.indexOf(to, a + from.length); assert.ok(b > a, `not found after it: ${to}`);
  return SRC.slice(a, b);
};
const scopeOf = (stubs: Record<string, unknown>) => new Proxy(stubs, {
  has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
  get: (t, k) => (typeof k === 'symbol' ? undefined : k in t ? t[k] : () => { throw new Error(`unexpected dependency ${String(k)}`); }),
});
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;

type Box = { x: number; y: number; w: number; h: number };
type Fig = Record<string, unknown>;
interface Api {
  captionPlace: (chart: unknown, text: string, W: number, H: number, others: Box[], px: string) => { x: number; y: number };
  noteDrawnTexts: (draw: (a: { chart: unknown; overlay: { id: unknown } }) => Fig[]) => (a: { chart: unknown; overlay: { id: unknown } }) => Fig[];
  drawnTexts: WeakMap<object, Map<string, Box[]>>;
}
const BLOCK = strip(`function __mk() {\n${between('const drawnTexts = new WeakMap', 'const base = { totalStep: 1')}\nreturn { captionPlace, noteDrawnTexts, drawnTexts };\n}`);
const api = run<() => Api>(`${BLOCK}\nreturn __mk;`, scopeOf({
  textW: (t: string, size: number) => t.length * size / 2, BOX_GLYPH_H: 10, BOX_TEXT_PAD: 0, BOX_TEXT_PAD_X: 3, fmtPx: (n: number) => String(n),
  strategyMarkBoxes: (c: { __marks?: Box[] }) => c.__marks ?? [], srTagBoxesDrawn: (c: { __sr?: Box[] }) => c.__sr ?? [],
}))();

const W = 400, H = 300, CAPTION = 'Strategy caption';   // 16 characters: 80 + 6 wide
type Overlay = { id: unknown; visible?: boolean; points?: Array<{ value: number }>; extendData?: unknown };
interface Opts { liAt?: number; low?: number; flat?: boolean; priceMark?: unknown }
/** A fake chart: candle `liAt` (x = 10 a candle) has the lowest low; 40 candles, the pixel y of a price is 300 - price. */
function world(o: Opts = {}) {
  const liAt = o.liAt ?? 5, low = o.low ?? 10;
  const overlays: Record<string, Overlay[]> = {};
  const list = Array.from({ length: 40 }, (_, i) => ({ high: o.flat ? low : 200, low: i === liAt ? low : o.flat ? low : 100 }));
  const chart = {
    __marks: [] as Box[], __sr: [] as Box[],
    getStyles: () => ({ candle: { priceMark: o.priceMark ?? { show: true, high: { show: true }, low: { show: true, textSize: 12, textOffset: 5 } } } }),
    getDataList: () => list,
    getVisibleRange: () => (o.flat ? { realFrom: liAt, realTo: liAt + 1 } : { realFrom: 0, realTo: 40 }),
    convertToPixel: (p: { dataIndex?: number; value: number }) => ({ x: (p.dataIndex ?? 0) * 10, y: 300 - p.value }),
    getSymbol: () => ({ pricePrecision: 2 }), getThousandsSeparator: () => undefined, getDecimalFold: () => undefined,
    getOverlays: ({ name }: { name: string }) => overlays[name] ?? [],
  };
  /** An overlay of this name painted once with these figures (noteDrawnTexts, as the overlay's createPointFigures does). */
  const paint = (name: string, id: unknown, figs: Fig[]) => { overlays[name] = [...(overlays[name] ?? []).filter((x) => x.id !== id), { id, visible: true }]; return api.noteDrawnTexts(() => figs)({ chart, overlay: { id } }); };
  const gex = (value: number, extra: Partial<Overlay> = {}) => { (overlays.gexLevelLine ??= []).push({ id: `g${value}`, visible: true, points: [{ value }], extendData: { gexType: 'maxpain', price: 100, labelYOffset: 0, px: '$' }, ...extra }); };
  const place = (others: Box[] = [], w = W) => api.captionPlace(chart, CAPTION, w, H, others, '$');
  return { chart, overlays, paint, gex, place };
}
/** A text figure whose box is 10 wide and 10 tall at (x, y): the text "ab" at size 10, no padding, baseline top. */
const textAt = (x: number, y: number): Fig => ({ type: 'text', attrs: { x, y, text: 'ab', align: 'left', baseline: 'top' }, styles: { size: 10 } });
const HOME = { x: 6, y: 294 }, UP = { x: 6, y: 280 }, RIGHT = { x: 96, y: 294 };
const UPPER_BLOCK: Box = { x: 10, y: 272, w: 20, h: 8 };    // meets the upper row (y 270 to 280), not the number, not the right place
const RIGHT_BLOCK: Box = { x: 100, y: 286, w: 20, h: 8 };   // meets the right place (x 96 to 182, y 284 to 294), not the number, not the upper row

test('K1. it stays home when it does not meet the number\'s whole box: low far below, the lowest candle in the right half, marks off', () => {
  assert.deepEqual(world({ low: 4 }).place(), HOME, 'the number is at y 297 to 309, under the caption (y 284 to 294)');
  assert.deepEqual(world({ liAt: 35 }).place(), HOME, 'the lowest candle in the RIGHT half: the number is written on the other side of its arrow (x 310 to 352) and the caption must not move');
  assert.deepEqual(world({ liAt: 5 }).place(), UP, 'control: the same candle in the left half meets the caption');
  assert.deepEqual(world({ low: 40 }).place(), HOME, 'the number higher up the pane (y 261 to 273): not in its way');
});

test('K2. it meets the number: one row up', () => { assert.deepEqual(world().place(), UP); });

const UPPER_KINDS: Array<[string, (w: ReturnType<typeof world>) => Box[]]> = [
  ['a box label or the status word', () => [UPPER_BLOCK]],
  ['a strategy line name', (w) => { w.paint('strategyLevelLine', 'L1', [textAt(10, 272)]); return []; }],
  ['a level label of a zone', (w) => { w.paint('strategyZone', 'Z1', [textAt(10, 272)]); return []; }],
  ['a read band label', (w) => { w.paint('readBand', 'B1', [textAt(10, 272)]); return []; }],
  ['a strategy polyline name', (w) => { w.paint('strategyPolyline', 'P1', [textAt(10, 272)]); return []; }],
  ['a MAX PAIN tag', (w) => { w.gex(19); return []; }],
  ['a Buy or Sell mark', (w) => { w.chart.__marks = [UPPER_BLOCK]; return []; }],
  ['an S/R tag', (w) => { w.chart.__sr = [UPPER_BLOCK]; return []; }],
];
const RIGHT_KINDS: Array<[string, (w: ReturnType<typeof world>) => Box[]]> = [
  ['a box label or the status word', () => [RIGHT_BLOCK]],
  ['a strategy line name', (w) => { w.paint('strategyLevelLine', 'L2', [textAt(100, 285)]); return []; }],
  ['a Buy or Sell mark', (w) => { w.chart.__marks = [RIGHT_BLOCK]; return []; }],
  ['an S/R tag', (w) => { w.chart.__sr = [RIGHT_BLOCK]; return []; }],
];
test('K3. the upper row taken, by each kind: right of the number', () => {
  for (const [name, put] of UPPER_KINDS) { const w = world(); const others = put(w); assert.deepEqual(w.place(others), RIGHT, `${name} on the upper row`); }
  const w = world(); w.gex(19); assert.deepEqual(w.place(), RIGHT, 'PM: a MAX PAIN tag on the upper row sends it right of the number');
});
test('K4. the right place taken, by each kind that can reach it: back on the upper row', () => {
  for (const [name, put] of RIGHT_KINDS) { const w = world(); const others = put(w); assert.deepEqual(w.place(others), UP, `${name} right of the number`); }
});
test('K5. both places taken, every pairing: home; PM\'s case: a past Sell mark right of the number and a tag above', () => {
  for (const [un, up] of UPPER_KINDS) for (const [rn, rp] of RIGHT_KINDS) {
    const w = world(); const a = up(w); const b = rp(w);
    /* the two "others" kinds are one list, the marks and S/R tags are one list each: put both blocks in them */
    const marks = [...w.chart.__marks]; if (un.includes('mark') && rn.includes('mark')) w.chart.__marks = [UPPER_BLOCK, RIGHT_BLOCK]; else w.chart.__marks = marks;
    if (un.includes('S/R') && rn.includes('S/R')) w.chart.__sr = [UPPER_BLOCK, RIGHT_BLOCK];
    assert.deepEqual(w.place([...a, ...b]), HOME, `${un} above and ${rn} right of the number: it stays at (6, 294)`);
  }
  const w = world(); w.chart.__marks = [RIGHT_BLOCK]; w.gex(19);
  assert.deepEqual(w.place(), HOME, 'a past Sell mark right of the number plus a tag above: it stays home');
});

test('K6. price marks off: it never moves', () => {
  assert.deepEqual(world({ priceMark: { show: false, low: { show: true, textSize: 12, textOffset: 5 } } }).place(), HOME, 'candle.priceMark.show false');
  assert.deepEqual(world({ priceMark: { show: true, low: { show: false, textSize: 12, textOffset: 5 } } }).place(), HOME, 'candle.priceMark.low.show false');
  assert.deepEqual(world({ priceMark: { show: true, low: { show: true, textSize: 12, textOffset: 5 } } }).place(), UP, 'control: both on');
});

test('K7. an overlay removed since its last paint no longer blocks; hidden ones do not; only text figures are noted; the figures come back unchanged', () => {
  const w = world(); const figs = [textAt(10, 272)];
  assert.equal(w.paint('strategyLevelLine', 7, figs), figs, 'noteDrawnTexts returns the figures it was given');
  assert.deepEqual(w.place(), RIGHT, 'the line name is on the upper row');
  w.overlays.strategyLevelLine = []; assert.deepEqual(w.place(), UP, 'the overlay was removed: its old box blocks nothing');
  assert.equal(api.drawnTexts.get(w.chart)!.has('7'), false, 'the removed overlay is forgotten, not kept');
  const h = world(); h.paint('strategyLevelLine', 8, figs); h.overlays.strategyLevelLine[0].visible = false; assert.deepEqual(h.place(), UP, 'a hidden overlay blocks nothing');
  const r = world(); r.paint('strategyZone', 9, [{ type: 'rect', attrs: { x: 10, y: 272, width: 20, height: 8 } }, { type: 'line', attrs: { coordinates: [{ x: 10, y: 275 }, { x: 90, y: 275 }] } }]);
  assert.deepEqual(r.place(), UP, 'a rect and a line are not text: they block nothing');
});

test('K8. a place must end at W - 4 or sooner', () => {
  assert.deepEqual(world().place([UPPER_BLOCK], 186), RIGHT, 'W 186: the place ends at 182');
  assert.deepEqual(world().place([UPPER_BLOCK], 185), HOME, 'W 185: the place would end at 182, past 181');
});

test('K9. high == low: the number is written above the low, so the upper row meets it and the caption goes right', () => {
  assert.deepEqual(world({ flat: true }).place(), RIGHT);
  assert.deepEqual(world({ flat: false }).place(), UP, 'control: with a high above the low the number is below it and the upper row is free');
});

test('K10. a GEX line above the pane draws no tag, a hidden one blocks nothing', () => {
  const a = world(); a.gex(400, { extendData: { gexType: 'maxpain', price: 100, labelYOffset: -380, px: '$' } }); assert.deepEqual(a.place(), UP, 'the line is at y -100: no tag (were it drawn, its offset -380 would put it on the upper row, y 264 to 277)');
  const b = world(); b.gex(19, { visible: false }); assert.deepEqual(b.place(), UP, 'a hidden line');
  const c = world(); c.gex(19); assert.deepEqual(c.place(), RIGHT, 'control: the same line shown');
});

test('K11. the wiring in the component', () => {
  const code = SRC;
  for (const [name, reg] of [['strategyLevelLine', "...base, name: 'strategyLevelLine',"], ['strategyZone', "...base, name: 'strategyZone',"], ['readBand', "...base, totalStep: 2, name: 'readBand',"], ['strategyPolyline', "...base, name: 'strategyPolyline',"]]) {
    const at = code.indexOf(reg); assert.ok(at > 0, `${name} is gone`);
    assert.match(code.slice(at, at + 700), /createPointFigures: noteDrawnTexts\(\(\{ chart, overlay, coordinates, bounding \}/, `${name} does not note its texts`);
  }
  assert.match(code, /const cap = captionPlace\(chart, d\.caption, w, capH, \[\.\.\.L\.labels\.map\(lb => lb\.box\), \.\.\.\(statusBox \? \[statusBox\] : \[\]\)\], \(overlay\.extendData as BoxData\)\.px \?\? '\$'\);/, 'the box asks captionPlace with its labels and its status word');
  assert.match(code, /const statusFig = d\.status \? \{ type: 'text', attrs: \{ x: 6, y: capH - 20, text: d\.status,/, 'the status word is at (6, capH - 20)');
  assert.match(code, /type: 'text', attrs: \{ x: cap\.x, y: cap\.y, text: d\.caption, align: 'left', baseline: 'bottom' \}/, 'the caption is drawn at the place captionPlace gave');
  assert.ok(code.indexOf('x: cap.x, y: cap.y') < code.indexOf('out.push(statusFig)'), 'the status word is drawn after the caption, as before');
  assert.doesNotMatch(code, /x: 6, y: \(bounding\?\.height \?\? 300\) - 6/, 'the caption is back at its literal place');
});
