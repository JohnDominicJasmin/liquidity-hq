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
const KEYS_SRC = read('lib/labelKeys.ts'), EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>, SQL = read('supabase/migrations/20261228f_labels_correlation_coin_view.sql');
const keysIn = (s: string) => new Set([...s.matchAll(/'(CORR_[A-Z0-9_]+)'/g)].map((m) => m[1]));
const appKeys = keysIn(KEYS_SRC), enKeys = new Set(Object.keys(EN).filter((k) => k.startsWith('CORR_')));
const [head, rest] = SQL.split('-- ===================== PROD =====================') as [string, string]; const [prod, dev] = rest.split('-- ===================== DEV =====================') as [string, string];
const rows = (block: string) => [...block.matchAll(/^\s*\('([A-Z0-9_]+)','(en|ko|ru|zh)','((?:[^']|'')*)'\)/gm)].map((m) => ({ k: m[1], l: m[2], v: m[3].replace(/''/g, "'") }));
const P = rows(prod), D = rows(dev);

test('L1. the 35 keys are the same in labelKeys, the en defaults and both migration blocks', () => {
  assert.equal(appKeys.size, 35, 'CONTROL: 35 CORR_ keys in lib/labelKeys.ts'); assert.deepEqual([...enKeys].sort(), [...appKeys].sort(), 'the en defaults and labelKeys differ');
  for (const [name, b] of [['PROD', P], ['DEV', D]] as const) assert.deepEqual([...new Set(b.map((r) => r.k))].sort(), [...appKeys].sort(), `the ${name} block and labelKeys differ`);
});

test('L2. each key has en, ko, ru, zh in each block, no empty value, the two blocks agree', () => {
  for (const [name, b] of [['PROD', P], ['DEV', D]] as const) {
    assert.equal(b.length, 35 * 4, `${name}: 140 rows expected (35 keys x 4 languages), found ${b.length}`);
    for (const k of appKeys) assert.deepEqual(b.filter((r) => r.k === k).map((r) => r.l).sort(), ['en', 'ko', 'ru', 'zh'], `${name}: ${k} must have exactly en, ko, ru, zh`);
    for (const r of b) assert.ok(r.v.trim().length > 0, `${name}: ${r.k} ${r.l} is empty`);
  }
  const key = (r: { k: string; l: string }) => `${r.k}|${r.l}`; const dm = new Map(D.map((r) => [key(r), r.v])); for (const r of P) assert.equal(dm.get(key(r)), r.v, `PROD and DEV differ at ${r.k} ${r.l}`);
  for (const r of P.filter((x) => x.l === 'en')) assert.equal(EN[r.k], r.v, `the migration's en value of ${r.k} differs from the en default`);
});

test('L3. the md5 of each value is the one the header lists', () => {
  const listed = new Map([...head.matchAll(/^--\s+(CORR_[A-Z0-9_]+) (en|ko|ru|zh) ([0-9a-f]{32})\s*$/gm)].map((m) => [`${m[1]}|${m[2]}`, m[3]])); assert.equal(listed.size, 140, `CONTROL: 140 md5 lines in the header, found ${listed.size}`);
  for (const r of P) assert.equal(createHash('md5').update(r.v).digest('hex'), listed.get(`${r.k}|${r.l}`), `the md5 of ${r.k} ${r.l} is not the header's`);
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
