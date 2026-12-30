/* QA: PR #3055 (142fa / 142fb / 142fc on #2962: server refusals worded by the page, in the reader's language).
 *   A1 the Arena read's catch: PLAN_UNKNOWN / UNAVAILABLE -> plan sentence, MARKET_UNAVAILABLE, COIN_REQUIRED each get their own label, with Try again (readCanRetry) and never the server's line; a dropped connection has its sentence
 *   A2 lib/grok: those four codes are thrown as codes (the server English is dropped), a TypeError becomes READ_DROPPED after the timeout check, a timeout stays READ_TIMEOUT
 *   A3 labels: every new key in en and rest defaults and registered, AI_ERR_UNAVAILABLE ends "in a few minutes."
 *   A4 every label the PR adds has a reader (a first run found four that had none; Dev wired three and dropped ARENA_READ_LIMIT)
 *   A5 the held migrations 20261210b, c, k: keys x five locales in PROD and DEV, the English rows equal the defaults, placeholders survive in every language
 * WHAT THIS CANNOT PROVE: the screens (Arena with the market feed refused, Briefing at its limit or with a forced 502/504) in a browser. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p: string) => readFileSync(new URL(p, root), 'utf8').replace(/\r\n/g, '\n');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const REST = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
const NEW_KEYS = ['ARENA_READ_DROPPED', 'ARENA_READ_PLAN_UNKNOWN', 'ARENA_READ_MARKET_UNAVAILABLE', 'ARENA_READ_COIN_REQUIRED', 'BRIEFING_EMPTY', 'BRIEFING_TOO_SLOW', 'BRIEFING_LIMIT'];

test('A1. the Arena read words each refusal itself, with Try again, and a dropped connection has its own sentence', () => {
  const src = strip(read('app/(main)/arena/page.tsx'));
  const i = src.indexOf("const sentence = code === "); assert.ok(i > 0, 'CONTROL: the refusal mapping is not on the page');
  const blk = src.slice(i, i + 700);
  assert.ok(/code === 'PLAN_UNKNOWN' \|\| code === 'UNAVAILABLE' \? 'ARENA_READ_PLAN_UNKNOWN'/.test(blk), 'PLAN_UNKNOWN / UNAVAILABLE no longer map to the plan sentence');
  assert.ok(/code === 'UNAVAILABLE' && \(e as \{ charged\?: boolean \}\)\.charged === false \? 'AI_ERR_UNAVAILABLE'/.test(blk), 'a refusal that says charged: false no longer gets the our-fault sentence');
  assert.ok(/code === 'MARKET_UNAVAILABLE' \? 'ARENA_READ_MARKET_UNAVAILABLE'/.test(blk) && /code === 'COIN_REQUIRED' \? 'ARENA_READ_COIN_REQUIRED'/.test(blk), 'a refusal lost its own sentence');
  assert.ok(/setReadCanRetry\(true\);\s*setReadError\(t\(sentence\)\);\s*setReadProLocked\(false\);\s*return;/.test(blk), 'the refusal must offer Try again, show our sentence and not lock the reader out as a Pro gap');
  assert.ok(/code === 'READ_DROPPED'\) \{\s*setReadCanRetry\(true\);\s*setReadError\(t\(droppedReadKey\(\)\)\);\s*setReadProLocked\(false\);\s*return;/.test(src), 'a dropped connection is not worded with Try again');
  assert.equal(EN.ARENA_READ_COIN_REQUIRED.includes('Reload'), false, 'the sentence asks for a reload again');
});

test('A2. lib/grok drops the server English for the four refusals and turns a dropped connection into a code', () => {
  const src = strip(read('lib/grok.ts'));
  assert.ok(/err\.code === 'PLAN_UNKNOWN' \|\| err\.code === 'UNAVAILABLE' \|\| err\.code === 'MARKET_UNAVAILABLE' \|\| err\.code === 'COIN_REQUIRED'\) \{\s*throw Object\.assign\(new Error\(err\.code\), \{ code: err\.code, usage: err\.usage, charged: err\.charged \}\);/.test(src), 'a refusal is not thrown as its bare code');
  const t = src.indexOf("e.name === 'TimeoutError'"), d = src.indexOf("e instanceof TypeError");
  assert.ok(t > 0 && d > t, 'CONTROL / ORDER: the timeout check must come before the dropped-connection check');
  assert.ok(/throw Object\.assign\(new Error\('READ_DROPPED'\), \{ code: 'READ_DROPPED' \}\);/.test(src), 'READ_DROPPED is not thrown');
  assert.ok(/throw Object\.assign\(new Error\('READ_TIMEOUT'\), \{ code: 'READ_TIMEOUT' \}\)/.test(src), 'a timeout no longer carries its code');
  assert.ok(src.slice(src.indexOf('e instanceof TypeError')).includes('throw e;'), 'any other failure must still be rethrown');
});

test('A3. the labels exist in both defaults files and are registered; the unavailable line says a time, not "later"', () => {
  const reg = strip(read('lib/labelKeys.ts'));
  for (const k of NEW_KEYS) { assert.ok(EN[k], `${k} missing from the en defaults`); assert.equal(REST[k], EN[k], `${k} differs between en and rest defaults`); assert.ok(reg.includes(`'${k}'`), `${k} is not registered`); }
  assert.match(EN.AI_ERR_UNAVAILABLE, /Try again in a few minutes\.$/); /* RE-ANCHORED for #3282: dev moved AI_ERR_UNAVAILABLE to the critical defaults and out of the rest list */ assert.equal(REST.AI_ERR_UNAVAILABLE, undefined, 'AI_ERR_UNAVAILABLE is back in the rest list'); assert.equal((JSON.parse(read('lib/labelDefaults.critical.json')) as Record<string, string>).AI_ERR_UNAVAILABLE, EN.AI_ERR_UNAVAILABLE); assert.ok(!/later/.test(EN.AI_ERR_UNAVAILABLE));
  assert.ok(/\{resetTime\}/.test(EN.BRIEFING_LIMIT), 'the reset time placeholder is gone'); assert.equal(EN.ARENA_READ_LIMIT, undefined, 'ARENA_READ_LIMIT came back (it had no reader; the Arena says the limit through aiErrorText)');
});

