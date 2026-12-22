/* QA: PR #3477 (PM 2026-12-22, tracker #3454 line 9): the Layers button is pinned outside the phone strategy swipe row. The runner spec P7 measures it on a built page at 360 / 390 / 430; this pins the source rules so they cannot drift:
 *   L1 the bar holds the strip and the button side by side: `.arena-strat-bar` is a flex row; the strip takes the rest (`flex: 1 1 0; min-width: 0`), scrolls inside itself (overflow-x auto) with a right fade so it reads as scrollable
 *   L2 the markup: the button is a SIBLING of the strip inside `data-testid="arena-strategy-bar"`, not a child of `.arena-strat-row`, and keeps its test id, aria-expanded and click handler
 *   L3 the button is at least 44 x 44 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('app/globals.css'); const tsx = read('components/ArenaPhoneControls.tsx');
const rule = (sel: string) => { const m = css.match(new RegExp(`(^|\\n)${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\{([^}]*)\\}`)); assert.ok(m, `CONTROL: the rule ${sel} was not found`); return m![2]; };

test('L1. the bar holds the strip and the button side by side; the strip scrolls inside itself with a fade', () => {
  const bar = rule('.arena-strat-bar'); assert.match(bar, /display: flex/); assert.match(bar, /width: 100%/); assert.match(bar, /min-width: 0/);
  const row = rule('.arena-strat-row'); assert.match(row, /flex: 1 1 0/, 'the strip takes the rest of the bar'); assert.match(row, /min-width: 0/, 'the strip may shrink below its content'); assert.match(row, /overflow-x: auto/, 'the strip scrolls');
  assert.match(row, /-webkit-mask-image: linear-gradient\(90deg, #000 calc\(100% - 28px\), transparent 100%\)/, 'the right edge fades (WebKit)'); assert.match(row, /; mask-image: linear-gradient\(90deg, #000 calc\(100% - 28px\), transparent 100%\)/, 'the right edge fades (standard) so it reads as scrollable'); assert.match(row, /padding: 0 28px 0 4px/, 'the last strategy can scroll clear of the fade');
});

test('L2. the button is a sibling of the strip inside the bar, with its test id, aria-expanded and handler', () => {
  assert.match(tsx, /<div className="arena-strat-bar" data-testid="arena-strategy-bar">/, 'the bar');
  const bar = tsx.slice(tsx.indexOf('arena-strat-bar')); const rowAt = bar.indexOf('className="arena-strat-row"'); const btnAt = bar.indexOf('className="arena-strat-layers"'); assert.ok(rowAt > 0 && btnAt > rowAt, 'CONTROL: the strip then the button, in that order');
  const between = bar.slice(rowAt, btnAt); assert.match(between, /<\/div>/, 'the strip is closed BEFORE the button: Layers is not a child of the scrolling strip');
  assert.match(bar.slice(btnAt, btnAt + 400), /data-arena-part="chart-layers" data-testid="arena-strategy-layers" aria-expanded=\{layersOpen\} onClick=\{onLayers\}/, 'the button keeps its part, test id, aria-expanded and handler');
});

test('L3. the button is at least 44 px wide and tall', () => {
  const b = rule('.arena-strat-layers'); assert.match(b, /min-width: 44px/); const all = css.match(/\.arena-strat-pick, \.arena-strat-layers, \.arena-tab \{([^}]*)\}/); assert.ok(all && /min-height: 44px/.test(all[1]), 'the shared rule gives 44 px of height');
});
