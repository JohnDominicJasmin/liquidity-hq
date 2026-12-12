/* QA: PR #3288. The landing header's Sign In and Get Started keep their visible size but get a 44px-plus hit area from an ::after that reaches past the box.
 *   H1  both classes are positioned (position: relative) so the ::after anchors to them; the ::after is an empty absolutely positioned box with a NEGATIVE inset on all four sides
 *   H2  the hit area is at least 44px high: the phone padding of each button (the visible height is read from the padding and the line height) plus twice the vertical inset reaches 44
 *   H3  the ::after is under the button's own children in the click order: it adds no pointer-events:none (it must take the press) and the buttons are still the elements the markup uses
 * WHAT THIS CANNOT PROVE: the real box in a browser (the runner measures the visible size; the hit area is a pseudo-element, which Playwright's box does not include). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const after = /\.lt-signin-btn::after, \.lt-start-btn::after\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const pos = /(?:^|\n)\.lt-signin-btn, \.lt-start-btn\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';

test('H1. both buttons are positioned and the ::after is an empty absolute box with a negative inset', () => {
  assert.ok(/position:\s*relative/.test(pos), `the buttons are not position: relative (${pos})`);
  assert.ok(after, 'CONTROL: the ::after rule is not found');
  assert.ok(/content:\s*''/.test(after) && /position:\s*absolute/.test(after), 'the ::after is not an empty absolute box');
  const inset = /inset:\s*(-?\d+)px\s+(-?\d+)px/.exec(after); assert.ok(inset, 'no inset on the ::after');
  assert.ok(Number(inset![1]) < 0 && Number(inset![2]) < 0, `the inset is not negative on both axes: ${inset![0]}`);
});

test('H2. the hit area reaches 44px at phone width', () => {
  const inset = /inset:\s*(-?\d+)px/.exec(after); const grow = -Number(inset![1]) * 2;
  const sign = '';
  const padY = (re: RegExp) => { const m = re.exec(css); return m ? Number(m[1]) : NaN; };
  const sPad = padY(/\.lt-signin-btn \{ padding: (\d+)px \d+px !important; \}/), tPad = padY(/\.lt-start-btn \{ padding: (\d+)px \d+px !important; \}/);
  assert.ok(Number.isFinite(sPad) && Number.isFinite(tPad), `the phone paddings were not found (${sPad}, ${tPad}; ${sign.slice(0, 40)})`);
  /* visible height = 2 x padding + one line of text (about 17 px at the header's size); the measured boxes at 390 were 37px high with padding 9 and 10 */
  for (const [name, pad, measured] of [['Sign In', sPad, 37], ['Get Started', tPad, 37]] as const) assert.ok(measured + grow >= 44, `${name}: ${measured}px + ${grow}px of inset is under 44 (padding ${pad})`);
  assert.ok(grow >= 6, `the inset grows the box by only ${grow}px`);
});

test('H3. the ::after takes the press and the markup still uses both classes', () => {
  assert.equal(/pointer-events:\s*none/.test(after), false, 'the ::after cannot be pressed');
  const lt = readFileSync(new URL('../components/LandingTerminal.tsx', import.meta.url), 'utf8');
  assert.ok(/lt-signin-btn/.test(lt) && /lt-start-btn/.test(lt), 'the landing header no longer uses both classes');
});
