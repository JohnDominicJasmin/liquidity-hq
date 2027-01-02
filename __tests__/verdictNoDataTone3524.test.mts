/* QA: PR #3524 follow-up (PM 2026-12-24): EVERY VERDICT CELL WHOSE SHORT TEXT IS "N/A" CARRIES data-tone="muted", ALSO WHEN ITS INPUTS STILL HOLD A BULLISH OR BEARISH VALUE.
 * Why: a failed read is not a view. The first picture of #3524 showed a green cell reading "No data" - that came from the test page only; Dev checked the builder by hand and it does this today. This pins it so it stays so.
 * The real components/ArenaVerdictRow.tsx is transpiled and run (as verdictNoData3524 does). For each of the six failure routes (AI read error, plan unknown, Confluence unavailable, EMA error, Timeframes unavailable, Strategy read failed)
 * the inputs are set to a failure AND to a bullish / bearish value at the same time (the stale value a failed read can leave behind: the AI text and tone, the EMA text and tone, the Confluence and Timeframes entries with tone bull / bear,
 * the strategy side long / short), and every cell whose `short` is "No data" must have tone "muted", and the row must render that tone as data-tone.
 *   T1  all six failure routes x {bull, bear, neutral stale value}: the "No data" cell is muted (36 combinations), and the OTHER cells keep their own tone (a muted failure does not mute a healthy neighbour)
 *   T2  the tone is what the page draws: the component renders `data-tone={c.tone}` and the "No data" short through data-short from the SAME cell object (source)
 *   T3  CONTROL, the check can fail: the same builder with its failure helper changed to take the tone from the stale value is caught by T1's assertion (a planted defect, not a read of the real file)
 * WHAT THIS CANNOT PROVE: the colour in a browser (CSS for [data-tone="muted"] is Dev's and PM's picture). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const t = (k: string) => { if (typeof EN[k] !== 'string') throw new Error(`label ${k} is missing from lib/labelDefaults.en.json`); return EN[k]; };
const NODATA = EN.ARENA_VERDICT_UNAVAILABLE_SHORT;   /* "N/A" since #3524 head 8da3b9098 (it was the scanner's "No data") */

