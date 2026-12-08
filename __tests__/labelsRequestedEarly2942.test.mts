/* QA: PR #2942, the page head asks for the visitor's words at once and the label provider takes that reply over. The head script is built from components/RootDocument.tsx and
 * RUN; the hand-over function is cut from components/LabelsProvider.tsx and run. Browser timing was measured separately (runs 47945877834 old, 47945916801 new). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { AVAILABLE_LOCALES } from '../lib/locales.ts';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function headScript(): string {
  const src = read('components/RootDocument.tsx');
  const from = src.indexOf('__html: `', src.indexOf('id="labels-early"')) + '__html: '.length;
  assert.ok(from > '__html: '.length, 'CONTROL: the head script was not found');
  const literal = src.slice(from, src.indexOf('`', from + 1) + 1);
  return new Function('AVAILABLE_LOCALES', `return ${literal};`)(AVAILABLE_LOCALES) as string;
}
function runHead(stored: string | null) {
  const asked: string[] = []; const window: { AbortSignal?: unknown; __lhqLabels?: { locale: string } } = {};
  const fetch = (url: string) => { asked.push(url); return Promise.resolve({ json: () => ({}), ok: true }); };
  new Function('localStorage', 'fetch', 'window', 'AbortSignal', headScript())({ getItem: () => stored }, fetch, window, AbortSignal);
  return { asked, window };
}

test('the head script asks only for an offered language other than English', () => {
  for (const stored of [null, 'en', 'fr', '', 'ko"x']) assert.deepEqual(runHead(stored).asked, [], `asked for ${String(stored)}`);
  const others = AVAILABLE_LOCALES.filter((l) => l !== 'en');
  assert.ok(others.length >= 3, 'CONTROL: offered languages');
  for (const l of others) {
    const r = runHead(l);
    assert.deepEqual(r.asked, [`/api/labels?locale=${l}`]);
    assert.equal(r.window.__lhqLabels?.locale, l);
  }
});

test('the early reply is handed over once, and only for the same language', () => {
  const src = read('components/LabelsProvider.tsx');
  const from = src.indexOf('function takeEarlyLabels(');
  const code = (nodeModule as unknown as { stripTypeScriptTypes: (c: string) => string }).stripTypeScriptTypes(src.slice(from, src.indexOf('\n}', from) + 2));
  const window: { __lhqLabels?: { locale: string; reply: string } } = {};
  const take = new Function('window', `${code}\nreturn takeEarlyLabels;`)(window) as (l: string) => unknown;
  window.__lhqLabels = { locale: 'ko', reply: 'R' };
  assert.equal(take('ko'), 'R');
  assert.equal(take('ko'), null, 'used twice');
  window.__lhqLabels = { locale: 'ko', reply: 'R' };
  assert.equal(take('zh'), null, 'another language took the reply');
  assert.equal(window.__lhqLabels, undefined);
  assert.match(src, /early \? early\.catch\(request\) : request\(\)/, 'a failed early request is no longer asked again');
});
