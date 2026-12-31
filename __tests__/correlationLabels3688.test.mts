/* QA, PR #3688: the 35 CORR_* texts of the new Correlation page exist where they must, in all four languages, and the migration that carries them only adds.
 *   L1  the keys in lib/labelKeys.ts, the en defaults and BOTH blocks of the migration are the same 35, none missing, none extra
 *   L2  every key has en, ko, ru and zh in each block (no Arabic: the four languages of the product), no empty value, the PROD and the DEV block hold the same values
 *   L3  the md5 of each value equals the one the migration's header lists (a value edited without its header line, or the reverse, is caught)
 *   L4  the migration holds no drop, delete, truncate or update: upserts only; the PROD block writes lhq_labels and the DEV block lhq_dev_labels, never the other one
 *   L5  the existing keys the page reuses are still defined (CORRELATION_RANGE_*, CORRELATION_LOAD_FAILED, COMMON_TRY_AGAIN)
 * Every check is shown red by a planted change in the PR comment. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEYS_SRC = read('lib/labelKeys.ts'), EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, SQL = read('supabase/migrations/20261228f_labels_correlation_coin_view.sql'), SQL2 = read('supabase/migrations/20261230i_labels_explanations_match_the_numbers.sql');
const keysIn = (s: string) => new Set([...s.matchAll(/'(CORR_[A-Z0-9_]+)'/g)].map((m) => m[1]));
const appKeys = keysIn(KEYS_SRC), enKeys = new Set(Object.keys(EN).filter((k) => k.startsWith('CORR_')));
const [head, rest] = SQL.split('-- ===================== PROD =====================') as [string, string]; const [prod, dev] = rest.split('-- ===================== DEV =====================') as [string, string];
const rows = (block: string) => [...block.matchAll(/^\s*\('([A-Z0-9_]+)','(en|ko|ru|zh)','((?:[^']|'')*)'\)/gm)].map((m) => ({ k: m[1], l: m[2], v: m[3].replace(/''/g, "'") }));
const P = rows(prod), D = rows(dev);
/* BATCH L (30 Dec): 20261230i adds four CORR_ keys and rewrites CORR_SAY_AVG; the old migration keeps its own 35 + 8 rows and its md5 lines (the check does not get weaker: it is kept as it was, and the new file is checked beside it). */
const NEW_KEYS = ['CORR_SAY_CLOSELY', 'CORR_SAY_MOSTLY', 'CORR_SAY_PARTLY', 'CORR_SAY_LITTLE'], CHANGED_KEYS = [...NEW_KEYS, 'CORR_SAY_AVG'];
const [head2, rest2] = SQL2.split('-- ===================== PROD =====================') as [string, string]; const [prod2, dev2] = rest2.split('-- ===================== DEV =====================') as [string, string];
const P2 = rows(prod2).filter((r) => r.k.startsWith('CORR_')), D2 = rows(dev2).filter((r) => r.k.startsWith('CORR_'));
const SEO_KEYS = ['SEO_CORRELATION_TITLE', 'SEO_CORRELATION_P1', 'SEO_CORRELATION_P2', 'SEO_CORRELATION_Q2', 'SEO_CORRELATION_Q3', 'SEO_CORRELATION_A3', 'SEO_CORRELATION_Q4', 'SEO_CORRELATION_A4'];   /* the help text under the page, rewritten for the coin view */
const OLD_CORR = [...appKeys].filter((k) => !NEW_KEYS.includes(k));
const ALL_KEYS = [...OLD_CORR, ...SEO_KEYS];   /* what the old migration holds */