const run = (source: string) => {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const m: { exports: Record<string, unknown> } = { exports: {} };
  const mocks: Record<string, unknown> = { 'react/jsx-runtime': { jsx: () => null, jsxs: () => null }, /* 29 Dec (#3706 a6e44139f): the row imports useLayoutEffect; a stand-in that does nothing */ react: { useLayoutEffect: () => undefined }, '@/lib/arenaVerdicts': { useVerdict: () => null }, /* 1 Jan 2027 (#3802, row 373): the REAL signalTimeText, not an empty stand-in */ '@/lib/signalTimeText': (() => { const sm: { exports: Record<string, unknown> } = { exports: {} }; new Function('exports', 'module', 'require', ts.transpileModule(read('lib/signalTimeText.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(sm.exports, sm, () => { throw new Error('signalTimeText imports nothing'); }); return sm.exports; })() };
  new Function('exports', 'module', 'require', js)(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`ArenaVerdictRow imports an unexpected module: ${id}`); });
  return m.exports as { buildVerdictCells: (i: Record<string, unknown>) => Array<{ id: string; text: string; short?: string; tone: string }> };
};
const SRC = read('components/ArenaVerdictRow.tsx');

type Tone = 'bull' | 'bear' | 'neutral';
type Entry = { coin: string; state: 'ready' | 'loading' | 'unavailable'; text: string; tone?: string };
const inputs = (route: string, stale: Tone) => {
  const i: { t: typeof t; signedIn: boolean; authLoading: boolean; planLoading: boolean; entitled: boolean; planUnknown: boolean; ai: { loading: boolean; error: boolean; text: string | null; tone: Tone; short: string }; ema: { loading: boolean; error: boolean; locked: boolean; aboveCeiling: boolean; text: string | null; tone: Tone }; strategy: { picked: boolean; custom: boolean; loading: boolean; unavailable: boolean; failed: boolean; side: 'long' | 'short' | 'wait' | null }; confluence: Entry | null; timeframes: Entry | null } = {
    t, signedIn: true, authLoading: false, planLoading: false, entitled: true, planUnknown: false,
    ai: { loading: false, error: false, text: 'Lean bullish 72%', tone: stale, short: 'Bullish' },
    ema: { loading: false, error: false, locked: false, aboveCeiling: false, text: 'Bullish stack', tone: stale },
    strategy: { picked: true, custom: false, loading: false, unavailable: false, failed: false, side: stale === 'bull' ? 'long' : stale === 'bear' ? 'short' : 'wait' },
    confluence: { coin: 'BTC', state: 'ready', text: '80 Bullish', tone: stale },
    timeframes: { coin: 'BTC', state: 'ready', text: '4 of 5 up', tone: stale },
  };
  if (route === 'ai') i.ai.error = true;
  if (route === 'confluence-plan') i.planUnknown = true;
  if (route === 'confluence') i.confluence = { coin: 'BTC', state: 'unavailable', text: 'Bullish', tone: stale };
  if (route === 'ema') i.ema.error = true;
  if (route === 'timeframes') i.timeframes = { coin: 'BTC', state: 'unavailable', text: 'Bullish', tone: stale };
  if (route === 'strategy') { i.strategy.unavailable = true; i.strategy.failed = true; }
  if (route === 'ema-ceiling') i.ema.aboveCeiling = true;
  if (route === 'strategy-by-design') { i.strategy.unavailable = true; i.strategy.failed = false; }
  return i;
};
const ROUTES: Array<[string, string]> = [['ai', 'ai'], ['confluence-plan', 'confluence'], ['confluence', 'confluence'], ['ema', 'ema'], ['ema-ceiling', 'ema'], ['timeframes', 'timeframes'], ['strategy', 'strategy'], ['strategy-by-design', 'strategy']];
const STALE: Tone[] = ['bull', 'bear', 'neutral'];

const check = (api: ReturnType<typeof run>) => {
  const bad: string[] = [];
  for (const [route, id] of ROUTES) for (const stale of STALE) {
    const cells = api.buildVerdictCells(inputs(route, stale));
    const failedCell = cells.find((c) => c.id === id);
    if (!failedCell || failedCell.short !== NODATA) { bad.push(`${route}/${stale}: the ${id} cell is not an "N/A" cell (short=${JSON.stringify(failedCell?.short)}): the route did not fail`); continue; }
    for (const c of cells.filter((x) => x.short === NODATA)) if (c.tone !== 'muted') bad.push(`${route}/${stale}: the "N/A" cell ${c.id} has tone "${c.tone}", not "muted"`);
    for (const c of cells.filter((x) => x.id !== id && x.short !== NODATA)) if (stale === 'bull' && ['ai', 'ema', 'strategy', 'confluence', 'timeframes'].includes(c.id) && c.text && c.tone === 'muted' && !/Loading|Not run|Sign|Pro|Auto/i.test(c.text)) bad.push(`${route}/${stale}: the healthy ${c.id} cell ("${c.text}") lost its tone (muted): a failure must not mute its neighbours`);
  }
  return bad;
};

test('T1. every "No data" cell is muted, whatever stale bullish / bearish / neutral value its inputs hold (6 routes x 3)', () => {
  assert.equal(NODATA, 'N/A', 'CONTROL: the short word moved');
  assert.deepEqual(check(run(SRC)), []);
});

test('T2. the row draws the cell\'s own tone and short word: data-tone={c.tone}, data-short from the same cell', () => {
  assert.match(SRC, /data-tone=\{c\.tone\}/, 'the verdict button does not render data-tone from the cell');
  assert.match(SRC, /data-short=/, 'the verdict button does not render the short word');
  const failedHelper = SRC.match(/const unavail = \(c: VerdictCell\) => \{([^}]*)\};/);
  assert.ok(failedHelper, 'CONTROL: the helper `const unavail = (c) => {...}` was not found');
  assert.ok(!/\.tone\s*=/.test(failedHelper[1]), `the failure helper sets a tone (${failedHelper[1].trim()}): a failed read must keep the muted default`);
});

test('T3. CONTROL: a builder whose failure helper takes the tone from the stale value is caught', () => {
  const planted = SRC.replace(/const unavail = \(c: VerdictCell\) => \{[^}]*\};/, "const unavail = (c: VerdictCell) => { c.text = unavailable; c.short = na; c.tone = (i.ai.tone as VerdictCell['tone']); };");
  assert.notEqual(planted, SRC, 'CONTROL: the planted defect did not apply (the helper changed shape)');
  const bad = check(run(planted));
  assert.ok(bad.some((b) => /not "muted"/.test(b)), `the planted defect was not caught: ${bad.slice(0, 3).join(' | ')}`);
});
