/* QA: PR #3491, the accessibility batch from the audit on #1185 (2026-12-22). Real source text and real arithmetic; the browser facts were measured on the runner (a11y-audit, run 51024790008 and the axe data in run 51033812439).
 *   A1 the chart's focusable layer gets a visible focus ring that beats klinecharts' inline `outline: none`
 *   A2 the 44 px hit areas are pseudo-elements (the look is unchanged), centred, on the phone menu button, chart toolbar buttons and footer links; the FREE badge link is at least 24 px tall
 *   A3 the confluence chip's bullish number: the class is only on a bullish, non-penalty value, and the light-theme colour is at least 4.5:1 on the chip surface #d9dbd4 (the raw green is 4.44, the control)
 *   A4 the Telegram condition row is not dimmed with opacity any more, and the muted title colour (--txt3) is at least 4.5:1 on the panel surface in both themes
 *   A5 the Free /settings "Upgrade" link is underlined (a link inside a sentence must not rely on colour)
 *   A6 the drag bar's aria-valuenow is always a number inside [min, max], also before any drag (axe aria-required-attr)
 *   A7 Escape in the Ask AI panel returns focus to the control that opened it (the Arena rail / dock), else the launcher */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('app/globals.css');
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const lum = ([r, g, b]: number[]) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const ratio = (a: number[], b: number[]) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const token = (block: RegExp, name: string) => { const m = css.match(block); assert.ok(m, `CONTROL: the block ${block} was not found`); const t = m![0].match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`)); assert.ok(t, `CONTROL: ${name} not found in the block`); return t![1]; };

test('A1. the chart layer has a visible focus ring that beats the inline outline: none', () => {
  assert.match(css, /\.klc-canvas div\[tabindex\]:focus-visible \{ outline: 2px solid var\(--accent-2\) !important; outline-offset: -2px; \}/);
});

test('A2. 44 px hit areas as centred pseudo-elements; the FREE badge link is at least 24 px', () => {
  assert.match(css, /\.tnav-mmore, \.klc-tool-btn, \.pf-footer-link, \.pf-footer-expand \{ position: relative; \}/, 'the host is positioned, or the pseudo-element floats off');
  assert.match(css, /\.tnav-mmore::after \{ content: ''; position: absolute; left: 50%; top: 50%; width: 44px; height: 44px; transform: translate\(-50%, -50%\); \}/);
  assert.match(css, /\.klc-tool-btn::after, \.pf-footer-link::after, \.pf-footer-expand::after \{ content: ''; position: absolute; left: 0; right: 0; top: 50%; height: 44px; transform: translateY\(-50%\); \}/);
  assert.match(css, /\.plan-badge-link \{ display: inline-flex; align-items: center; min-height: 24px; \}/);
});

test('A3. the bullish confluence number: class only when bullish and not a penalty; the light colour is 4.5:1 on the chip', () => {
  const src = read('components/ConfluenceScore.tsx');
  assert.match(src, /className=\{!isPenalty && f\.dir === 'bull' \? 'cs-val-bull' : undefined\} style=\{\{ color: col, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0, marginLeft: 8 \}\}/);
  const rule = css.match(/\[data-theme="light"\] \.cs-val-bull \{ color: color-mix\(in srgb, var\(--green-2\) (\d+)%, #000\) !important; \}/);
  assert.ok(rule, 'the light-theme rule');
  const pct = Number(rule![1]) / 100; const g = hex('#14702c'); const mixed = g.map((v) => v * pct) as [number, number, number];
  const chip = hex('#d9dbd4');
  assert.ok(ratio(g, chip) < 4.5, 'CONTROL: the raw green on the chip is under 4.5 (4.44), so the fix is needed');
  assert.ok(ratio(mixed, chip) >= 4.5, `the mixed green is ${ratio(mixed, chip).toFixed(2)}:1 on the chip, under 4.5`);
  assert.doesNotMatch(css, /\[data-theme="dark"\] \.cs-val-bull/, 'dark is untouched');
});

test('A4. the Telegram row is not dimmed by opacity; the muted title colour keeps 4.5:1 in both themes', () => {
  const src = read('app/(main)/alerts/page.tsx');
  assert.doesNotMatch(src, /className="tg-condition-row" style=\{\{ opacity/, 'the whole row is no longer dimmed (opacity blends the text below 4.5:1)');
  assert.match(src, /color: isMuted \? 'var\(--txt3\)' : 'var\(--txt\)'/);
  const dark = ratio(hex(token(/:root \{[\s\S]*?--txt3:\s*#[0-9a-fA-F]{6}/, '--txt3')), hex('#141517'));
  assert.ok(dark >= 4.5, `--txt3 on the dark panel is ${dark.toFixed(2)}:1`);
  const lightTxt3 = token(/--txt3:\s*#4a4d52/, '--txt3');
  const light = ratio(hex(lightTxt3), hex('#ebe9e6'));
  assert.ok(light >= 4.5, `--txt3 on the light panel is ${light.toFixed(2)}:1`);
  assert.ok(ratio([0x8b, 0x8b, 0x8b], hex('#ebe9e6')) < 4.5, 'CONTROL: the dimmed colour axe measured (#8b8b8b on #ebe9e6) is under 4.5');
});

test('A5. the Free /settings Upgrade link is underlined', () => {
  assert.match(read('app/(main)/settings/page.tsx'), /<Link href="\/upgrade" style=\{\{ color: 'var\(--accent\)', textDecoration: 'underline' \}\}>\{t\('TNAV_UPGRADE_LABEL'\)\}<\/Link>/);
});

test('A6. aria-valuenow is always a number inside [min, max]', () => {
  const src = read('components/KLineProChart.tsx');
  const m = src.match(/aria-valuenow=\{(Math\.max\(CHART_H_MIN, Math\.min\(chartMaxAria, chartHeight \?\? chartHNow\)\))\}/);
  assert.ok(m, 'the expression');
  assert.match(src, /aria-valuenow=\{Math\.max/, 'and it is not the old `chartHeight ?? undefined`');
  assert.doesNotMatch(src, /aria-valuenow=\{chartHeight \?\? undefined\}/);
  const f = new Function('CHART_H_MIN', 'chartMaxAria', 'chartHeight', 'chartHNow', `return ${m![1]};`) as (a: number, b: number, c: number | null, d: number) => number;
  assert.equal(f(160, 640, null, 380), 380, 'before any drag it reports the measured height');
  assert.equal(f(160, 640, 500, 380), 500, 'after a drag it reports the dragged height');
  assert.equal(f(160, 640, 9999, 380), 640, 'never above the maximum');
  assert.equal(f(160, 640, null, 20), 160, 'never below the minimum');
  for (const v of [f(160, 640, null, 380), f(160, 640, 0, 380)]) assert.ok(Number.isFinite(v));
  assert.match(src, /new ResizeObserver\(read\)/, 'the measured height follows the chart');
});

test('A7. Escape in the Ask AI panel returns focus to the control that opened it, else the launcher', () => {
  const src = read('components/GrokChat.tsx');
  assert.match(src, /document\.addEventListener\('focusin', onIn\);\s*\n\s*return \(\) => document\.removeEventListener\('focusin', onIn\);/, 'the listener is removed on unmount');
  assert.match(src, /if \(el instanceof HTMLElement && !panelRef\.current\?\.contains\(el\)\) lastOutsideRef\.current = el;/, 'only focus OUTSIDE the panel is remembered');
  assert.match(src, /\(panelRef\.current\?\.contains\(e\.target\) \|\| e\.target === lastOutsideRef\.current\)/, 'Escape from the opening control counts as "in it"');
  assert.match(src, /\n\s*returnFocus\(\);/, 'Escape calls returnFocus, not only launcherRef.focus()');
  const fn = src.match(/const returnFocus = \(\) => \{[\s\S]*?\n  \};/);
  assert.ok(fn, 'returnFocus found');
  const make = (outside: unknown, launcher: unknown) => new Function('lastOutsideRef', 'launcherRef', `${fn![0]}\n return returnFocus;`)({ current: outside }, { current: launcher }) as () => void;
  const el = (connected: boolean, rects: number) => { const calls: string[] = []; return { isConnected: connected, getClientRects: () => ({ length: rects }), focus: () => calls.push('focus'), calls }; };
  { const o = el(true, 1), l = el(true, 1); make(o, l)(); assert.deepEqual([o.calls.length, l.calls.length], [1, 0], 'the opening control gets focus'); }
  { const o = el(false, 1), l = el(true, 1); make(o, l)(); assert.deepEqual([o.calls.length, l.calls.length], [0, 1], 'a removed control: the launcher'); }
  { const o = el(true, 0), l = el(true, 1); make(o, l)(); assert.deepEqual([o.calls.length, l.calls.length], [0, 1], 'a hidden control: the launcher'); }
  { const l = el(true, 1); make(null, l)(); assert.equal(l.calls.length, 1, 'nothing remembered: the launcher'); }
});
