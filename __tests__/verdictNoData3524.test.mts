/* QA: PR #3524, "N/A" on the phone verdict row in EVERY case that says "Unavailable" (owner 2026-12-24: "just put N/A", "Unavailable is too long"; it said "No data" for a failed read only until head 33c66997e). The real components/ArenaVerdictRow.tsx is transpiled and run (as arenaVerdictRow3496).
 *   N1  every cell that is unavailable, for a failed read AND by design (AI read error, plan unknown, Confluence unavailable, EMA error, EMA above its ceiling, Timeframes unavailable, a strategy unavailable failed or not) keeps the full word "Unavailable" as its text and carries short = the "N/A" word (own key ARENA_VERDICT_UNAVAILABLE_SHORT)
 *   N2  "N/A" is NEVER on any other state: signed out, Pro-only, loading, not run yet, no strategy picked, EMA locked, a verdict that has words
 *   N3  a strategy that is not picked is never marked, even when unavailable; unavailable-less "failed" alone is not marked either
 *   N4  the row prints the short word through data-short, and the scanner keeps its own word (ARENA_SCANNER_UNAVAILABLE_NARROW stays "No data")
 *   N5  the new key exists (en default, the rest file, the key list), is "N/A", and is shorter than "Unavailable"; no migration: N/A is the same in every language
 *   N6  five unavailable cells at once: five full "Unavailable" texts, five "N/A" shorts (the case that ran past the right edge at 320 / 360)
 * WHAT THIS CANNOT PROVE: widths on a phone (the browser spec arena-verdict-nodata-3524 does that). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const t = (k: string) => { if (typeof EN[k] !== 'string') throw new Error(`label ${k} is missing from lib/labelDefaults.en.json`); return EN[k]; };
const transpile = (rel: string) => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
const load = (rel: string, mocks: Record<string, unknown>) => { const m: { exports: Record<string, unknown> } = { exports: {} }; new Function('exports', 'module', 'require', transpile(rel))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`${rel} imports an unexpected module: ${id}`); }); return m.exports; };

type Entry = { coin: string; state: 'ready' | 'loading' | 'unavailable'; text: string; tone?: string; short?: string };
type Cell = { id: string; label: string; text: string; short?: string };
const row = load('components/ArenaVerdictRow.tsx', { 'react/jsx-runtime': { jsx: () => null, jsxs: () => null }, /* 29 Dec (#3706 a6e44139f): the row imports useLayoutEffect (the phone fit); a stand-in that does nothing, the pure functions under test do not use it */ react: { useLayoutEffect: () => undefined }, '@/lib/arenaVerdicts': { useVerdict: () => null }, /* 1 Jan 2027 (#3802, row 373): the REAL signalTimeText, not an empty stand-in */ '@/lib/signalTimeText': load('lib/signalTimeText.ts', {}) }) as { buildVerdictCells: (i: Record<string, unknown>) => Cell[] };
const base = () => ({
  t, signedIn: true, authLoading: false, planLoading: false, entitled: true, planUnknown: false,
  ai: { loading: false, error: false, text: null as string | null, tone: 'neutral' },
  ema: { loading: false, error: false, locked: false, aboveCeiling: false, text: null as string | null, tone: 'neutral' },
  strategy: { picked: true, custom: false, loading: false, unavailable: false, failed: false as boolean | undefined, side: null as 'long' | 'short' | 'wait' | null },
  confluence: null as Entry | null, timeframes: null as Entry | null,
});
const cells = (over: (i: ReturnType<typeof base>) => void) => { const i = base(); over(i); return Object.fromEntries(row.buildVerdictCells(i).map((x) => [x.id, x])) as Record<string, Cell>; };
const UNAV = EN.ARENA_VERDICT_UNAVAILABLE, NA = EN.ARENA_VERDICT_UNAVAILABLE_SHORT;
const READY: Entry = { coin: 'BTC', state: 'ready', text: 'Bullish', tone: 'bull' };

test('N1. every unavailable cell, failed or by design, says "Unavailable" in full and carries the "N/A" short', () => {
  const unavailable: Array<[string, string, (i: ReturnType<typeof base>) => void]> = [
    ['ai', 'AI read error', (i) => { i.ai.error = true; }],
    ['confluence', 'plan unknown', (i) => { i.planUnknown = true; }],
    ['confluence', 'Confluence unavailable', (i) => { i.confluence = { coin: 'BTC', state: 'unavailable', text: '' }; }],
    ['ema', 'EMA error', (i) => { i.ema.error = true; }],
    ['ema', 'EMA above its timeframe ceiling (by design)', (i) => { i.ema.aboveCeiling = true; }],
    ['timeframes', 'Timeframes unavailable', (i) => { i.timeframes = { coin: 'BTC', state: 'unavailable', text: '' }; }],
    ['strategy', 'Strategy read failed', (i) => { i.strategy.unavailable = true; i.strategy.failed = true; }],
    ['strategy', 'strategy unavailable, not failed (by design: cannot run here / unsupported timeframe)', (i) => { i.strategy.unavailable = true; i.strategy.failed = false; }],
    ['strategy', 'strategy unavailable, failed left out', (i) => { i.strategy.unavailable = true; i.strategy.failed = undefined; }],
  ];
  assert.equal(NA, 'N/A');
  for (const [id, why, over] of unavailable) {
    const c = cells(over)[id];
    assert.equal(c.text, UNAV, `${why}: the full word is gone from the cell's text (screen readers, desktop)`);
    assert.equal(c.short, NA, `${why}: the phone row would not say "N/A"`);
  }
});

