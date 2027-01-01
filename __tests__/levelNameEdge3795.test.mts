/* QA, #3795 (PM, 1 Jan 2027): THE AI READ'S LEVEL NAME NEVER HANGS HALF OFF THE PANE ("Cancels $49,696" was cut in half on BTC 5m). The REAL placement lines of levelLabelLayout are cut out of components/KLineProChart.tsx (from `const GAP` to the end of the two placement passes) and run with the chart's own label height and a stand-in chart that answers the pixel of each level.
 *   E1  a level 5 px under the top edge: its name stands under the line, the whole label (box top to baseline) inside the pane
 *   E2  a level 5 px above the bottom edge: its name stays above the line and the whole label is inside the pane
 *   E3  levels near both edges together, and two close to the top: every label whole inside the pane and at least one label height apart (GAP)
 *   E4  a level with room above keeps the place just above its line (3 px over it): the rule moves nothing else
 *   E5  the strategy's own level names take the same edge rule (source pin of the second site)
 * WHAT THIS CANNOT PROVE: the drawn pixels (the runner spec at 390/768/1280), or the later passes (tags, fixed places) that may still move a label. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (s: string) => string }).stripTypeScriptTypes;
const K = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const h = /const LINE_LABEL_H = (\d+) \+ (\d+);/.exec(K); assert.ok(h, 'CONTROL: LINE_LABEL_H was not found'); const LABEL_H = Number(h![1]) + Number(h![2]);
const a = K.indexOf('const GAP = 15, LO = LINE_LABEL_H + 1, HI = paneH - 4;'); assert.ok(a > 0, 'CONTROL: the placement lines moved');
const endMark = 'const out: Array<{ x: number; base: number; box: PaneBox; hidden?: boolean } | null> = lv.prices.map(() => null);'; const b = K.indexOf(endMark, a); assert.ok(b > a && b - a < 2500, 'CONTROL: the end of the placement passes was not found');
const place = new Function(`${strip(`function place(chart: any, lv: any, paneH: number, LINE_LABEL_H: number) {\n${K.slice(a, b)}\nreturn items;\n}`)}\nreturn place;`)() as (chart: unknown, lv: unknown, paneH: number, LH: number) => Array<{ k: number; y: number; oy: number }>;
const run = (ys: number[], paneH = 400) => place({ convertToPixel: (p: { value: number }) => ({ x: 100, y: p.value }) }, { prices: ys, fromTss: ys.map(() => 0), texts: ys.map(() => 'Cancels $49,696') }, paneH, LABEL_H);
const whole = (baseline: number, paneH: number) => baseline - (LABEL_H - 1) >= 0 && baseline <= paneH;

test('E1. a level 5 px under the top edge: the name stands under its line, whole', () => {
  const [it] = run([5]); assert.ok(whole(it.y, 400), `baseline ${it.y}: the label box top is ${it.y - (LABEL_H - 1)}`); assert.ok(it.y - (LABEL_H - 1) > it.oy, `the name is not wholly under the line (line ${it.oy}, label box top ${it.y - (LABEL_H - 1)})`);
});
test('E2. a level 5 px above the bottom edge: the name stays above the line, whole', () => {
  const [it] = run([395]); assert.ok(whole(it.y, 400), `baseline ${it.y}`); assert.ok(it.y < it.oy, `the name is not above the line (line ${it.oy}, baseline ${it.y})`);
});
test('E3. levels at both edges and two close to the top: every label whole inside the pane and one label height apart', () => {
  for (const ys of [[5, 395], [5, 12], [5, 9, 13, 395]]) {
    const items = run(ys).sort((p, q) => p.y - q.y); for (const it of items) assert.ok(whole(it.y, 400), `${ys.join(',')}: baseline ${it.y} is not whole in the pane`);
    for (let i = 1; i < items.length; i++) assert.ok(items[i].y - items[i - 1].y >= 15, `${ys.join(',')}: two labels ${items[i].y - items[i - 1].y} px apart`);
  }
  assert.throws(() => assert.ok(whole(-1, 400)), 'CONTROL: a baseline above the label height is not whole');
});
test('E4. a level with room above keeps the place just above its line', () => {
  for (const y of [60, 200, 320]) { const [it] = run([y]); assert.equal(it.y, y - 3, `level at ${y}: the name moved`); }
});
test('E5. the strategy\'s own level names take the same edge rule', () => {
  assert.ok(K.includes('let labelBase = c.y - 3 < LINE_LABEL_H + 1 ? Math.min(paneH - 4, c.y + 3 + LINE_LABEL_H - 1) : c.y - 3;'), 'the strategy level names have no edge rule');
});
