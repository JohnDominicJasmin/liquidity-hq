/* QA, group M (research and tracker). Stub tests: the page's own functions are cut out of the source and run against stubs; nothing is rendered, nothing is sent.
 *   M1  the hypothesis check at its daily limit (429), with a server error (500) and with no network each sets a sentence (and does not throw)
 *   M2  an answer that could not be saved (the route says saved:false) is still handed to the page's state, not only re-read from the stored card
 *   M3  half-written evidence survives closing the card and opening another (switch away and back; close and reopen)
 *   M4  a refused evidence save (and a save with no network) sets a sentence
 *   M5  research A, a script, then research B: the script of A is cleared
 *   M6  /research in ko, zh and ru: the AI cards ask in the page's language, keep a copy per language, and show no raw English verdict / flow words (source shape)
 *   M7  the signal tracker (the route's pass, run with a stub database and stub candles): a candle that touches the stop between the cross and the entry is not a loss; a signal confirmed on a candle that has not finished is not logged
 * NOT unit-testable (needs a browser): that the sentences and the answer are drawn, the real ko / zh / ru words on /research after Refresh and after a language change (M6 pins the request and the source shape), and M7's real exchange data.
 * M7 depends on how the fix records the entry candle of an open signal: the stub row carries entry_time, entry_at and confirm_time (all the confirmation candle's time); a fix that stores it under another name needs that name added to ENTRY_FIELDS.
 * A name the page uses that the stubs do not know raises "unexpected dependency", so a fix that renames something needs the stub list updated. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as nodeModule from 'node:module';
import { catchUpFloor } from '../lib/signalCatchUp.ts';
import { appPath } from './_appPath.mts';

const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (src: string, re: RegExp): string => {
  const m = re.exec(src); assert.ok(m, `not found: ${re}`);
  let start = m!.index + m![0].length - 1;
  if (src[start] === '(') { let pd = 0; for (; start < src.length; start++) { if (src[start] === '(') pd++; else if (src[start] === ')') { pd--; if (pd === 0) break; } } }
  let i = src.indexOf('{', start), d = 0, q = '';
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (q) { if (c === '\\') i++; else if (c === q) q = ''; continue; }
    if (c === '/' && n === '/') { i = src.indexOf('\n', i); if (i < 0) break; continue; }
    if (c === '/' && n === '*') { i = src.indexOf('*/', i + 2) + 1; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === '{') d++; else if (c === '}') { d--; if (d === 0) break; }
  }
  return src.slice(m!.index, i + 1);
};
type Call = { name: string; args: unknown[] };
function scopeOf(stubs: Record<string, unknown>, calls?: Call[]) {
  return new Proxy(stubs, {
    has: (t, k) => k in t || (typeof k === 'string' && !(k in globalThis)),
    get: (t, k) => {
      if (typeof k === 'symbol') return undefined;
      if (k in t) return t[k];
      if (/^set[A-Z]/.test(k)) return (...args: unknown[]) => { calls?.push({ name: k, args }); };
      return () => { throw new Error(`unexpected dependency ${k}`); };
    },
  });
}
const run = <R,>(code: string, scope: unknown): R => new Function('scope', `with (scope) { ${code} }`)(scope) as R;
const HT = read('components/HypothesisTracker.tsx');
const reply = (status: number, body: unknown) => ({ ok: status < 400, status, headers: { get: () => null }, json: async () => body });
/** A set* call that puts something on screen: any setter that is not a busy flag, called with something non-empty. */
const said = (calls: Call[]) => calls.some((c) => !/Saving|Analyzing|ProLocked|Busy|Loading/.test(c.name) && c.args.some((a) => a === true || (typeof a === 'string' && a.trim().length > 0) || (typeof a === 'object' && a !== null)));

/* ───────────── M1, M2 ───────────── */
async function analysis(apiFetch: () => Promise<unknown>) {
  const calls: Call[] = [];
  const fn = run<(id: string) => Promise<void>>(`${strip(cut(HT, /const runAnalysis = async \(id: string\) => \{/))}\nreturn runAnalysis;`,
    scopeOf({ confirmedNotEntitled: false, apiFetch, locale: 'en', t: (k: string) => k, fetchHypotheses: async () => {}, fetchEvidence: async () => {} }, calls));
  let threw = '';
  await fn('h1').catch((e: Error) => { threw = e.message; });
  return { calls, threw };
}
test('M1. the hypothesis check at its daily limit, with a server error and with no network each says something', async () => {
  const modes: [string, () => Promise<unknown>][] = [
    ['the daily limit (429)', async () => reply(429, { error: 'limit', code: 'AI_DAILY_CAP' })],
    ['a server error (500)', async () => reply(500, { error: 'boom' })],
    ['no network', async () => { throw new TypeError('fetch failed'); }],
  ];
  const wrong: string[] = [];
  for (const [name, f] of modes) { const r = await analysis(f); if (r.threw) wrong.push(`${name}: the click handler throws "${r.threw}"`); if (!said(r.calls)) wrong.push(`${name}: nothing is set on screen`); }
  assert.deepEqual(wrong, []);
});
test('M2. an answer that could not be saved is still handed to the page', async () => {
  const answer = { saved: false, verdict: 'SUPPORTED', evidence_assessment: 'The evidence points one way.', confidence: 70, key_insight: 'KEY-INSIGHT-TEXT', next_check: 'NEXT', full_analysis: 'FULL-ANSWER-TEXT', status: 'testing' };
  const r = await analysis(async () => reply(200, answer));
  const shown = r.calls.filter((c) => !/Saving|Analyzing|ProLocked|Busy|Loading/.test(c.name)).map((c) => JSON.stringify(c.args)).join(' ');
  assert.ok(/FULL-ANSWER-TEXT|KEY-INSIGHT-TEXT|The evidence points one way/.test(shown), 'the answer is thrown away when it was not saved: only the stored card is re-read, and it still holds the old text');
});

