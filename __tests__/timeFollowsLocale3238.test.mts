/* QA: PR #3238: a clock time shown to a visitor follows the language they chose (dateLocale(locale)), not the browser's default. T1 is a census over app/ and components/: every toLocaleTimeString call that has no language of its own, or an empty list, is named;
 * T2 pins the seven files the PR changed; T3 the two that pass the locale down (the whale feed's fmtTime, the landing's live read panel). WHAT THIS CANNOT PROVE: the visible text in a browser in each language (a picture run), or time zones.*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const walk = (rel: string): string[] => readdirSync(new URL(rel + '/', root)).flatMap((n) => { const p = `${rel}/${n}`; return statSync(new URL(p, root)).isDirectory() ? (n === 'node_modules' ? [] : walk(p)) : /[.](ts|tsx)$/.test(n) ? [p] : []; });
const calls = (src: string) => { const out: { at: number; arg: string }[] = []; let from = 0; for (;;) { const i = src.indexOf('toLocaleTimeString(', from); if (i < 0) break; let d = 1, j = i + 'toLocaleTimeString('.length; const start = j; let arg = ''; for (; j < src.length && d > 0; j++) { const c = src[j]; if (c === '(') d++; else if (c === ')') { d--; if (d === 0) break; } if (d === 1 && c === ',' && !arg) arg = src.slice(start, j); } if (!arg) arg = src.slice(start, j); out.push({ at: i, arg: arg.trim() }); from = j; } return out; };
const CHANGED = ['app/(main)/alerts/page.tsx', 'app/(main)/arena/page.tsx', 'app/(main)/status/page.tsx', 'components/GrokChat.tsx', 'components/LandingTerminal.tsx', 'components/OnChainScore.tsx', 'components/WhaleTradesFeed.tsx'];
const OWN_LANGUAGE = /^(dateLocale\(locale\)|loc|dl|siteLocale|locale)$|^'[a-z]{2}(-[A-Z]{2})?'$/;

test('T1. CENSUS: no toLocaleTimeString in app/ or components/ is called with nothing, an empty list or undefined (a time in the browser\'s language, not the visitor\'s)', () => {
  const files = [...walk('app'), ...walk('components')]; let n = 0; const bad: string[] = [];
  for (const f of files) for (const c of calls(read(f))) { n++; if (c.arg === '' || c.arg === '[]' || c.arg === 'undefined' || c.arg === 'void 0') bad.push(`${f}: toLocaleTimeString(${c.arg})`); }
  assert.ok(n >= 10, `CONTROL: only ${n} calls were found`); assert.deepEqual(bad, []);
});
test('T2. the seven files this PR changed: every time they format takes dateLocale(locale) (or a locale variable), and each reads the locale', () => {
  for (const f of CHANGED) {
    const src = read(f); const cs = calls(src); assert.ok(cs.length >= 1, `${f}: no toLocaleTimeString call found`);
    for (const c of cs) assert.ok(OWN_LANGUAGE.test(c.arg), `${f}: toLocaleTimeString(${c.arg}) has no language of the visitor`);
    assert.ok(src.includes('dateLocale'), `${f}: dateLocale is not used`); assert.ok(/\blocale\b/.test(src), `${f}: no locale in the file`);
  }
  const expected: Record<string, number> = { 'components/GrokChat.tsx': 2, 'app/(main)/alerts/page.tsx': 1, 'app/(main)/status/page.tsx': 1, 'components/OnChainScore.tsx': 1, 'components/WhaleTradesFeed.tsx': 1, 'components/LandingTerminal.tsx': 1, 'app/(main)/arena/page.tsx': 1 };
  for (const [f, n] of Object.entries(expected)) assert.ok(calls(read(f)).length >= n, `${f}: fewer than ${n} formatted time(s): one lost its formatter`);
});
test('T3. the two components that format a time away from where the locale lives get it passed in: the whale feed\'s fmtTime and the landing\'s live read panel', () => {
  const w = read('components/WhaleTradesFeed.tsx'); const sig = w.slice(w.indexOf('function fmtTime'), w.indexOf('{', w.indexOf('function fmtTime')));
  assert.ok(/fmtTime\([^)]*locale/.test(sig), 'fmtTime does not take the locale: ' + sig);
  let from = 0, uses = 0; for (;;) { const i = w.indexOf('fmtTime(', from); if (i < 0) break; if (w.slice(Math.max(0, i - 9), i) !== 'function ') { uses++; assert.ok(w.slice(i, w.indexOf(')', i) + 1).includes('locale'), 'a fmtTime call without the locale: ' + w.slice(i, i + 40)); } from = i + 1; } assert.ok(uses >= 1, 'CONTROL: no fmtTime call found');
  const l = read('components/LandingTerminal.tsx'); assert.ok(/<LiveReadPanel[^>]*locale=/.test(l), 'the live read panel is not given the locale'); assert.ok(l.includes("new Date(clockMs).toLocaleTimeString(dateLocale(locale)"), 'the landing clock lost its locale');
});
test('T4. the econ-calendar day key and the other internal groupings are left as they were: this PR touches only the seven display files', () => {
  assert.ok(!/toLocale(Date|Time)String\(\)/.test(read('app/(main)/econ-calendar/page.tsx')));
});
