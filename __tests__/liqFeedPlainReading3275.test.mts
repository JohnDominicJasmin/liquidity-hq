/* QA: PR #3275 (the Live Liquidations card's one-hour line states what happened, not a cause or a direction call). Text only, no picture (PM).
 *   F1 the card: the three states use the three new keys, the thresholds are unchanged (a side is "more" above 1.2 times the other), the warning icon is on the long line only, the old keys are no longer read
 *   F2 the rule, run: the truth table of the two expressions at the 1.2 edge, including nothing liquidated and a zero side
 *   F3 the words: the exact English, equal in both defaults files, registered, and plain (the hour named, no cause, no price call)
 *   F4 the held migration 20261215b: three keys x five languages in PROD and DEV, English equal to the defaults, no old key
 *   F5 the browser suite's label fixture carries the new sentences
 * WHAT THIS CANNOT PROVE: the card in a browser (PM: no picture for a text-only change). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const NEW = ['LIQ_FEED_BIAS_LONG_DOM2', 'LIQ_FEED_BIAS_SHORT_DOM2', 'LIQ_FEED_BIAS_BALANCED2'] as const;
const OLD = ['LIQ_FEED_BIAS_LONG_DOM', 'LIQ_FEED_BIAS_SHORT_DOM', 'LIQ_FEED_BIAS_BALANCED'] as const;

test('F1. the card uses the three new keys, keeps the 1.2 thresholds, shows the warning icon on the long line only, and reads no old key', () => {
  const src = strip(read('components/LiqFeed.tsx'));
  assert.ok(/\{longDom\s+&& <span style=\{\{ color: 'var\(--red\)', display: 'inline-flex', alignItems: 'center', gap: 5 \}\}><Warn \/> \{t\('LIQ_FEED_BIAS_LONG_DOM2'\)\}<\/span>\}/.test(src), 'the long line is not the new key with the warning icon');
  assert.ok(/\{shortDom && <span style=\{\{ color: 'var\(--green-2\)' \}\}>\{t\('LIQ_FEED_BIAS_SHORT_DOM2'\)\}<\/span>\}/.test(src), 'the short line is not the new key (and must have no icon)');
  assert.ok(/\{!longDom && !shortDom && <span style=\{\{ color: 'var\(--txt3\)' \}\}>\{t\('LIQ_FEED_BIAS_BALANCED2'\)\}<\/span>\}/.test(src), 'the balanced line is not the new key');
  assert.equal((src.match(/<Warn \/>/g) ?? []).length >= 1, true); const block = src.slice(src.indexOf('LIQ_FEED_BIAS_LONG_DOM2') - 260, src.indexOf('LIQ_FEED_BIAS_BALANCED2') + 80); assert.equal((block.match(/<Warn \/>/g) ?? []).length, 1, 'the warning icon is on more than the long line');
  for (const k of OLD) assert.equal(new RegExp(`'${k}'\\)`).test(src), false, `${k} is still read`);
  assert.ok(/const longDom\s+= stats\.longUsd\s+> stats\.shortUsd \* 1\.2;/.test(src) && /const shortDom\s+= stats\.shortUsd > stats\.longUsd\s+\* 1\.2;/.test(src), 'the 1.2 threshold changed');
});

test('F2. the rule, run: more than 1.2 times the other side; exactly 1.2 is balanced; nothing liquidated is balanced', () => {
  const src = strip(read('components/LiqFeed.tsx')); const l = /const longDom\s+= ([^;]+);/.exec(src)![1], s = /const shortDom\s+= ([^;]+);/.exec(src)![1];
  const run = (longUsd: number, shortUsd: number) => new Function('stats', `return [${l}, ${s}];`)({ longUsd, shortUsd }) as [boolean, boolean];
  const state = (a: number, b: number) => { const [lg, sh] = run(a, b); return lg ? 'long' : sh ? 'short' : 'balanced'; };
  for (const [a, b, want] of [[121, 100, 'long'], [120.0001, 100, 'long'], [120, 100, 'balanced'], [100, 100, 'balanced'], [100, 120, 'balanced'], [100, 120.0001, 'short'], [100, 121, 'short'], [0, 0, 'balanced'], [1, 0, 'long'], [0, 1, 'short'], [5e6, 1e6, 'long']] as const) assert.equal(state(a, b), want, `${a} vs ${b}`);
});

test('F3. the words: exact English, same in both defaults, registered, plain', () => {
  assert.equal(EN.LIQ_FEED_BIAS_LONG_DOM2, 'Longs liquidated more than shorts in the last hour'); assert.equal(EN.LIQ_FEED_BIAS_SHORT_DOM2, 'Shorts liquidated more than longs in the last hour'); assert.equal(EN.LIQ_FEED_BIAS_BALANCED2, 'Longs and shorts liquidated about equally in the last hour');
  const reg = strip(read('lib/labelKeys.ts'));
  for (const k of NEW) { assert.equal(REST[k], EN[k], `${k}: en and rest differ`); assert.ok(reg.includes(`'${k}'`), `${k} not registered`); assert.ok(/in the last hour$/.test(EN[k]), `${k} does not name the hour`); assert.ok(!/wreck|accelerat|price|flush|squeez|bullish|bearish|dump|pump|reversal|panic|momentum|signal/i.test(EN[k]), `${k} states a cause or a direction call: ${EN[k]}`); assert.ok(!/\{\w+\}/.test(EN[k])); }
  for (const k of OLD) assert.ok(reg.includes(`'${k}'`), `${k} was unregistered (other pages or the old held rows may still name it)`);
});

test('F4. the held migration 20261215b: three keys x five languages in PROD and DEV, English equals the defaults, no old key', () => {
  const f = readdirSync(new URL('supabase/migrations/', root)).find((x) => /^20261215b_labels_liq_feed_plain_reading\.sql$/.test(x)); assert.ok(f, 'CONTROL: the migration is missing');
  const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql), 'the header must say it is held');
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p);
  const parse = (b: string) => { const m = new Map<string, Map<string, string>>(); for (const r of b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { if (!m.has(r[1])) m.set(r[1], new Map()); const k = m.get(r[1])!; assert.equal(k.has(r[2]), false, `${r[1]}/${r[2]} twice`); k.set(r[2], r[3].replace(/''/g, "'")); } return m; };
  const prod = parse(sql.slice(p, d)), dev = parse(sql.slice(d));
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
    assert.deepEqual([...b.keys()].sort(), [...NEW].sort(), `${name}: keys`);
    for (const k of NEW) { const loc = b.get(k)!; assert.deepEqual([...loc.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${name} ${k}`); assert.equal(loc.get('en'), EN[k]); for (const [l, v] of loc) { assert.ok(v.trim().length > 0 && !/\{\w+\}/.test(v), `${k}/${l}`); if (l !== 'en') assert.notEqual(v, EN[k], `${k}/${l} was left English`); } }
    for (const k of NEW) { const three = ['ko', 'zh', 'ru', 'ar'].map((l) => b.get(k)!.get(l)!); assert.equal(new Set(three).size, 4, `${name} ${k}: two languages carry the same text`); }
  }
  for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${k}/${l} differs between PROD and DEV`);
});

test('F5. the browser suite\'s label fixture carries the new sentences', () => {
  const fx = (JSON.parse(read('qa/fixtures/proxy/labels.json')) as { body: Record<string, string> }).body;
  for (const k of NEW) assert.equal(fx[k], EN[k], `${k} is missing from, or differs in, the fixture`);
});