test('N2. "N/A" is never on a state that is not unavailable', () => {
  const none: Array<[string, string, (i: ReturnType<typeof base>) => void]> = [
    ['ai', 'signed out', (i) => { i.signedIn = false; }],
    ['ai', 'AI loading', (i) => { i.ai.loading = true; }],
    ['ai', 'AI not run yet', () => {}],
    ['ai', 'AI verdict there', (i) => { i.ai.text = 'Long 72%'; }],
    ['confluence', 'not Pro', (i) => { i.entitled = false; }],
    ['confluence', 'Confluence loading', () => {}],
    ['confluence', 'Confluence ready', (i) => { i.confluence = READY; }],
    ['ema', 'EMA locked', (i) => { i.ema.locked = true; }],
    ['ema', 'EMA loading', (i) => { i.ema.loading = true; }],
    ['timeframes', 'Timeframes loading', () => {}],
    ['timeframes', 'Timeframes ready', (i) => { i.timeframes = READY; }],
    ['strategy', 'strategy loading', (i) => { i.strategy.loading = true; }],
    ['strategy', 'strategy long', (i) => { i.strategy.side = 'long'; }],
    ['strategy', 'strategy short', (i) => { i.strategy.side = 'short'; }],
    ['strategy', 'strategy wait', (i) => { i.strategy.side = 'wait'; }],
  ];
  for (const [id, why, over] of none) { const c = cells(over)[id]; assert.equal(c.short, undefined, `${why}: "N/A" appears where nothing is unavailable`); assert.notEqual(c.text, UNAV, `${why}: says Unavailable`); }
});

test('N3. a strategy that is not picked is never marked; failed without unavailable is not marked either', () => {
  assert.equal(cells((i) => { i.strategy.picked = false; i.strategy.unavailable = true; i.strategy.failed = true; }).strategy.short, undefined);
  assert.equal(cells((i) => { i.strategy.failed = true; i.strategy.side = 'wait'; }).strategy.short, undefined);
});

test('N4. the row prints the short word through data-short; the scanner keeps its own "No data"', () => {
  assert.match(read('components/ArenaVerdictRow.tsx'), /data-short=\{c\.short\}/);
  assert.match(read('app/globals.css'), /\.arena-verdict-text\[data-short\]::after \{ content: attr\(data-short\)/);
  assert.equal(EN.ARENA_SCANNER_UNAVAILABLE_NARROW, 'No data', 'the scanner\'s own word changed');
  assert.ok(!/ARENA_SCANNER_UNAVAILABLE_NARROW/.test(read('components/ArenaVerdictRow.tsx').replace(/\/\*[\s\S]*?\*\//g, '')), 'the verdict row still reads the scanner\'s word in code');
});

test('N5. the new key exists in the defaults and the key list, is "N/A" and shorter than "Unavailable"; no migration is needed', () => {
  const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
  assert.equal(EN.ARENA_VERDICT_UNAVAILABLE_SHORT, 'N/A'); assert.equal(REST.ARENA_VERDICT_UNAVAILABLE_SHORT, 'N/A', 'the rest defaults file does not carry the key');
  assert.match(read('lib/labelKeys.ts'), /'ARENA_VERDICT_UNAVAILABLE_SHORT',/);
  assert.ok(NA.length < UNAV.length, '"N/A" must be the shorter word'); assert.notEqual(NA, UNAV);
});

test('N6. five unavailable cells at once: five full "Unavailable" texts and five "N/A" shorts', () => {
  const c = cells((i) => { i.ai.error = true; i.planUnknown = true; i.ema.aboveCeiling = true; i.timeframes = { coin: 'BTC', state: 'unavailable', text: '' }; i.strategy.unavailable = true; });
  assert.deepEqual(Object.values(c).map((x) => x.text), [UNAV, UNAV, UNAV, UNAV, UNAV]);
  assert.deepEqual(Object.values(c).map((x) => x.short), [NA, NA, NA, NA, NA]);
});