test('L1. the 39 keys (35 + 4 of batch L) are the same in labelKeys, the en defaults and the migration blocks', () => {
  assert.equal(appKeys.size, 39, 'CONTROL: 39 CORR_ keys in lib/labelKeys.ts'); assert.equal(OLD_CORR.length, 35, 'CONTROL: the old migration holds 35 of them');
  for (const [name, b] of [['PROD', P2], ['DEV', D2]] as const) assert.deepEqual([...new Set(b.map((r) => r.k))].sort(), [...CHANGED_KEYS].sort(), `the 20261230i ${name} block holds other CORR_ keys than the four new ones and CORR_SAY_AVG`); assert.deepEqual([...enKeys].sort(), [...appKeys].sort(), 'the en defaults and labelKeys differ');
  for (const [name, b] of [['PROD', P], ['DEV', D]] as const) assert.deepEqual([...new Set(b.map((r) => r.k))].sort(), [...ALL_KEYS].sort(), `the ${name} block holds other keys than the 35 CORR_ texts and the 8 SEO_CORRELATION_ texts`);
});

test('L2. each key has en, ko, ru, zh in each block, no empty value, the two blocks agree', () => {
  for (const [name, b] of [['PROD', P], ['DEV', D]] as const) {
    assert.equal(b.length, ALL_KEYS.length * 4, `${name}: ${ALL_KEYS.length * 4} rows expected (43 keys x 4 languages), found ${b.length}`);
    for (const k of ALL_KEYS) assert.deepEqual(b.filter((r) => r.k === k).map((r) => r.l).sort(), ['en', 'ko', 'ru', 'zh'], `${name}: ${k} must have exactly en, ko, ru, zh`);
    for (const r of b) assert.ok(r.v.trim().length > 0, `${name}: ${r.k} ${r.l} is empty`);
  }
  const key = (r: { k: string; l: string }) => `${r.k}|${r.l}`; const dm = new Map(D.map((r) => [key(r), r.v])); for (const r of P) assert.equal(dm.get(key(r)), r.v, `PROD and DEV differ at ${r.k} ${r.l}`);
  for (const r of P.filter((x) => x.l === 'en' && x.k.startsWith('CORR_') && !CHANGED_KEYS.includes(x.k))) assert.equal(EN[r.k], r.v, `the migration's en value of ${r.k} differs from the en default`);
  /* batch L: the new file, PROD and DEV blocks, five keys x four languages, and the latest row of each is the en default */
  for (const [name, b] of [['20261230i PROD', P2], ['20261230i DEV', D2]] as const) { assert.equal(b.length, CHANGED_KEYS.length * 4, `${name}: ${CHANGED_KEYS.length * 4} CORR_ rows expected, found ${b.length}`); for (const k of CHANGED_KEYS) assert.deepEqual(b.filter((r) => r.k === k).map((r) => r.l).sort(), ['en', 'ko', 'ru', 'zh'], `${name}: ${k} must have exactly en, ko, ru, zh`); for (const r of b) assert.ok(r.v.trim().length > 0, `${name}: ${r.k} ${r.l} is empty`); }
  const dm2 = new Map(D2.map((r) => [`${r.k}|${r.l}`, r.v])); for (const r of P2) assert.equal(dm2.get(`${r.k}|${r.l}`), r.v, `20261230i: PROD and DEV differ at ${r.k} ${r.l}`);
  for (const r of P2.filter((x) => x.l === 'en')) assert.equal(EN[r.k], r.v, `the latest en value of ${r.k} (20261230i) differs from the en default`);
});

test('L3. the md5 of each value is the one the header lists', () => {
  const listed = new Map([...head.matchAll(/^--\s+((?:CORR|SEO_CORRELATION)_[A-Z0-9_]+) (en|ko|ru|zh) ([0-9a-f]{32})\s*$/gm)].map((m) => [`${m[1]}|${m[2]}`, m[3]])); assert.equal(listed.size, ALL_KEYS.length * 4, `CONTROL: ${ALL_KEYS.length * 4} md5 lines in the header, found ${listed.size}`);
  for (const r of P) assert.equal(createHash('md5').update(r.v).digest('hex'), listed.get(`${r.k}|${r.l}`), `the md5 of ${r.k} ${r.l} is not the header's`);
  /* batch L: the same for the CORR_ rows of 20261230i (its header lists many other keys; the CORR_ ones are looked up) */
  const listed2 = new Map([...head2.matchAll(/^--\s+(CORR_[A-Z0-9_]+) (en|ko|ru|zh) ([0-9a-f]{32})\s*$/gm)].map((m) => [`${m[1]}|${m[2]}`, m[3]])); assert.equal(listed2.size, CHANGED_KEYS.length * 4, `CONTROL: ${CHANGED_KEYS.length * 4} CORR_ md5 lines in the 20261230i header, found ${listed2.size}`);
  for (const r of P2) assert.equal(createHash('md5').update(r.v).digest('hex'), listed2.get(`${r.k}|${r.l}`), `20261230i: the md5 of ${r.k} ${r.l} is not the header's`);
});

