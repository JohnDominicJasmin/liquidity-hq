/* QA, #3647 (row 159): after leaving the chart and coming back, the labels keep apart and show the open coin's currency. The overlays are registered ONCE per page load, so a registered callback must read only the chart klinecharts hands it, the overlay's own extendData, module-level values and the per-chart maps.
 *   Y1 no registered overlay callback (every registerOverlay block) reads chartRef, coinRef or srTagPricesRef
 *   Y2 srTagsOf(chart): a chart gets ITS OWN tag prices, two charts never see each other's, an unknown chart or none gives [] (the real helper, cut out and run)
 *   Y3 the chart is registered in the map when it is created, with the component's own ref object
 *   Y4 the currency prefix travels with the overlay: the S/R tag, the GEX line and the signal marker set px in extendData and their callbacks read it from there
 *   Y5 the S/R and GEX effects re-run when the coin changes, so the prefix is refreshed
 * Each cell is proven by a planted fault (qa plant batch). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const K = readFileSync(new URL('../components/KLineProChart.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');
const regs = [...K.matchAll(/\(kc as any\)\.registerOverlay\(\{/g)].map((m) => m.index!);

test('Y1. no registered overlay callback reads a component ref', () => {
  assert.ok(regs.length >= 12, `CONTROL: found ${regs.length} registerOverlay calls`);
  const end = K.indexOf('// DataLoader', regs[regs.length - 1]); assert.ok(end > regs[regs.length - 1], 'CONTROL: the end of the registration block');
  const block = noComments(K.slice(regs[0], end)); const bad = [...block.matchAll(/\b(chartRef|coinRef|srTagPricesRef)\b/g)].map((m) => m[1]);
  assert.deepEqual(bad, [], 'a registered callback reads a component ref: ' + bad.join(', '));
});

test('Y2. srTagsOf gives each chart its own tag prices', () => {
  const m1 = /(const srTagPricesByChart = [^\n]*)/.exec(K), m2 = /(const srTagsOf = [^\n]*)/.exec(K); assert.ok(m1 && m2, 'CONTROL: srTagsOf not found');   /* 1 Jan 2027 (row 359): other constants now sit between the two declarations, so each is read on its own */
  const m = [null, m1![1] + '\n' + m2![1]] as const;
  const build = new Function(`${strip(m![1])}\nreturn { srTagPricesByChart, srTagsOf };`)() as { srTagPricesByChart: WeakMap<object, { current: number[] }>; srTagsOf: (c: unknown) => number[] };
  const a = {}, b = {}, c = {}; const ra = { current: [1, 2] }, rb = { current: [9] }; build.srTagPricesByChart.set(a, ra); build.srTagPricesByChart.set(b, rb);
  assert.deepEqual(build.srTagsOf(a), [1, 2], 'chart a'); assert.deepEqual(build.srTagsOf(b), [9], 'chart b: never a\'s'); assert.deepEqual(build.srTagsOf(c), [], 'a chart never registered'); assert.deepEqual(build.srTagsOf(null), [], 'no chart'); assert.deepEqual(build.srTagsOf(undefined), []); assert.deepEqual(build.srTagsOf('x'), [], 'not an object');
  ra.current = [5]; assert.deepEqual(build.srTagsOf(a), [5], 'the ref object is read live, so the S/R layer going on or off shows at once');
});

test('Y3. the chart is registered with the component\'s own tag ref when it is created', () => {
  assert.match(K, /const chart = kc\.init\(containerRef\.current\);\n\s*if \(!chart\) return;\n\s*chartRef\.current = chart;\n\s*srTagPricesByChart\.set\(chart, srTagPricesRef\);/);
  assert.equal([...noComments(K).matchAll(/srTagPricesByChart\.set\(/g)].length, 1, 'registered in one place');
});

test('Y4. the prefix travels in extendData and the callbacks read it there', () => {
  const code = noComments(K);
  assert.equal([...code.matchAll(/px: currencyPrefix\(coinRef\.current\)/g)].length, 3, 'the signal marker, the S/R tag and the GEX line each set px where the overlay is created');
  assert.match(K, /const \{ dir, pending, price, hovered, word, px, rivals \} = overlay\.extendData as/, 'the marker reads it (1 Jan 2027, #3800: together with the boxes of the newer marks)'); assert.match(K, /const \{ srType, price, labelYOffset, px \} = overlay\.extendData as/, 'the S/R tag reads it'); assert.match(K, /const \{ gexType, price, labelYOffset, px \} = overlay\.extendData as/, 'the GEX line reads it');
  assert.equal(/currencyPrefix\(coinRef\.current\)/.test(noComments(K.slice(regs[0], K.indexOf('// DataLoader', regs[regs.length - 1])))), false, 'no prefix is computed inside a registered callback');
});

test('Y5. the S/R and GEX effects re-run on a coin change', () => {
  assert.match(K, /\}, \[srLevels, showSR, chartReady, coin\]\);/, 'the S/R tags'); assert.match(K, /\}, \[gexLevels, chartReady, coin\]\);/, 'the GEX lines');
});
