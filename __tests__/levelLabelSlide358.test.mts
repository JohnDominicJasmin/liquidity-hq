/* QA, row 358 (PM, 1 Jan; #3789): a level label that stepped off a mark and now lies on the chart's lowest- or highest-price number slides right past it (lib/lineLabelPlacement.ts slidePastNumber; components/KLineProChart.tsx levelLabelLayout and lowMarkBox(chart, W, side)). The real function runs on boxes; the component is cut out (lowMarkBox) and read as text. Label box 72 x 10, the pane 800 wide, TAG_STEP_GAP 2, SLIDE_PAST_NUMBER_PX 4 (written out below).
 *   S1 not on a number: null (the label is left where it is), also with no numbers at all
 *   S2 on the number: x = the number's end + 4, nothing else (same height)
 *   S3 on two numbers: past the later end
 *   S4 the new place meets a mark, label or tag (2 px gap): null; exactly 2 px clear: allowed
 *   S5 the new place meets another number: null
 *   S6 no room in the pane: null; exactly ending at the pane's edge minus 1: allowed
 *   H1 lowMarkBox(chart, W, 'high'): the first highest candle, its text ABOVE the high when the low is drawn below it; 'low' unchanged
 *   H2 price marks off (or high.show false): null for that side only
 *   W1 the component slides only a label that STEPPED, past both numbers, with the marks, fixed places, placed and later labels and tags as blockers, and moves only x
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { slidePastNumber, type PaneBox } from '../lib/lineLabelPlacement.ts';

const box = (x: number, y: number, w: number, h: number): PaneBox => ({ x, y, w, h });
const W = 800;
const LAB = box(133, 313, 72, 10);          /* the label as the picture shows it: on "48,170.00" (x 133, y 319, 40 x 9) */
const NUM = box(133, 319, 40, 9);

test('S1. not on a number: null', () => {
  assert.equal(slidePastNumber(box(300, 313, 72, 10), [NUM], [], W), null);
  assert.equal(slidePastNumber(LAB, [], [], W), null);
  assert.equal(slidePastNumber(box(173, 313, 72, 10), [NUM], [], W), null, 'touching the number\'s edge only is not on it');
});
test('S2. on the number: starts 4 px after its end, nothing else', () => {
  assert.deepEqual(slidePastNumber(LAB, [NUM], [], W), { x: 177 });
});
test('S3. on two numbers: past the later end', () => {
  assert.deepEqual(slidePastNumber(LAB, [NUM, box(180, 315, 30, 9)], [], W), { x: 214 }, 'the second number ends at 210: 214, and the new place (214 to 286) meets neither');
});
test('S4. a blocker at the new place: null; 2 px clear is allowed', () => {
  assert.equal(slidePastNumber(LAB, [NUM], [box(200, 300, 40, 30)], W), null, 'a mark on the new place (177 to 249)');
  assert.equal(slidePastNumber(LAB, [NUM], [box(250, 300, 40, 30)], W), null, 'a mark 1 px from the new place (its end 249, the mark at 250): inside the 2 px gap');
  assert.deepEqual(slidePastNumber(LAB, [NUM], [box(251, 300, 40, 30)], W), { x: 177 }, 'the mark at 251: exactly 2 px clear');
});
test('S5. the new place meets another number: null', () => {
  assert.equal(slidePastNumber(LAB, [NUM, box(240, 315, 30, 9)], [], W), null, 'the label is on the first number only; its new place (177 to 249) meets a second number at 240');
});
test('S6. no room: null; exactly to the edge: allowed', () => {
  assert.equal(slidePastNumber(LAB, [NUM], [], 249), null, 'the new place ends at 249 = the pane width: past the edge minus 1');
  assert.deepEqual(slidePastNumber(LAB, [NUM], [], 250), { x: 177 }, 'the new place ends at 249 = width 250 minus 1');
});