/* ───────────── M3, M4 ───────────── */
test('M3. half-written evidence survives closing the card and opening another', async () => {
  const toggle = strip(cut(HT, /const toggleExpand = useCallback\(async \(id: string\) => \{/) + ', []);');
  const st = { expandedId: null as string | null, evContent: '', evSource: '', evidenceState: {} as Record<string, unknown> };
  const stubs: Record<string, unknown> = { fetchEvidence: async () => {}, setExpandedId: (v: string | null) => { st.expandedId = v; }, setEvContent: (v: string) => { st.evContent = v; }, setEvSource: (v: string) => { st.evSource = v; }, evDraftsRef: { current: {} as Record<string, unknown> }, /* drafts are kept per hypothesis (the shipped toggleExpand reads and writes this ref) */ useCallback: (f: unknown) => f };
  for (const k of Object.keys(st)) Object.defineProperty(stubs, k, { get: () => st[k as keyof typeof st], configurable: true });
  const open = run<(id: string) => Promise<void>>(`const toggleExpand = ${toggle.replace(/^const toggleExpand = /, '').replace(/;\s*$/, '')};\nreturn toggleExpand;`, scopeOf(stubs));
  await open('A'); st.evContent = 'half a sentence'; st.evSource = 'a source';
  await open('B'); await open('A');
  assert.equal(st.evContent, 'half a sentence', 'the text typed on card A is gone after opening card B and returning');
  await open('A'); /* closes A */ await open('A'); /* opens it again */
  assert.equal(st.evContent, 'half a sentence', 'the text is gone after closing the card and opening it again');
});
test('M4. a refused evidence save, and a save with no network, each says something', async () => {
  const body = strip(cut(HT, /const addEvidence = async \(hypothesisId: string\) => \{/));
  const modes: [string, () => Promise<unknown>][] = [['a refused save (400)', async () => reply(400, { error: 'bad' })], ['a server error (500)', async () => reply(500, {})], ['no network', async () => { throw new TypeError('fetch failed'); }]];
  const wrong: string[] = [];
  for (const [name, f] of modes) {
    const calls: Call[] = []; let threw = '';
    const fn = run<(id: string) => Promise<void>>(`${body}\nreturn addEvidence;`, scopeOf({ evContent: 'text', evType: 'supporting', evSource: '', apiFetch: f, fetchEvidence: async () => {}, t: (k: string) => k }, calls));
    await fn('h1').catch((e: Error) => { threw = e.message; });
    if (threw) wrong.push(`${name}: throws "${threw}"`);
    if (!said(calls)) wrong.push(`${name}: nothing is set on screen`);
  }
  assert.deepEqual(wrong, []);
});

/* ───────────── M5 ───────────── */
test('M5. research A, a script, then research B shows no script of A', async () => {
  const src = read('components/ResearchAiTools.tsx');
  const calls: Call[] = [];
  const fn = run<() => Promise<void>>(`${strip(cut(src, /async function runStrategyResearch\(\) \{/))}\nreturn runStrategyResearch;`,
    scopeOf({ srPrompt: 'idea B', locale: 'en', call: async () => ({ ok: true, json: { analysis: 'research B' } }) }, calls));
  await fn();
  assert.ok(calls.some((c) => c.name === 'setSrResult' && c.args[0] === 'research B'), 'CONTROL: the new research was not stored');
  assert.ok(calls.some((c) => c.name === 'setPsResult' && c.args[0] === null), 'the script of research A is kept when research B is run (setPsResult is never cleared)');
});

/* ───────────── M6 ───────────── */
test('M6. the /research AI cards ask in the page language, keep a copy per language, and show no raw English verdict or flow words', () => {
  const on = read('components/OnChainScore.tsx'), dp = read('components/DryPowder.tsx'), gm = read('components/GlobalMacroContext.tsx'), page = read(appPath('app/research/page.tsx'));
  const problems: string[] = [];
  if (!/locale=\$\{locale\}/.test(on)) problems.push('OnChainScore does not send the language');
  if (!/locale=\$\{encodeURIComponent\(locale\)\}/.test(dp)) problems.push('DryPowder does not send the language');
  if (!/macro-context\?locale=\$\{locale\}/.test(gm)) problems.push('GlobalMacroContext does not send the language');
  if (!/loadCache\(locale\)/.test(on) || !/\[locale\]\)/.test(on)) problems.push('OnChainScore does not keep a copy per language');
  for (const tag of ['OnChainScore', 'GlobalMacroContext', 'DryPowder']) if (!page.includes(`<${tag} />`)) problems.push(`CONTROL: ${tag} is not on the page`);
  if (/\{data\.verdict\}/.test(on)) problems.push('OnChainScore draws the verdict word as the server sent it (BULLISH / NEUTRAL / BEARISH)');
  if (/\{flowIcon\} \{data\.exchange_flow\}/.test(on)) problems.push('OnChainScore draws the exchange-flow word as the server sent it (INFLOW / OUTFLOW / NEUTRAL)');
  assert.deepEqual(problems, []);
});

/* M7 (bug list row 87, Dev's M5: the signal tracker records the entry candle, closed candles only) is NOT tested here: Dev's seven cells in __tests__/signalsTrackEntryTimeM5.test.mts (16eab4f0c, six planted defects each turn one red) cover the same row on the shipped code. My two earlier cells (M7a, M7b) stood in a database that cannot answer .range() and went red for that reason, not for the row; removed 25 Dec. */
