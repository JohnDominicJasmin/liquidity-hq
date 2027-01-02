/* ROW 392 x THE HEATMAP (Dev's hand-over, 2 Jan 2027): on a coloured tile the price is drawn `plain`: its digits move in the tile's own ink, with no rise or fall colour (a coloured tile would lose its contrast), and under reduced motion a price change draws NO digit box at all.
 *   H1  components/CoinHeatmap.tsx hands `plain` to the tile's LivePrice.
 *   H2  app/globals.css: the `.live-price[data-plain]` digit rules animate the roll only (no tint keyframe), and inside prefers-reduced-motion the plain digit has `animation: none`; the normal digit keeps its colour tint.
 *   H3  components/LivePrice.tsx: a plain price under reduced motion starts no motion (`plain && reducedMotion()` ends the change before a motion is set), and `reducedMotion` reads prefers-reduced-motion.
 * EACH IS RED ON A PLANTED FAULT (the same checks on source copies with one fault each). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const heat = read('components/CoinHeatmap.tsx'); const css = read('app/globals.css'); const price = read('components/LivePrice.tsx');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const heatProblems = (h: string): string[] => (/<LivePrice [^>]*\bplain\b[^>]*\/>/.test(noComments(h)) ? [] : ['the tile price is not given `plain`']);
function cssProblems(c: string): string[] {
  const out: string[] = []; const t = noComments(c);
  const plainRules = [...t.matchAll(/\.live-price\[data-plain\]\s*\.live-price-digit\[data-dir="(up|down)"\]\s*\{([^}]*)\}/g)];
  if (plainRules.length !== 2) out.push(`expected the two plain digit rules (up and down), found ${plainRules.length}`);
  for (const r of plainRules) { if (!/live-price-roll-(up|down)/.test(r[2])) out.push(`the plain ${r[1]} digit does not roll`); if (/tint/.test(r[2])) out.push(`the plain ${r[1]} digit carries the rise or fall colour (tint)`); }
  const normal = [...t.matchAll(/(^|\n)\s*\.live-price-digit\[data-dir="(up|down)"\]\s*\{([^}]*)\}/g)].filter((r) => /roll/.test(r[3])); if (normal.length !== 2 || normal.some((r) => !/tint/.test(r[3]))) out.push('the normal digit lost its colour tint (the control that the tint exists where it should)');
  const reduced = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\n\})/.exec(t.slice(t.indexOf('.live-price-digit'))); if (!reduced || !/\.live-price\[data-plain\]\s*\.live-price-digit\[data-dir\]\s*\{\s*animation\s*:\s*none\s*;?\s*\}/.test(reduced[1])) out.push('under reduced motion the plain digit does not have animation: none');
  return out;
}
function priceProblems(p: string): string[] {
  const out: string[] = []; const t = noComments(p);
  if (!/const reducedMotion = \(\)[^=]*=>[^;]*prefers-reduced-motion: reduce/.test(t) && !/function reducedMotion\(\)[^{]*\{[\s\S]*?prefers-reduced-motion: reduce/.test(t)) out.push('reducedMotion() does not read prefers-reduced-motion');
  const at = t.indexOf('(plain && reducedMotion())'); if (at < 0) return [...out, 'no `plain && reducedMotion()` guard'];
  const before = t.slice(Math.max(0, at - 400), at); const after = t.slice(at, at + 200);
  if (!/\)\s*return;|return;/.test(after)) out.push('the plain and reduced-motion guard does not return before a motion is set'); if (t.indexOf('setMotion({') < at) out.push('a motion is set before the plain and reduced-motion guard');
  void before; return out;
}
test('H1. the tile price is given `plain`', () => { assert.deepEqual(heatProblems(heat), []); const s = heat.replace(/( coin=\{c\}) plain \/>/, '$1 />'); assert.notEqual(s, heat, 'PLANT did not change the source'); assert.ok(heatProblems(s).length > 0, 'the check stayed silent on the plant'); });
test('H2. the plain digit rolls in the tile\'s own ink and has no animation under reduced motion', () => {
  assert.deepEqual(cssProblems(css), []);
  const plants: Array<[string, string]> = [
    ['a tint on the plain up digit', css.replace(/(\.live-price\[data-plain\] \.live-price-digit\[data-dir="up"\] \{ animation: live-price-roll-up 250ms var\(--ease-settle\) both)/, '$1, live-price-tint-up 700ms linear both')],
    ['the plain digit animates under reduced motion', css.replace('.live-price[data-plain] .live-price-digit[data-dir] { animation: none; }', '.live-price[data-plain] .live-price-digit[data-dir] { animation: live-price-tint-up 700ms linear both; }')],
    ['the reduced-motion rule is gone', css.replace('  .live-price[data-plain] .live-price-digit[data-dir] { animation: none; }\n', '')],
  ];
  for (const [n, s] of plants) { assert.notEqual(s, css, `PLANT "${n}" did not change the CSS`); assert.ok(cssProblems(s).length > 0, `the CSS check stayed silent on the plant "${n}"`); }
});
test('H3. a plain price under reduced motion starts no motion', () => {
  assert.deepEqual(priceProblems(price), []);
  const plants: Array<[string, string]> = [['the guard is gone', price.replace(/ \|\| \(plain && reducedMotion\(\)\)/, '')], ['the guard is `plain || reducedMotion()` after the motion is set', price.replace('(plain && reducedMotion())', '(false)')]];
  for (const [n, s] of plants) { assert.notEqual(s, price, `PLANT "${n}" did not change the source`); assert.ok(priceProblems(s).length > 0, `the price check stayed silent on the plant "${n}"`); }
});