/* ── the real lowMarkBox, cut out of the component ── */
const SRC = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const between = (from: string, to: string): string => { const a = SRC.indexOf(from); assert.ok(a >= 0, `not found: ${from}`); const b = SRC.indexOf(to, a + from.length); assert.ok(b > a, `not found after it: ${to}`); return SRC.slice(a, b); };
const BLOCK = strip(`function __mk() {\n${between('const drawnTexts = new WeakMap', 'const base = { totalStep: 1')}\nreturn { lowMarkBox };\n}`) + '\nreturn __mk();';
const { lowMarkBox } = new Function('textW', 'BOX_GLYPH_H', 'BOX_TEXT_PAD', 'BOX_TEXT_PAD_X', 'fmtPx', 'strategyMarkBoxes', 'srTagBoxesDrawn', BLOCK)((t: string, s: number) => t.length * s / 2, 10, 0, 3, (n: number) => String(n), () => [], () => []) as { lowMarkBox: (chart: unknown, W: number, side?: 'low' | 'high') => PaneBox | null };
/** 40 candles, x = 10 a candle, y = 300 - price; candle `lowAt` holds the lowest low (10), candles in `highAt` the highest high (200), the others low 100 and high 150. */
const chart = (o: { lowAt?: number; highAt?: number[]; priceMark?: unknown } = {}) => {
  const lowAt = o.lowAt ?? 5, highAt = o.highAt ?? [7, 9];
  const list = Array.from({ length: 40 }, (_, i) => ({ high: highAt.includes(i) ? 200 : 150, low: i === lowAt ? 10 : 100 }));
  return {
    getStyles: () => ({ candle: { priceMark: o.priceMark ?? { show: true, high: { show: true, textSize: 12, textOffset: 5 }, low: { show: true, textSize: 12, textOffset: 5 } } } }),
    getDataList: () => list, getVisibleRange: () => ({ realFrom: 0, realTo: 40 }),
    convertToPixel: (p: { dataIndex?: number; value: number }) => ({ x: (p.dataIndex ?? 0) * 10, y: 300 - p.value }),
    getSymbol: () => ({ pricePrecision: 2 }), getThousandsSeparator: () => undefined, getDecimalFold: () => undefined,
  };
};
test('H1. the high number: first highest candle, text above the high; the low unchanged', () => {
  /* high 200 first at candle 7 (x 70, y 100); the low (10) is drawn below it, so the text is ABOVE: tip y 98, text y 93; "200.00" is 36 px at size 12; text x 80 to 116: box x 68 (tip 2 left of the candle) to 116, y 87 to 99 */
  assert.deepEqual(lowMarkBox(chart(), W, 'high'), { x: 68, y: 87, w: 48, h: 12 });
  assert.deepEqual(lowMarkBox(chart({ highAt: [9, 7] }), W, 'high'), { x: 68, y: 87, w: 48, h: 12 }, 'the list order does not matter: the first candle holding the highest high');
  assert.deepEqual(lowMarkBox(chart({ highAt: [9] }), W, 'high'), { x: 88, y: 87, w: 48, h: 12 }, 'a later highest candle moves it');
  /* the low, as before: candle 5 (x 50, y 290), the high drawn above it: text below; "10.00" is 30 px: x 48 to 90, y 291 to 303 */
  assert.deepEqual(lowMarkBox(chart(), W), { x: 48, y: 291, w: 42, h: 12 });
  assert.deepEqual(lowMarkBox(chart(), W, 'low'), { x: 48, y: 291, w: 42, h: 12 });
});
test('H2. price marks off: null for that side only', () => {
  assert.equal(lowMarkBox(chart({ priceMark: { show: false, high: { show: true }, low: { show: true } } }), W, 'high'), null);
  assert.equal(lowMarkBox(chart({ priceMark: { show: true, high: { show: false }, low: { show: true, textSize: 12, textOffset: 5 } } }), W, 'high'), null);
  assert.ok(lowMarkBox(chart({ priceMark: { show: true, high: { show: false }, low: { show: true, textSize: 12, textOffset: 5 } } }), W, 'low'), 'the low is still drawn');
});
test('W1. the component slides only a stepped label, past both numbers, and moves only x', () => {
  const i = SRC.indexOf('const stepped = at.x !== x || at.cy !== cy0;'); assert.ok(i > 0, 'the component no longer tells a stepped label from one that did not step');
  const seg = SRC.slice(i, SRC.indexOf('out[q.k] = { x, base, box: boxAt(x, base, q.k) };', i));
  assert.match(seg, /if \(stepped\) \{\s*const numbers = \[lowMarkBox\(chart, W, 'low'\), lowMarkBox\(chart, W, 'high'\)\]\.filter\(\(b\): b is PaneBox => b !== null\);/, 'the slide is not tied to a stepped label, or does not read both numbers');
  assert.match(seg, /slidePastNumber\(boxAt\(x, base, q\.k\), numbers, \[\.\.\.marks, \.\.\.fixed, \.\.\.placedBoxes, \.\.\.later, \.\.\.drawnTags\], W\)/, 'the blockers are not the marks, fixed places, placed and later labels and the tags');
  assert.match(seg, /if \(past\) x = past\.x;/, 'the slide does not set x');
  assert.doesNotMatch(seg, /base = past|hidden/, 'the slide moves the height or hides the label');
});
