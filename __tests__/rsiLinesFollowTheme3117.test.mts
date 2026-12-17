/* QA: PR #3117 (the RSI overbought and oversold lines follow a theme switch). Read as source: the chart is a canvas library, so the line colour cannot be read from the page here.
 *   T1  the effect that draws the dashed RSI levels reads the colour from the CSS variable when it creates them (resolveCssColor of --txt3), and lists themeInk in its dependencies, so a theme switch draws them again
 *   T2  the levels are removed before they are drawn again (no doubled lines after several switches)
 * WHAT THIS CANNOT PROVE: the drawn colour on screen at each theme (a picture on a deployed build). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SRC = read('components/KLineProChart.tsx');
const START = SRC.indexOf('The overbought / oversold lines, drawn in the RSI pane');
const DEPS = SRC.indexOf('}, [showRsi, chartReady, rsiLen, rsiOb, rsiOs', START);
const BODY = START >= 0 && DEPS > START ? SRC.slice(START, DEPS) : '';
const DEPS_LINE = DEPS > 0 ? (SRC.slice(DEPS, SRC.indexOf('\n', DEPS)).match(/\[([^\]]*)\]/)?.[1] ?? '') : ''; /* the array only, not the comment after it */

test('T0. the RSI level effect is found (a moved or renamed effect fails here, not silently)', () => {
  assert.ok(START >= 0, 'the comment above the RSI levels effect is gone');
  assert.ok(DEPS > START, 'the dependency list of the RSI levels effect is gone');
  assert.ok(BODY.length > 100, 'the effect body is empty');
});

test('T1. the levels read their colour from the theme variable and redraw when the theme changes', () => {
  assert.match(BODY, /color: resolveCssColor\('var\(--txt3\)'\)/, 'the dashed levels no longer read the theme colour when they are created');
  assert.match(DEPS_LINE, /\bthemeInk\b/, 'themeInk is not in the dependency list: a theme switch leaves the old colour on the lines');
});

test('T2. the old levels are removed before new ones are drawn', () => {
  assert.match(BODY, /for \(const id of rsiLineIds\.current\)[^\n]*removeOverlay\(\{ id \}\)/, 'the old levels are not removed first');
  assert.match(BODY, /rsiLineIds\.current = \[\];/, 'the id list is not cleared');
});