test('L4. upserts only, each block on its own table', () => {
  const code = SQL.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
  assert.ok(!/\b(drop|delete|truncate|update|alter)\b/i.test(code.replace(/'(?:[^']|'')*'/g, "''").replace(/on conflict \(key, locale\) do update set/gi, '')), 'the migration drops, deletes, truncates, updates or alters');
  assert.match(prod, /insert into lhq_labels \(key, locale, value\) values/); assert.match(dev, /insert into lhq_dev_labels \(key, locale, value\) values/);
  assert.ok(!/lhq_dev_labels/.test(prod) && !/\blhq_labels\b/.test(dev), 'a block writes the other project\'s table'); assert.match(prod, /on conflict \(key, locale\) do update/i); assert.match(dev, /on conflict \(key, locale\) do update/i);
});

test('L5. the existing keys the page reuses are still defined', () => {
  for (const k of ['CORRELATION_RANGE_24H', 'CORRELATION_RANGE_7D', 'CORRELATION_RANGE_30D', 'CORRELATION_LOAD_FAILED', 'COMMON_TRY_AGAIN']) { const alt = k; assert.ok(KEYS_SRC.includes(`'${alt}'`) || Object.keys(EN).includes(alt), `the key ${alt} is no longer defined`); }
});

test('L6. the help text under the page describes THIS page, in all four languages: nothing about an index strip, a matrix, a heatmap or the least correlated pairs; the tab title is the new one', () => {
  /* PM 28 Dec (aed4886e5): the old page had a strip (dollar index, S&P 500, gold, USD/JPY), a matrix / heatmap and a "least correlated pairs" list; none of these exists on the coin view. Words per language written here, not read from the app. */
  const banned: Record<string, RegExp> = {
    en: /heat\s?map|dollar index|DXY|S&P|USD\/JPY|least[- ]correlated|matrix|strip/i,
    ko: /히트\s?맵|달러\s?인덱스|달러\s?지수|S&P|USD\/JPY|엔|상관관계가 가장 낮은|가장 낮은 상관|매트릭스|행렬|띠/,
    ru: /тепловая карта|тепловой карт|индекс доллара|индекс USD|S&P|USD\/JPY|наименее коррелир|матриц|полоск/i,
    zh: /热力图|热图|美元指数|标普|S&P|USD\/JPY|相关性最低|最不相关|矩阵|指数条/,
  };
  for (const r of P.filter((x) => SEO_KEYS.includes(x.k))) assert.ok(!banned[r.l].test(r.v), `${r.k} ${r.l} still talks about the old page: "${r.v.slice(0, 80)}"`);
  /* CONTROL: the detector fires on the old wording, in every language */
  assert.ok(banned.en.test('The strip shows the dollar index and a heatmap'), 'CONTROL en'); assert.ok(banned.ko.test('달러 인덱스'), 'CONTROL ko'); assert.ok(banned.ru.test('тепловая карта'), 'CONTROL ru'); assert.ok(banned.zh.test('热力图'), 'CONTROL zh');
  for (const k of SEO_KEYS) assert.ok(!/heatmap|dollar index|least correlated/i.test(EN[k] ?? ''), `the en default of ${k} still talks about the old page`);
  const layout = read('app/(main)/correlation/layout.tsx'); assert.match(layout, /title: 'Crypto Correlation: Which Coins Move Together'/, 'the tab title changed'); assert.ok(!/heatmap/i.test(layout), 'the route metadata still says heatmap');
});
