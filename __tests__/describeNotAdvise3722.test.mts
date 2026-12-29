/* QA: #3722 (row 255) "the calculators, the Arena chat starter and the explain questions describe instead of advising". The unit asserts of the PR's "How to test" (4) and Dev's two exact forms; no browser.
 *   B1  break-even is ONE function: fmtBreakeven(1) is '50.0' and fmtBreakeven(1.2) is '45.5'; calcRiskReward(100, 90, 110, x).breakevenWR equals breakevenWinRate(1) for any win rate x; the Position Sizer's R:R (lib/positionSizer.ts rrRatio = tpDist / stopDist) gives the same
 *       number as the card's for entry 100, stop 90, target 110 / 112 (50.0 / 45.5), and R:R 2 gives no low line; both components print the line through fmtBreakeven(<their R:R>) under the 1.5 limit, with the new key, and the replaced keys are no longer used
 *   B2  NO ENGLISH LINE IN ko, zh, ru: for every row of the 23 new keys, with {placeholders}, arrows, "R:R" and "USDT" removed, no [A-Za-z] remains (the indicator names inside {list} are passed in by the caller and are the one approved exception)
 *   B3  the migration is what its header says: 92 rows (23 keys x en, ko, ru, zh), every key in all four languages, the same {placeholders} in every language, each value's md5 equals the one the header lists, en equals the shipped default (lib/labelDefaults.en.json) and every key is in lib/labelKeys.ts
 *   B4  the questions are BUILT from labels: buildSignalPrompt and buildConditionPrompt (cut out of components/EMASignal.tsx and run) with a label function that returns a marker per key: every line is a marker or the card's own label and reading; no literal English is left; the three questions and the three asks are there; with a card line passed in, it is carried as the card shows it
 *   B5  nothing asks what to do with a trade: the English texts of the new keys have no "buy", "sell", "enter", "skip", "worth taking", "should I", "best entry", "trade or wait"; the Arena chat starter is built from ARENA_CHAT_PROMPT_NO_RESULT2 (+ ARENA_CHAT_PROMPT_INDICATORS with {list}) and the old starter key is no longer used
 * NOT PROVEN HERE: that the rows are applied in a database, what the chat answers, how the lines look on the page (a browser look: PM), the real translations' quality. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as nodeModule from 'node:module';
import { breakevenWinRate, fmtBreakeven, calcRiskReward } from '../lib/riskReward.ts';
import { calcPositionSize } from '../lib/positionSizer.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/* ── B1 ── */
test('B1a. one break-even function: R:R 1 is 50.0, R:R 1.2 is 45.5', () => {
  assert.equal(breakevenWinRate(1), 50); assert.equal(fmtBreakeven(1), '50.0'); assert.equal(fmtBreakeven(1.2), '45.5'); assert.equal(fmtBreakeven(2), '33.3');
  assert.ok(Math.abs(breakevenWinRate(1.2) - 100 / 2.2) < 1e-12);
});
test('B1b. the card and the sizer give the same break-even for the same R:R (entry 100, stop 90, target 110 / 112)', () => {
  for (const [tp, want] of [[110, '50.0'], [112, '45.5']] as const) {
    const card = calcRiskReward(100, 90, tp, 40); const sizer = calcPositionSize(1000, 1, 100, 90, tp);
    assert.ok(card && sizer && sizer.rrRatio != null, `no result for target ${tp}`);
    assert.equal(fmtBreakeven(card!.rr), want, `card, target ${tp}`); assert.equal(fmtBreakeven(sizer!.rrRatio!), want, `sizer, target ${tp}`);
    assert.equal(card!.breakevenWR, breakevenWinRate(card!.rr), 'the card\'s own Breakeven Win Rate row is the same function');
  }
  for (const wr of [0, 33, 50, 99, 150]) assert.equal(calcRiskReward(100, 90, 110, wr)!.breakevenWR, breakevenWinRate(1), `win rate ${wr}`);
  const two = calcRiskReward(100, 90, 120, 50)!; assert.equal(two.rr, 2); assert.ok(two.rr >= 1.5, 'R:R 2 is not under the low line');
  assert.ok(calcPositionSize(1000, 1, 100, 90, 120)!.rrRatio! >= 1.5);
});
test('B1c. both components print the line through fmtBreakeven with the new key, under the same 1.5 limit; the replaced keys are gone', () => {
  const card = read('components/RiskRewardCalc.tsx'), sizer = read('components/PositionSizer.tsx');
  assert.match(card, /result\.rr < 1\.5[\s\S]{0,200}t\('CALC_RR_WARN_LOW_RR2', \{ breakeven: fmtBreakeven\(result\.rr\) \}\)/, 'the card\'s low R:R line');
  assert.match(sizer, /result\.rrRatio != null && result\.rrRatio < 1\.5[\s\S]{0,200}t\('CALC_RR_WARN_LOW_RR2', \{ breakeven: fmtBreakeven\(result\.rrRatio\) \}\)/, 'the sizer\'s low R:R line');
  for (const [name, src] of [['card', card], ['sizer', sizer]] as const) { assert.doesNotMatch(src, /CALC_RR_WARN_LOW_RR'|CALC_SIZER_WARN_LOW_RR/, `${name} still uses a replaced key`); }
  assert.match(card, /breakevenWR|Breakeven/, 'the card keeps its own Breakeven Win Rate row');
});

/* ── B2, B3: the migration ── */
const MIG_DIR = new URL('../supabase/migrations/', import.meta.url);
const migFile = readdirSync(MIG_DIR).find((f) => /^20261229a_labels_describe_not_advise\.sql$/.test(f));
const SQL = migFile ? read(`supabase/migrations/${migFile}`) : '';
const rows = [...SQL.matchAll(/\(\s*'([A-Z0-9_]+)'\s*,\s*'(en|ko|ru|zh)'\s*,\s*'((?:[^']|'')*)'\s*\)/g)].map((m) => ({ key: m[1], loc: m[2], val: m[3].replace(/''/g, "'") }));
const byKey = new Map<string, Record<string, string>>(); const seen = new Map<string, number>();
for (const r of rows) { const k = `${r.key}|${r.loc}`; seen.set(k, (seen.get(k) ?? 0) + 1); (byKey.get(r.key) ?? byKey.set(r.key, {}).get(r.key)!)[r.loc] = r.val; }
const KEYS = [...byKey.keys()];
test('B3a. CONTROL: the migration is there and holds 23 keys, each in four languages', () => {
  assert.ok(migFile, 'supabase/migrations/20261229a_labels_describe_not_advise.sql not found'); assert.equal(KEYS.length, 23, `keys: ${KEYS.length}`);
  for (const k of KEYS) assert.deepEqual(Object.keys(byKey.get(k)!).sort(), ['en', 'ko', 'ru', 'zh'], `${k} is not in all four languages`);
  /* the file carries a PROD block and a DEV block: each row twice, never more, never once */
  for (const [k, n] of seen) assert.equal(n, 2, `${k} appears ${n} times (a PROD block and a DEV block: twice)`);
  assert.equal(rows.length, 92 * 2, `rows in the file: ${rows.length} (92 per block)`);
});
test('B2. ko, zh and ru: no English letter is left in any of the 23 texts', () => {
  const bad: string[] = [];
  for (const [k, v] of byKey) for (const loc of ['ko', 'zh', 'ru'] as const) {
    const rest = v[loc].replace(/\{[a-zA-Z]+\}/g, '').replace(/R:R/g, '').replace(/USDT/g, '').replace(/[↗↘▲▼→←↔⏸✓✗·]/g, '');
    const left = rest.match(/[A-Za-z]+/g); if (left) bad.push(`${k} ${loc}: ${left.join(' ')}`);
  }
  assert.deepEqual(bad, []);
  /* CONTROL: the check fires on English: the en rows themselves are full of letters */
  assert.ok(/[A-Za-z]/.test(byKey.get('EMA_EXPLAIN_SIGNAL_Q1')!.en), 'the check would not see an English line');
});
test('B3b. the same {placeholders} in every language, each md5 as the header lists it, en = the shipped default, every key registered', () => {
  const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join(',');
  const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
  const listed = new Map<string, string>(); for (const m of SQL.matchAll(/^--\s+([A-Z0-9_]+) (en|ko|ru|zh) ([0-9a-f]{32})\s*$/gm)) listed.set(`${m[1]}|${m[2]}`, m[3]);
  assert.equal(listed.size, 92, `md5 lines in the header: ${listed.size}`);
  const en = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>; const keysTs = read('lib/labelKeys.ts'); const rest = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
  const wrong: string[] = [];
  for (const [k, v] of byKey) {
    for (const loc of ['ko', 'ru', 'zh'] as const) if (ph(v[loc]) !== ph(v.en)) wrong.push(`${k} ${loc}: placeholders ${ph(v[loc])} against en ${ph(v.en)}`);
    for (const loc of ['en', 'ko', 'ru', 'zh'] as const) { const want = listed.get(`${k}|${loc}`); if (want !== md5(v[loc])) wrong.push(`${k} ${loc}: md5 ${md5(v[loc])} against the header ${want}`); }
    if (en[k] !== v.en) wrong.push(`${k}: en default "${String(en[k]).slice(0, 40)}" differs from the migration`);
    if (rest[k] !== v.en) wrong.push(`${k}: labelDefaults.rest.json differs from the en text`);
    if (!keysTs.includes(`'${k}'`)) wrong.push(`${k}: not in lib/labelKeys.ts`);
  }
  assert.deepEqual(wrong, []);
});

/* ── B4: the prompts are built from labels ── */
const strip = (nodeModule as unknown as { stripTypeScriptTypes: (code: string) => string }).stripTypeScriptTypes;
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
const EMA = read('components/EMASignal.tsx');
const fnSrc = strip(`${cut(EMA, /function buildSignalPrompt\([\s\S]*?\): string \{/)}\n${cut(EMA, /function buildConditionPrompt\([\s\S]*?\): string \{/)}`);
const scope = { currencyPrefix: () => '', fmt: (n: number | null) => String(n) };
const build = new Function('scope', `with (scope) { ${fnSrc}\nreturn { buildSignalPrompt, buildConditionPrompt }; }`)(scope) as {
  buildSignalPrompt: (t: (k: string, v?: Record<string, unknown>) => string, s: unknown, coin: string, tf: string, label: string, phase: string, cond: (c: { label: string; detail: string }) => { label: string; detail: string }) => string;
  buildConditionPrompt: (t: (k: string, v?: Record<string, unknown>) => string, label: string, pass: boolean | null, detail: string, coin: string, tf: string) => string;
};
const marker = (k: string) => `⟦${k}⟧`; const used: string[] = []; const varsOf = new Map<string, Record<string, unknown> | undefined>();
const tMark = (k: string, v?: Record<string, unknown>) => { used.push(k); varsOf.set(k, v); return marker(k); };
const lettersLeft = (text: string) => text.replace(/⟦[A-Z0-9_]+⟧/g, '').replace(/§[0-9]+/g, '').match(/[A-Za-z]+/g) ?? [];
test('B4a. the signal question is built from labels, line by line; the card\'s own names and readings are carried as they are', () => {
  used.length = 0;
  const signal = { conditions: [{ label: 'a', detail: 'b', pass: true }, { label: 'c', detail: 'd', pass: false }, { label: 'e', detail: 'f', pass: null }], sl: 1.5, tp: 2.5 };
  const text = build.buildSignalPrompt(tMark, signal, 'btc', '4h', '§1', '§2', () => ({ label: '§3', detail: '§4' }));
  assert.deepEqual(lettersLeft(text), [], `a line is not from a label: ${JSON.stringify(text)}`);
  for (const k of ['EMA_EXPLAIN_SIGNAL_INTRO', 'EMA_EXPLAIN_LINE_COIN', 'EMA_EXPLAIN_LINE_SIGNAL', 'EMA_EXPLAIN_LINE_PHASE', 'EMA_EXPLAIN_LINE_CONDITIONS', 'EMA_EXPLAIN_LINE_SLTP', 'EMA_EXPLAIN_ASK3_SIMPLY', 'EMA_EXPLAIN_SIGNAL_Q1', 'EMA_EXPLAIN_SIGNAL_Q2', 'EMA_EXPLAIN_SIGNAL_Q3']) assert.ok(used.includes(k), `${k} is not used`);
  assert.ok(text.includes('§3') && text.includes('§4'), 'a check\'s name and reading as the card shows them are in the question');
  assert.equal((text.match(/✓/g) ?? []).length, 1); assert.equal((text.match(/✗/g) ?? []).length, 1);
  used.length = 0; build.buildSignalPrompt(tMark, { conditions: [], sl: null, tp: null }, 'btc', '4h', '§1', '§2', () => ({ label: '§3', detail: '§4' }));
  assert.equal(used.includes('EMA_EXPLAIN_LINE_SLTP'), false, 'no stop/target line without a stop and a target');
});
test('B4b. the check question is built from labels', () => {
  for (const pass of [true, false, null]) {
    used.length = 0; const text = build.buildConditionPrompt(tMark, '§1', pass, '§2', 'btc', '4h');
    assert.deepEqual(lettersLeft(text), [], `pass ${pass}: ${JSON.stringify(text)}`);
    for (const k of ['EMA_EXPLAIN_COND_INTRO', 'EMA_EXPLAIN_LINE_COIN', 'EMA_EXPLAIN_LINE_STATUS', 'EMA_EXPLAIN_LINE_VALUE', 'EMA_EXPLAIN_ASK3', 'EMA_EXPLAIN_COND_Q1', 'EMA_EXPLAIN_COND_Q2', 'EMA_EXPLAIN_COND_Q3', pass === true ? 'EMA_EXPLAIN_STATUS_PASSING' : pass === false ? 'EMA_EXPLAIN_STATUS_FAILING' : 'EMA_EXPLAIN_STATUS_NOT_YET']) assert.ok(used.includes(k), `pass ${pass}: ${k} is not used`);
    assert.equal(varsOf.get('EMA_EXPLAIN_LINE_VALUE')?.value, '§2', 'the card\'s reading is handed to the value line'); assert.equal(varsOf.get('EMA_EXPLAIN_COND_INTRO')?.label, '§1', 'the card\'s name of the check is handed to the intro');
  }
});
test('B4c. CONTROL: the letters check fires on a hard-coded English line', () => {
  assert.notDeepEqual(lettersLeft(`${marker('X')}\nExplain this signal to me`), []);
});

/* ── B5 ── */
test('B5a. the English texts of the new keys do not tell the reader what to do with a trade', () => {
  const advice = /\b(buy|sell|enter|skip|should i|worth taking|best entry|trade or wait|go long|go short)\b/i; const hits: string[] = [];
  for (const [k, v] of byKey) if (advice.test(v.en)) hits.push(`${k}: ${v.en}`);
  assert.deepEqual(hits, []);
  assert.ok(advice.test('should I trade or wait: best entry'), 'CONTROL: the pattern fires on the old wording');
});
test('B5b. the Arena chat starter is built from the new keys and the old keys are not used', () => {
  const page = read('app/(main)/arena/page.tsx');
  assert.match(page, /t\('ARENA_CHAT_PROMPT_NO_RESULT2', \{ coin: selectedCoin\.toUpperCase\(\) \}\)/); assert.match(page, /t\('ARENA_CHAT_PROMPT_INDICATORS', \{ list: describeSelection\(selection\)!? \}\)/);
  assert.doesNotMatch(page, /ARENA_CHAT_PROMPT_NO_RESULT'/, 'the old starter key is still used'); assert.doesNotMatch(page, /I am weighing these indicators/, 'the English sentence is still in the page');
  assert.match(byKey.get('ARENA_CHAT_PROMPT_NO_RESULT2')!.en, /trend[\s\S]*levels[\s\S]*bias[\s\S]*invalidate/i); assert.match(byKey.get('ARENA_CHAT_PROMPT_INDICATORS')!.en, /\{list\}/);
});
