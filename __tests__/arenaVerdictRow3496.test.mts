/* QA: the Arena desktop layout (#3496, owner-approved 2026-12-22, spec on #1263): the verdict row in the page header and the store behind it.
 * The real source is transpiled and run (typescript transpileModule), with the English label defaults as `t`.
 *   V1 five cells, in order AI read, Confluence, EMA ribbon, Timeframes, Strategy; each targets an `arena-panel-*` id that exists exactly once in the page source; only EMA and Strategy open the Signals tab first
 *   V2 EVERY STATE SAYS SO IN PLAIN WORDS and none shows a guess: loading, not run yet, unavailable, signed out, Pro-only, plan unknown, no strategy picked
 *   V3 a verdict that is there is passed through word for word, with its tone; Confluence shows words only (no number)
 *   V4 the store: an entry is for one coin (another coin's counts as nothing), a newer panel's entry is not cleared by an older one, and an unchanged publish does not wake the readers
 *   V5 the labels the row needs exist in the English defaults and are all different words */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const t = (k: string) => { if (typeof EN[k] !== 'string') throw new Error(`label ${k} is missing from lib/labelDefaults.en.json`); return EN[k]; };
const transpile = (rel: string) => ts.transpileModule(read(rel), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
const load = (rel: string, mocks: Record<string, unknown>) => { const m: { exports: Record<string, unknown> } = { exports: {} }; new Function('exports', 'module', 'require', transpile(rel))(m.exports, m, (id: string) => { if (id in mocks) return mocks[id]; throw new Error(`${rel} imports an unexpected module: ${id}`); }); return m.exports; };

type Entry = { coin: string; state: 'ready' | 'loading' | 'unavailable'; text: string; tone?: string };
type Cell = { id: string; label: string; text: string; tone: string; target: string; tab?: string };
const row = load('components/ArenaVerdictRow.tsx', { 'react/jsx-runtime': { jsx: () => null, jsxs: () => null }, /* 29 Dec (#3706 a6e44139f): the row imports useLayoutEffect (the phone fit); a stand-in that does nothing, the pure functions under test do not use it */ react: { useLayoutEffect: () => undefined }, '@/lib/arenaVerdicts': { useVerdict: () => null }, /* 1 Jan 2027 (#3802, row 373): the REAL signalTimeText, not an empty stand-in */ '@/lib/signalTimeText': load('lib/signalTimeText.ts', {}) }) as { buildVerdictCells: (i: Record<string, unknown>) => Cell[] };

const base = () => ({
  t, signedIn: true, authLoading: false, planLoading: false, entitled: true, planUnknown: false,
  ai: { loading: false, error: false, text: null as string | null, tone: 'neutral' },
  ema: { loading: false, error: false, locked: false, aboveCeiling: false, text: null as string | null, tone: 'neutral' },
  strategy: { picked: false, loading: false, unavailable: false, side: null as 'long' | 'short' | 'wait' | null },
  confluence: null as Entry | null, timeframes: null as Entry | null,
});
const cells = (over: (i: ReturnType<typeof base>) => void) => { const i = base(); over(i); const c = row.buildVerdictCells(i); return Object.fromEntries(c.map((x) => [x.id, x])) as Record<string, Cell>; };
const W = { loading: EN.ARENA_VERDICT_LOADING, unavailable: EN.ARENA_VERDICT_UNAVAILABLE, notRun: EN.ARENA_VERDICT_NOT_RUN, signIn: EN.ARENA_VERDICT_SIGN_IN, pro: EN.ARENA_VERDICT_PRO, auto: EN.ARENA_VERDICT_AUTO };

test('V1. five cells in order, each aimed at one panel that exists once; only EMA and Strategy open the Signals tab', () => {
  const list = row.buildVerdictCells(base());
  assert.deepEqual(list.map((c) => c.id), ['ai', 'confluence', 'ema', 'timeframes', 'strategy']);
  assert.deepEqual(list.map((c) => c.label), [EN.ARENA_VERDICT_AI, EN.ARENA_VERDICT_CONFLUENCE, EN.ARENA_VERDICT_EMA, EN.ARENA_VERDICT_TIMEFRAMES, EN.ARENA_VERDICT_STRATEGY]);
  assert.deepEqual(list.map((c) => c.target), ['arena-panel-ai-read', 'arena-panel-confluence', 'arena-panel-ema', 'arena-panel-timeframes', 'arena-panel-strategy']);
  assert.deepEqual(list.filter((c) => c.tab).map((c) => `${c.id}:${c.tab}`), ['ema:signals', 'strategy:signals']);
  const src = ['app/(main)/arena/page.tsx', 'components/ConfluenceScore.tsx', 'components/EMASignal.tsx', 'components/MultiTFAlignment.tsx', 'components/StrategyPanel.tsx'].map(read).join('\n');
  for (const c of list) assert.equal((src.match(new RegExp(`id="${c.target}"`, 'g')) ?? []).length, 1, `${c.target} must exist exactly once in the page source (the click scrolls to it)`);
  assert.match(read('components/ArenaVerdictRow.tsx'), /data-arena-part="verdict-row"/);
});

test('V2. every state says so in plain words; none shows a guess', () => {
  // AI read
  assert.equal(cells((i) => { i.authLoading = true; }).ai.text, W.loading, 'auth still loading');
  assert.equal(cells((i) => { i.signedIn = false; }).ai.text, W.signIn, 'signed out');
  assert.equal(cells((i) => { i.ai.loading = true; }).ai.text, W.loading, 'read running');
  assert.equal(cells((i) => { i.ai.error = true; }).ai.text, W.unavailable, 'read failed');
  assert.equal(cells(() => {}).ai.text, W.notRun, 'no read run yet');
  assert.equal(cells((i) => { i.signedIn = false; i.ai.text = 'Lean bearish 45%'; }).ai.text, W.signIn, 'a signed-out visitor never sees a cached read');
  // Confluence
  assert.equal(cells((i) => { i.authLoading = true; }).confluence.text, W.loading);
  assert.equal(cells((i) => { i.planLoading = true; }).confluence.text, W.loading, 'plan still being read: neither Pro nor Free is claimed');
  assert.equal(cells((i) => { i.planUnknown = true; }).confluence.text, W.unavailable, 'plan unknown: no claim either way');
  assert.equal(cells((i) => { i.entitled = false; }).confluence.text, W.pro, 'Free: it says Pro, never a score');
  assert.equal(cells(() => {}).confluence.text, W.loading, 'nothing published yet');
  assert.equal(cells((i) => { i.confluence = { coin: 'btc', state: 'unavailable', text: '' }; }).confluence.text, W.unavailable);
  assert.equal(cells((i) => { i.confluence = { coin: 'btc', state: 'loading', text: 'Bullish' }; }).confluence.text, W.loading, 'a loading entry never shows its (old) words');
  assert.equal(cells((i) => { i.entitled = false; i.confluence = { coin: 'btc', state: 'ready', text: 'Bullish', tone: 'bull' }; }).confluence.text, W.pro, 'Free never sees the Pro verdict even if one was published');
  // EMA ribbon
  assert.equal(cells((i) => { i.ema.aboveCeiling = true; i.ema.text = 'Bullish'; }).ema.text, W.unavailable, 'timeframe above the ceiling');
  assert.equal(cells((i) => { i.ema.locked = true; i.ema.text = 'Bullish'; }).ema.text, W.pro, 'coin locked');
  assert.equal(cells((i) => { i.ema.error = true; }).ema.text, W.unavailable);
  assert.equal(cells((i) => { i.ema.loading = true; i.ema.text = 'Bullish'; }).ema.text, W.loading, 'loading hides an old verdict');
  assert.equal(cells(() => {}).ema.text, W.loading, 'no words yet');
  // Timeframes
  assert.equal(cells(() => {}).timeframes.text, W.loading);
  assert.equal(cells((i) => { i.timeframes = { coin: 'btc', state: 'unavailable', text: '' }; }).timeframes.text, W.unavailable);
  // Strategy
  assert.equal(cells(() => {}).strategy.text, W.auto, 'none picked: Auto (the read chooses), no side invented');
  assert.equal(cells((i) => { i.strategy.picked = true; i.strategy.unavailable = true; }).strategy.text, W.unavailable);
  assert.equal(cells((i) => { i.strategy.picked = true; i.strategy.loading = true; i.strategy.side = 'long'; }).strategy.text, W.loading, 'loading hides an old side');
  assert.equal(cells((i) => { i.strategy.picked = true; }).strategy.text, W.loading, 'no side yet is Loading, never Wait');
  for (const c of Object.values(cells(() => {}))) assert.ok(c.text.length > 0 && !/undefined|NaN|null|\[object/i.test(c.text), `${c.id} text is "${c.text}"`);
});

test('V3. a verdict that is there is shown word for word with its tone; Confluence is words only', () => {
  const c = cells((i) => {
    i.ai.text = 'Lean bearish 45%'; i.ai.tone = 'bear';
    i.confluence = { coin: 'btc', state: 'ready', text: 'Lean bullish', tone: 'bull' };
    i.ema.text = 'Bullish'; i.ema.tone = 'bull';
    i.timeframes = { coin: 'btc', state: 'ready', text: 'Mixed', tone: 'warn' };
    i.strategy.picked = true; i.strategy.side = 'short';
  });
  assert.deepEqual([c.ai.text, c.ai.tone], ['Lean bearish 45%', 'bear']);
  assert.deepEqual([c.confluence.text, c.confluence.tone], ['Lean bullish', 'bull']);
  assert.ok(!/-?\d/.test(c.confluence.text), 'Confluence shows words, not a score (owner 2026-12-22)');
  assert.deepEqual([c.ema.text, c.ema.tone], ['Bullish', 'bull']);
  assert.deepEqual([c.timeframes.text, c.timeframes.tone], ['Mixed', 'warn']);
  assert.deepEqual([c.strategy.text, c.strategy.tone], [EN.ARENA_LINE_SHORT, 'bear']);
  const tone = (side: 'long' | 'wait') => cells((i) => { i.strategy.picked = true; i.strategy.side = side; }).strategy;
  assert.deepEqual([tone('long').text, tone('long').tone, tone('wait').text, tone('wait').tone], [EN.ARENA_LINE_LONG, 'bull', EN.ARENA_LINE_WAIT, 'neutral']);
  const noTone = cells((i) => { i.confluence = { coin: 'btc', state: 'ready', text: 'Mixed' }; });
  assert.equal(noTone.confluence.tone, 'neutral', 'a published verdict without a tone is neutral, not muted (muted = no verdict)');
});

test('V4. the store: one coin per entry, an older panel does not clear a newer one, an unchanged publish is silent', () => {
  let subscribe: ((l: () => void) => () => void) | null = null;
  const react = { useSyncExternalStore: (sub: (l: () => void) => () => void, snap: () => unknown) => { subscribe = sub; return snap(); } };
  const store = load('lib/arenaVerdicts.ts', { react }) as { publishVerdict: (s: string, e: Entry) => void; clearVerdict: (s: string, coin: string) => void; useVerdict: (s: string, coin: string) => Entry | null };
  store.useVerdict('confluence', 'btc'); let wakes = 0; const off = subscribe!(() => { wakes++; });
  const read = (slot: string, coin: string) => store.useVerdict(slot, coin);
  assert.equal(read('confluence', 'btc'), null, 'nothing published');
  store.publishVerdict('confluence', { coin: 'btc', state: 'ready', text: 'Bullish', tone: 'bull' });
  assert.equal(read('confluence', 'btc')?.text, 'Bullish');
  assert.equal(read('confluence', 'eth'), null, 'an entry for another coin counts as nothing: the coin just left never shows');
  assert.equal(read('timeframes', 'btc'), null, 'slots are separate');
  store.clearVerdict('confluence', 'eth');
  assert.equal(read('confluence', 'btc')?.text, 'Bullish', 'a clear for a coin that is not the published one does nothing (a newer panel replaced it)');
  store.publishVerdict('confluence', { coin: 'eth', state: 'loading', text: '' });
  store.clearVerdict('confluence', 'btc');
  assert.equal(read('confluence', 'eth')?.state, 'loading', 'the old btc panel unmounting must not remove the new eth entry');
  store.clearVerdict('confluence', 'eth');
  assert.equal(read('confluence', 'eth'), null, 'the owner of the entry clears it');
  wakes = 0; const e1: Entry = { coin: 'btc', state: 'ready', text: 'Bullish', tone: 'bull' };
  store.publishVerdict('timeframes', e1); assert.equal(wakes, 1, 'a new entry wakes the readers once');
  store.publishVerdict('timeframes', { ...e1 }); assert.equal(wakes, 1, 'the same entry again is silent (an effect that publishes every render must not loop)');
  store.publishVerdict('timeframes', { ...e1, text: 'Bearish' }); assert.equal(wakes, 2, 'a changed entry wakes them');
  store.publishVerdict('timeframes', { ...e1, text: 'Bearish', tone: 'warn' }); assert.equal(wakes, 3, 'a tone-only change wakes them (the chip colour must follow)');
  off();
  store.publishVerdict('timeframes', { ...e1, text: 'Mixed' }); assert.equal(wakes, 3, 'an unsubscribed reader is not woken');
});

test('V5. the labels the row needs exist and are different words', () => {
  const keys = ['ARENA_VERDICT_ROW_LABEL', 'ARENA_VERDICT_AI', 'ARENA_VERDICT_CONFLUENCE', 'ARENA_VERDICT_EMA', 'ARENA_VERDICT_TIMEFRAMES', 'ARENA_VERDICT_STRATEGY', 'ARENA_VERDICT_LOADING', 'ARENA_VERDICT_NOT_RUN', 'ARENA_VERDICT_UNAVAILABLE', 'ARENA_VERDICT_SIGN_IN', 'ARENA_VERDICT_PRO', 'ARENA_VERDICT_AUTO', 'ARENA_LINE_LONG', 'ARENA_LINE_SHORT', 'ARENA_LINE_WAIT'];
  for (const k of keys) assert.ok(typeof EN[k] === 'string' && EN[k].trim().length > 0, `${k} missing or empty`);
  const states = [EN.ARENA_VERDICT_LOADING, EN.ARENA_VERDICT_NOT_RUN, EN.ARENA_VERDICT_UNAVAILABLE, EN.ARENA_VERDICT_SIGN_IN, EN.ARENA_VERDICT_PRO, EN.ARENA_VERDICT_AUTO];
  assert.equal(new Set(states).size, states.length, 'two states share one word, so the row could not tell them apart');
  const reg = read('lib/labelKeys.ts'); for (const k of keys) assert.ok(reg.includes(`'${k}'`) || reg.includes(`"${k}"`), `${k} is not in the label registry`);
});

test('V6. EVERY UNAVAILABLE CELL CARRIES ITS SHORT FORM (#3524, PM 26 Dec: on a phone the CSS shows only data-short, "N/A"; a cell without it shows the long word and breaks the row at 320 px in Russian)', () => {
  const N_A = EN.ARENA_VERDICT_UNAVAILABLE_SHORT; assert.ok(N_A && N_A !== W.unavailable, 'CONTROL: the short form exists and differs from the long word');
  const want = (c: Cell & { short?: string }, what: string) => { assert.equal(c.text, W.unavailable, `${what}: the cell must say the long word`); assert.equal(c.short, N_A, `${what}: the unavailable cell has no short form`); };
  want(cells((i) => { i.ai.error = true; }).ai, 'AI read error');
  want(cells((i) => { i.planUnknown = true; }).confluence, 'Confluence with the plan unknown');
  want(cells((i) => { i.confluence = { coin: 'btc', state: 'unavailable', text: '' }; }).confluence, 'Confluence unavailable');
  want(cells((i) => { i.ema.error = true; }).ema, 'EMA ribbon error');
  want(cells((i) => { i.ema.aboveCeiling = true; }).ema, 'EMA ribbon above the ceiling');
  want(cells((i) => { i.timeframes = { coin: 'btc', state: 'unavailable', text: '' }; }).timeframes, 'Timeframes unavailable');
  want(cells((i) => { i.strategy.picked = true; i.strategy.unavailable = true; }).strategy, 'Strategy unavailable');
});
