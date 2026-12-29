/* QA, #3707 (#1185): the number on "Strong Setups Only" is the number of rows the list shows. The real memos of components/SetupScanner.tsx (filtered, strongCount, displayed, searchDisplayed) are cut out of the source and run on a fixed set of rows (every direction, "not enough data" neutral rows, scores around the 65 line, coins that a search finds and ones it does not).
 *   S1 for every direction filter (all, Long heavy, Short heavy, Neutral) and every search (none, a letter, a coin, a name, nothing found), with "Strong only" ON: strongCount equals the length of the list shown, and the list holds only strong rows
 *   S2 with "Strong only" OFF the list is the filtered and searched rows (the count is not what the list shows then, it is the number the button would show)
 *   S3 CONTROL: the set has strong rows in more than one direction and at least one filter/search combination where the old count (every coin) would differ from the list */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { coinMatches } from '../lib/coinSearch.ts';

const SRC = readFileSync(new URL('../components/SetupScanner.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (s: string) => string }).stripTypeScriptTypes;
const a = SRC.indexOf('const filtered = useMemo('); assert.ok(a > 0, 'CONTROL: the filtered memo was not found');
const endMarker = SRC.indexOf('// Count by direction', a); assert.ok(endMarker > a, 'CONTROL: the end of the list memos was not found');
const code = strip(`function __cut(sorted: Row[], filter: string, search: string, strongOnly: boolean, coinMatches: (a: string, b: string) => boolean, useMemo: <T>(f: () => T, d: unknown[]) => T) {\n${SRC.slice(a, endMarker).replace(/\n\s*\n/g, '\n')}\nreturn { filtered, strongCount, displayed, searchDisplayed };\n}\ntype Row = { id: string; score: number; dir: string; enough: boolean };`);
const run = new Function(`${code}\nreturn __cut;`)() as (s: Row[], f: string, q: string, so: boolean, cm: typeof coinMatches, um: <T>(f: () => T) => T) => { filtered: Row[]; strongCount: number; displayed: Row[]; searchDisplayed: Row[] };
type Row = { id: string; score: number; dir: string; enough: boolean };
const useMemo = <T,>(f: () => T): T => f();
const ROWS: Row[] = [
  { id: 'btc', score: 90, dir: 'SHORT_SQ', enough: true }, { id: 'eth', score: 80, dir: 'LONG_LIQ', enough: true }, { id: 'sol', score: 66, dir: 'LONG_LIQ', enough: true }, { id: 'bnb', score: 65, dir: 'SHORT_SQ', enough: true },
  { id: 'xrp', score: 64, dir: 'SHORT_SQ', enough: true }, { id: 'doge', score: 72, dir: 'NEUTRAL', enough: true }, { id: 'ada', score: 70, dir: 'NEUTRAL', enough: false }, { id: 'avax', score: 30, dir: 'LONG_LIQ', enough: true },
  { id: 'link', score: 88, dir: 'SHORT_SQ', enough: true }, { id: 'sui', score: 55, dir: 'LONG_LIQ', enough: true },
];
const group = (r: Row) => (r.dir !== 'NEUTRAL' ? 0 : r.enough ? 1 : 2);
const SORTED = [...ROWS].sort((x, y) => group(x) - group(y) || y.score - x.score);
const FILTERS = ['all', 'LONG_LIQ', 'SHORT_SQ', 'NEUTRAL']; const SEARCHES = ['', 'b', 'sol', 'eth', 'zzzz', ' LINK '];
const isStrong = (r: Row) => r.score >= 65 && r.dir !== 'NEUTRAL';

test('S1. with Strong only on, the number equals the rows listed, under every direction and search', () => {
  let combos = 0;
  for (const f of FILTERS) for (const q of SEARCHES) { const r = run(SORTED, f, q, true, coinMatches, useMemo); combos++; assert.equal(r.strongCount, r.searchDisplayed.length, `filter ${f} search "${q}": the button says ${r.strongCount}, the list shows ${r.searchDisplayed.length}`); assert.ok(r.searchDisplayed.every(isStrong), `filter ${f} search "${q}": a row that is not strong is listed`); }
  assert.equal(combos, 24);
});
test('S2. with Strong only off the list is the filtered and searched rows', () => {
  for (const f of FILTERS) for (const q of SEARCHES) { const r = run(SORTED, f, q, false, coinMatches, useMemo); const want = SORTED.filter((x) => f === 'all' || (x.dir === f && (f !== 'NEUTRAL' || x.enough))).filter((x) => coinMatches(x.id, q)); assert.deepEqual(r.searchDisplayed.map((x) => x.id), want.map((x) => x.id), `filter ${f} search "${q}"`); }
});
test('S3. CONTROL: the set tells the old count from the right one', () => {
  assert.ok(new Set(SORTED.filter(isStrong).map((r) => r.dir)).size >= 2, 'strong rows in more than one direction');
  let differing = 0; for (const f of FILTERS) for (const q of SEARCHES) { const old = SORTED.filter(isStrong).length; const r = run(SORTED, f, q, true, coinMatches, useMemo); if (old !== r.searchDisplayed.length) differing++; }
  assert.ok(differing >= 10, `the old count (every coin) would differ from the list in only ${differing} of 24 combinations`);
});
