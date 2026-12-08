/* QA (#2928, PR #2946): the page polish took the dark box off the session pills, so in light theme their session colour (made for that box) must not stay on the words.
 * Browser contrast was measured separately; this pins the rules that carry it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n').replace(/\/\*[\s\S]*?\*\//g, '');
const lightText = [...css.matchAll(/([^{}]+)\{\s*color:\s*var\(--txt\)\s*!important;\s*\}/g)].map((m) => m[1].split(',').map((s) => s.trim())).find((s) => s.includes('[data-theme="light"] .hours-now-win'));

test('both session pills are in the light-theme dark-text rule', () => {
  assert.ok(lightText, 'CONTROL: the session-colour light rule was not found');
  for (const sel of ['[data-theme="light"] .window-pill:not([class*="wp-"])', '[data-theme="light"] .sc-badge']) assert.ok(lightText.includes(sel), `${sel} keeps a colour made for a dark chip`);
});

test('the Russian Grade head may wrap on a phone', () => {
  assert.match(css, /\.mkt-hdr-row > :first-child > span \{[^}]*flex-wrap: wrap;[^}]*max-width: 100%/, 'the Grade head can run into the Coin head again');
});
