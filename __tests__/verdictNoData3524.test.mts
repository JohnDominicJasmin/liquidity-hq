/* QA: PR #3524, "No data" on the phone verdict row for a FAILED read, and never for a by-design "Unavailable". The real components/ArenaVerdictRow.tsx is transpiled and run (as arenaVerdictRow3496).
 *   N1  every source that FAILED (AI read error, plan unknown, Confluence unavailable, EMA error, Timeframes unavailable, Strategy read failed) keeps the full word "Unavailable" as its text and carries short = the "No data" word
 *   N2  "No data" is NEVER on a by-design case: EMA above its timeframe ceiling, a strategy that is unavailable but did not fail (cannot run on this coin / unsupported timeframe), signed out, Pro-only, loading, not run yet, no strategy picked, a verdict that is there
 *   N3  a strategy that is not picked is never marked, even with failed set; failed alone (without unavailable) is not marked either
 *   N4  the page passes `failed` from the strategy's ERROR only (not from unavailable or an unsupported timeframe), and the row prints the short word through data-short
 *   N5  the word exists in the five languages (English default plus the ko / zh / ru / ar rows of the seeded labels), is not the same word as "Unavailable", and is no longer than it in English
 *   N6  five failed cells at once: five "Unavailable" texts, five "No data" shorts (the case that ran past the right edge at 320 / 360)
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
const row = load('components/ArenaVerdictRow.tsx', { 'react/jsx-runtime': { jsx: () => null, jsxs: () => null }, '@/lib/arenaVerdicts': { useVerdict: () => null } }) as { buildVerdictCells: (i: Record<string, unknown>) => Cell[] };
const base = () => ({
  t, signedIn: true, authLoading: false, planLoading: false, entitled: true, planUnknown: false,
  ai: { loading: false, error: false, text: null as string | null, tone: 'neutral' },
  ema: { loading: false, error: false, locked: false, aboveCeiling: false, text: null as string | null, tone: 'neutral' },
  strategy: { picked: true, custom: false, loading: false, unavailable: false, failed: false as boolean | undefined, side: null as 'long' | 'short' | 'wait' | null },
  confluence: null as Entry | null, timeframes: null as Entry | null,
});
const cells = (over: (i: ReturnType<typeof base>) => void) => { const i = base(); over(i); return Object.fromEntries(row.buildVerdictCells(i).map((x) => [x.id, x])) as Record<string, Cell>; };
const UNAV = EN.ARENA_VERDICT_UNAVAILABLE, NODATA = EN.ARENA_SCANNER_UNAVAILABLE_NARROW;
const READY: Entry = { coin: 'BTC', state: 'ready', text: 'Bullish', tone: 'bull' };

test('N1. every FAILED source says "Unavailable" in full and carries the "No data" short', () => {
  const failed: Array<[string, string, (i: ReturnType<typeof base>) => void]> = [
    ['ai', 'AI read error', (i) => { i.ai.error = true; }],
    ['confluence', 'plan unknown', (i) => { i.planUnknown = true; }],
    ['confluence', 'Confluence unavailable', (i) => { i.confluence = { coin: 'BTC', state: 'unavailable', text: '' }; }],
    ['ema', 'EMA error', (i) => { i.ema.error = true; }],
    ['timeframes', 'Timeframes unavailable', (i) => { i.timeframes = { coin: 'BTC', state: 'unavailable', text: '' }; }],
    ['strategy', 'Strategy read failed', (i) => { i.strategy.unavailable = true; i.strategy.failed = true; }],
  ];
  assert.equal(NODATA, 'No data');
  for (const [id, why, over] of failed) {
    const c = cells(over)[id];
    assert.equal(c.text, UNAV, `${why}: the full word is gone from the cell's text (screen readers, desktop)`);
    assert.equal(c.short, NODATA, `${why}: the phone row would not say "No data"`);
  }
});

test('N2. "No data" is never on a by-design case or on any other state', () => {
  const none: Array<[string, string, (i: ReturnType<typeof base>) => void]> = [
    ['ema', 'EMA above its timeframe ceiling', (i) => { i.ema.aboveCeiling = true; }],
    ['strategy', 'strategy unavailable but not failed (cannot run here / unsupported timeframe)', (i) => { i.strategy.unavailable = true; i.strategy.failed = false; }],
    ['strategy', 'strategy unavailable, failed left out', (i) => { i.strategy.unavailable = true; i.strategy.failed = undefined; }],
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
  ];
  for (const [id, why, over] of none) assert.equal(cells(over)[id].short, undefined, `${why}: "No data" appears where nothing failed`);
  /* the by-design EMA and strategy cases still say the full word */
  assert.equal(cells((i) => { i.ema.aboveCeiling = true; }).ema.text, UNAV);
  assert.equal(cells((i) => { i.strategy.unavailable = true; }).strategy.text, UNAV);
});

test('N3. a strategy that is not picked is never marked; failed without unavailable is not marked either', () => {
  assert.equal(cells((i) => { i.strategy.picked = false; i.strategy.unavailable = true; i.strategy.failed = true; }).strategy.short, undefined);
  assert.equal(cells((i) => { i.strategy.failed = true; i.strategy.side = 'wait'; }).strategy.short, undefined);
});

test('N4. the page passes `failed` from the strategy ERROR only, and the row prints the short word through data-short', () => {
  const page = read('app/(main)/arena/page.tsx');
  const m = page.match(/strategy: \{ picked: !!findStrategy\(arenaStrategy\)[^\n]*\}/);
  assert.ok(m, 'the strategy input of the verdict row was not found in the page');
  assert.match(m![0], /failed: !!strategyState\.error\b/);
  assert.doesNotMatch(m![0], /failed:[^,}]*(unavailable|unsupportedTf)/, 'failed must not include the by-design flags');
  assert.match(read('components/ArenaVerdictRow.tsx'), /data-short=\{c\.short\}/);
  assert.match(read('app/globals.css'), /\.arena-verdict-text\[data-short\]::after \{ content: attr\(data-short\)/);
});

test('N5. the word exists in five languages and differs from "Unavailable"', () => {
  const mig = read('supabase/migrations/20261113c_labels_scanner_unavailable_cells.sql');
  const words: Record<string, string> = { en: NODATA };
  for (const l of ['ko', 'zh', 'ru', 'ar']) { const m = mig.match(new RegExp(`\\('ARENA_SCANNER_UNAVAILABLE_NARROW','${l}','([^']+)'\\)`)); assert.ok(m, `no ${l} row for the "No data" word`); words[l] = m![1]; }
  assert.equal(new Set(Object.values(words)).size, 5, JSON.stringify(words));
  assert.notEqual(NODATA, UNAV);
  assert.ok(NODATA.length < UNAV.length, '"No data" must be the shorter word');
  for (const w of Object.values(words)) assert.ok(w.length >= 3, `too short to be a word: ${w}`);
});

test('N6. five failed cells at once: five full "Unavailable" texts and five "No data" shorts', () => {
  const c = cells((i) => { i.ai.error = true; i.planUnknown = true; i.ema.error = true; i.timeframes = { coin: 'BTC', state: 'unavailable', text: '' }; i.strategy.unavailable = true; i.strategy.failed = true; });
  assert.deepEqual(Object.values(c).map((x) => x.text), [UNAV, UNAV, UNAV, UNAV, UNAV]);
  assert.deepEqual(Object.values(c).map((x) => x.short), [NODATA, NODATA, NODATA, NODATA, NODATA]);
});
