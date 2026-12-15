/*
 * #3309 (AUD-10): the Realized liquidation clusters table says when the 24 h history it was built from is incomplete.
 *
 * A code-level pin, and says so: the table is a React component and this repo has no DOM renderer, so each test reads the component's source.
 *   P1 the header line adds LIQ_HISTORY_PARTIAL only when `partial` is true, and the English default label exists
 *   P2 `partial` defaults to false, so a caller that does not pass it (a full history) keeps the header unchanged
 *   P3 the page hands the table the feed's own flag: the feed reports it (onHistoryPartial), the page keeps it and passes it down
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const term = strip(read('components/LiqTerminal.tsx'));

test('P1. the header shows the incomplete-history line only when partial is true', () => {
  assert.equal([...term.matchAll(/LIQ_HISTORY_PARTIAL/g)].length >= 1, true, 'the cluster table never reads LIQ_HISTORY_PARTIAL');
  assert.ok(/\{partial && [^}]*t\('LIQ_HISTORY_PARTIAL'\)/.test(term), 'LIQ_HISTORY_PARTIAL is not drawn behind `partial &&`');
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  assert.ok((en.LIQ_HISTORY_PARTIAL ?? '').trim().length > 0, 'the English default for LIQ_HISTORY_PARTIAL is empty or missing');
});

test('P2. a caller that does not pass partial gets the unchanged header', () => {
  assert.ok(/export function RealClusters\(\{[^}]*\bpartial = false\b/.test(term), 'RealClusters does not default partial to false');
});

test('P3. the page passes the feed\'s own flag down to the table', () => {
  assert.ok(/const \[histPartial, setHistPartial\] = useState\(false\)/.test(term), 'the page does not keep the feed flag (starts false)');
  assert.ok(/onHistoryPartial=\{setHistPartial\}/.test(term), 'the feed is not asked for its partial flag');
  assert.ok(/<RealClusters [^\n]*\bpartial=\{histPartial\}/.test(term), 'the table is not given the flag');
});