test('A4. every label this PR adds is read somewhere', () => {
  const files: string[] = []; const walk = (rel: string) => { for (const e of readdirSync(new URL(rel, root), { withFileTypes: true })) { if (e.name === 'node_modules' || e.name.startsWith('.')) continue; const p = rel + e.name; if (e.isDirectory()) walk(p + '/'); else if (/\.(ts|tsx)$/.test(e.name) && !/labelKeys\.ts$/.test(e.name)) files.push(p); } };
  for (const d of ['app/', 'components/', 'lib/']) walk(d);
  const body = files.map((f) => strip(read(f))).join('\n');
  const unread = NEW_KEYS.filter((k) => !new RegExp(`['"\`]${k}['"\`]`).test(body));
  assert.deepEqual(unread, [], `FINDING: defined, registered and translated but read by no code (the page falls to another line): ${unread.join(', ')}`);
});

test('A5. the held migrations: keys x five locales in PROD and DEV, English equals the defaults, placeholders survive', () => {
  const want: Array<[string, string[]]> = [['20261210c_labels_arena_read_dropped.sql', ['ARENA_READ_DROPPED']],
    ['20261210k_labels_server_refusals.sql', ['AI_ERR_UNAVAILABLE', 'ARENA_READ_COIN_REQUIRED', 'ARENA_READ_MARKET_UNAVAILABLE', 'ARENA_READ_PLAN_UNKNOWN', 'BRIEFING_EMPTY', 'BRIEFING_LIMIT', 'BRIEFING_TOO_SLOW']]];
  const place = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const [f, keys] of want) {
    assert.ok(readdirSync(new URL('supabase/migrations/', root)).includes(f), `CONTROL: ${f} is missing`);
    const sql = read(`supabase/migrations/${f}`); assert.ok(/NOT YET APPLIED TO ANY DATABASE/.test(sql), `${f}: the header must say it is held`);
    const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV'); assert.ok(p >= 0 && d > p, `${f}: PROD/DEV markers`);
    const parse = (b: string) => { const m = new Map<string, Map<string, string>>(); for (const r of b.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { if (!m.has(r[1])) m.set(r[1], new Map()); const k = m.get(r[1])!; assert.equal(k.has(r[2]), false, `${f} ${r[1]}/${r[2]} twice`); k.set(r[2], r[3].replace(/''/g, "'")); } return m; };
    const prod = parse(sql.slice(p, d)), dev = parse(sql.slice(d));
    for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) {
      assert.deepEqual([...b.keys()].sort(), [...keys].sort(), `${f} ${name}: keys`);
      for (const k of keys) { const loc = b.get(k)!; assert.deepEqual([...loc.keys()].sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${f} ${name} ${k}: locales`); assert.equal(loc.get('en'), EN[k], `${f} ${name} ${k}: the stored English differs from the default`); for (const [l, v] of loc) { assert.ok(v.trim().length > 0, `${k}/${l} empty`); assert.equal(place(v), place(EN[k]), `${f} ${name} ${k}/${l}: placeholders ${place(EN[k])} -> ${place(v)}`); } }
    }
    for (const [k, loc] of prod) for (const [l, v] of loc) assert.equal(dev.get(k)?.get(l), v, `${f} ${k}/${l} differs between PROD and DEV`);
  }
});

test('A6. the Briefing words its own failures: the daily limit with the reset time, 504 and the 50 s timeout as too slow, a code-less 502 as empty; the server English is never shown', () => {
  const src = strip(read('components/BriefingTerminal.tsx')); const i = src.indexOf("data.code === 'RATE_LIMIT'"); assert.ok(i > 0, 'CONTROL: the briefing error mapping is not there');
  const blk = src.slice(i, i + 700);
  assert.ok(/data\.code === 'RATE_LIMIT'\s*\? t\('BRIEFING_LIMIT', \{ resetTime: nextResetLocalTime\((locale)?\) \}\)/.test(blk), 'the daily limit does not use BRIEFING_LIMIT with the reset time');
  assert.ok(/res\.status === 504\s*\? t\('BRIEFING_TOO_SLOW'\)/.test(blk), '504 is not "too slow"');
  assert.ok(/res\.status === 502 && !data\.code\s*\? t\('BRIEFING_EMPTY'\)/.test(blk), 'a code-less 502 is not "empty"');
  /* RE-ANCHORED for #3642 (row 215): the mapper also gets the route's own word on the refund as a sixth argument, so a cut-short or mismatched briefing says "given back" only when it was; the fallback is now undefined (the mapper's generic line with the code), not "Unknown error" */
  assert.ok(/apiErrorText\(t, res\.status, data\.code, data\.error, undefined, data\.refunded === true\)/.test(blk), 'any other failure no longer goes through the shared mapper (its own generic line with the code, no "Unknown error") with the refund flag');
  assert.ok(/e instanceof Error && e\.name === 'TimeoutError' \? 'BRIEFING_TOO_SLOW' : 'BRIEFING_UNKNOWN_ERROR'/.test(src), 'the browser timeout is not "too slow", or a network failure is not the unknown line');
  assert.ok(!/setBriefErr\(data\.error/.test(src) && !/setBriefErr\(e\.message/.test(src), 'the server or exception text reaches the screen');
});
