/* #2405: the Arena chart toolbar stays one row from 1200 px up (second layer for the CLS flap at 1280).
 *   T1b the PHONE exception (#3498, owner-approved phone layout): up to 640 px the toolbar is ONE row (flex-wrap: nowrap on .arena-term-wrap .klc-toolbar), and that is the only other place nowrap may appear: inside @media (max-width: 640px)
 *   T1  from 1200 px the toolbar is nowrap and the plan badge may shrink (flex 0 1 auto, min-width 0, overflow hidden); below 1200 the toolbar keeps its wrapping (the rule is inside a min-width: 1200px media query ONLY, so 1024 and phones are untouched)
 * WHAT IT CANNOT PROVE: that the toolbar really fits one row at 1280 in en/ru/ko/zh with every chip present, nor that it still wraps cleanly at 1024: that is the measurement cell in the browser run (toolbar height + scrollWidth at 1024/1280, four languages). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('T1. nowrap + shrinkable badge only inside @media (min-width: 1200px); the base toolbar keeps wrapping', () => {
  const m = css.match(/@media \(min-width: 1200px\) \{\n\s*\.klc-toolbar \{ flex-wrap: nowrap; \}\n\s*\.klc-toolbar > \.sq-badge \{ flex: 0 1 auto; min-width: 0; overflow: hidden; \}\n\}/);
  assert.ok(m, 'the wide-screen nowrap rule changed or is gone');
  const base = [...css.matchAll(/\.klc-toolbar\s*\{[^}]*\}/g)].map((x) => x[0]);
  assert.ok(base.length >= 1, 'CONTROL: no base .klc-toolbar rule found'); assert.ok(base.some((b) => /flex-wrap:\s*wrap/.test(b)), 'the base toolbar no longer wraps below 1200 (it would overflow on a phone)');
  /* the phone's one-row toolbar is allowed, and only inside max-width: 640px (T1b) */
  const phoneRule = /\.arena-term-wrap \.klc-toolbar\s*\{[^}]*flex-wrap:\s*nowrap[^}]*\}/g; const phone = [...css.matchAll(phoneRule)];
  const enclosing = (idx: number): string => { let depth = 0; for (let i = idx; i >= 0; i--) { if (css[i] === '}') depth++; else if (css[i] === '{') { if (depth === 0) { const head = css.slice(Math.max(0, css.lastIndexOf('\n', i - 1)), i).trim(); if (head.startsWith('@media')) return head; } else depth--; } } return ''; };
  const outside = css.replace(m![0], '').replace(phoneRule, '');
  assert.equal(/\.klc-toolbar\s*\{[^}]*flex-wrap:\s*nowrap/.test(outside), false, 'nowrap leaked outside the 1200px media query and the phone exception');
  for (const p of phone) assert.match(enclosing(p.index!), /@media \(max-width: 640px\)/, 'the phone toolbar nowrap sits outside @media (max-width: 640px)');
});

test('T1b. the phone toolbar is one row up to 640 px (the approved phone layout), and nothing between 641 and 1199 px is nowrap', () => {
  const phone = [...css.matchAll(/\.arena-term-wrap \.klc-toolbar\s*\{[^}]*flex-wrap:\s*nowrap[^}]*\}/g)];
  assert.ok(phone.length >= 1, 'the phone toolbar no longer sets nowrap (it would wrap to two rows and push the chart down)');
  const wide = [...css.matchAll(/@media \(min-width: (6[4-9]\d|[7-9]\d\d|1[01]\d\d)px\) \{[^@]*?\.klc-toolbar \{[^}]*flex-wrap:\s*nowrap/g)];
  assert.equal(wide.length, 0, 'a media query between 640 and 1200 px makes the toolbar nowrap');
});
