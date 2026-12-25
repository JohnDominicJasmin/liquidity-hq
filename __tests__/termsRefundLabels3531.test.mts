/* QA: PR #3531, the two refund sentences the owner approved on 2026-10-23 (#1630 comment 6363621333, "Approve as drafted") are written to the Terms, section Termination. Pure file checks on
 * supabase/migrations/20261223b_labels_terms_termination_refund.sql (nothing is applied by this test).
 *   T1 the file does ONE thing: one insert into lhq_labels (PROD block) and one into lhq_dev_labels (DEV block), each with the one key TERMS_SECTION_TERMINATION_BODY x en/ko/zh/ru/ar, each `on conflict (key, locale) do update`; no delete, drop, update, alter
 *   T2 the PROD block and the DEV block carry the same five values
 *   T3 English: equals the shipped default (lib/labelDefaults.en.json, so the code and the row agree), keeps the old text first, and ends with the owner's two sentences word for word, each once
 *   T4 the five values are the ones the PR published (md5 per locale): a changed word anywhere fails here, and so does a row nobody reviewed
 *   T5 ko / zh / ru / ar: not the English text, still carry the name LiquidityHQ (the old stored text is kept, the translation is added after it), no placeholder words
 *   T6 /terms and /refund agree: the refund page says the same two things (service withdrawn entirely: the unused portion is refunded; ended for a breach: the current billing period is not)
 * WHAT THIS CANNOT PROVE: that the old text kept in ko / zh / ru / ar equals what is stored on production now (PM checks the md5 on both databases before applying), or how the translations read to a native speaker. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FILE = 'supabase/migrations/20261223b_labels_terms_termination_refund.sql';
const KEY = 'TERMS_SECTION_TERMINATION_BODY';
const sql = read(FILE);
const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');
const parts = sql.split(/^-- =+ (PROD|DEV) =+$/m);
/* RE-ANCHORED 2026-12-25 (#3589, PM release review): the file also carries ONE other row per project, REFUND_SECTION_BILLING_ERRORS_BODY2 in ru (`extra`), and the ru and zh TERMINATION rows were corrected; every other key or language is still a failure */
const KEY2 = 'REFUND_SECTION_BILLING_ERRORS_BODY2';
const blocks: Record<string, { table: string; rows: Record<string, string>; extra: Record<string, string>; text: string }> = {};
for (let i = 1; i < parts.length; i += 2) {
  const text = parts[i + 1];
  const rows: Record<string, string> = {}, extra: Record<string, string> = {};
  for (const m of text.matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)) { assert.ok(m[1] === KEY || m[1] === KEY2, `another key in the ${parts[i]} block: ${m[1]}`); (m[1] === KEY ? rows : extra)[m[2]] = m[3].replace(/''/g, "'"); }
  blocks[parts[i]] = { table: (text.match(/insert into (\w+)/) ?? [])[1], rows, extra, text };
}
const EN_DEFAULT = (JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>)[KEY];
const S1 = 'If we terminate or suspend your account for a breach of these Terms, you are not entitled to a refund of the current billing period.';
const S2 = 'If we withdraw the service entirely, we will refund the unused portion of any period you have paid for.';
const LOCALES = ['ar', 'en', 'ko', 'ru', 'zh'];
const MD5: Record<string, string> = { en: '2db06b0c26992d5a81569e8b9c9abc4f', ar: '10bfea6f7db48bc634be39651ecaf046', ko: '58d36c363e10c0adc4eeefcc10fddca0', ru: 'b2b09c574dd50ab3c092aa5ebf9a1af9', zh: '838d537f618f760991434deb076bd397' };
const MD5_EXTRA_RU = '1d03b60f5efba312b48cda43d1353be3';

test('T1. one insert per project, one key, five languages, nothing else', () => {
  assert.deepEqual(Object.keys(blocks).sort(), ['DEV', 'PROD']);
  assert.equal(blocks.PROD.table, 'lhq_labels');
  assert.equal(blocks.DEV.table, 'lhq_dev_labels');
  for (const b of ['PROD', 'DEV']) {
    assert.deepEqual(Object.keys(blocks[b].rows).sort(), LOCALES, `${b}: the locales`); assert.deepEqual(Object.keys(blocks[b].extra), ['ru'], `${b}: the one extra row is ${KEY2} in ru`);
    assert.match(blocks[b].text, /on conflict \(key, locale\) do update set value = excluded\.value, updated_at = now\(\);\s*$/, `${b}: the upsert clause`);
  }
  const code = sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n').replace(/\('[A-Z0-9_]+','[a-z]{2}','(?:[^']|'')*'\)/g, '(row)');
  assert.deepEqual([...code.matchAll(/\b(insert|update|delete|drop|alter|truncate|create|grant|revoke)\b/gi)].map((m) => m[1].toLowerCase()), ['insert', 'update', 'insert', 'update'], 'only the two upserts may run (the update is the on-conflict clause)');
});

test('T2. the PROD block and the DEV block carry the same five values', () => {
  assert.deepEqual(blocks.PROD.rows, blocks.DEV.rows); assert.deepEqual(blocks.PROD.extra, blocks.DEV.extra);
});

test('T3. English equals the shipped default, keeps the old text first and ends with the two approved sentences once each', () => {
  const en = blocks.PROD.rows.en;
  assert.equal(en, EN_DEFAULT, 'the row and the code default differ: the page would change when the row is deleted');
  assert.ok(en.startsWith('We reserve the right to suspend or terminate your access to LiquidityHQ at any time, with or without notice, for any reason including violation of these terms. Upon termination, your right to use the Platform ceases immediately.'));
  assert.equal(en.split(S1).length - 1, 1); assert.equal(en.split(S2).length - 1, 1);
  assert.ok(en.endsWith(`${S1} ${S2}`), 'the two sentences are not last, in the approved order, one space apart');
});

test('T4. the five values are the ones the PR published (md5)', () => {
  for (const l of LOCALES) assert.equal(md5(blocks.PROD.rows[l]), MD5[l], `${l} differs from the reviewed value`);
  assert.equal(md5(blocks.PROD.extra.ru), MD5_EXTRA_RU, `${KEY2} ru differs from the reviewed value`);
});

test('T7. the PM release-review corrections: ru says the unused part of a paid period is paid back as money, zh has no stray space after the full stop, and the ru billing-errors row exists', () => {
  assert.ok(blocks.PROD.rows.ru.includes('вернём деньги за неиспользованную часть'), 'ru: the unused part is not paid back as money');
  assert.ok(!/。 /.test(blocks.PROD.rows.zh), 'zh: a stray space after a full stop is back');
  assert.ok(blocks.PROD.extra.ru.length > 120 && !/TODO|TBD|lorem|XXX|\?\?\?/i.test(blocks.PROD.extra.ru), `${KEY2} ru is a placeholder or too short`);
});

test('T5. the other four languages keep the old text, add the translation, and are not placeholders', () => {
  for (const l of ['ko', 'zh', 'ru', 'ar']) {
    const v = blocks.PROD.rows[l];
    assert.notEqual(v, blocks.PROD.rows.en, `${l} is the English text`);
    assert.ok(v.includes('LiquidityHQ'), `${l}: the stored text (which names the service) is gone`);
    assert.ok(v.length >= 120, `${l}: ${v.length} characters is too short for the old text plus two sentences`);
    assert.doesNotMatch(v, /TODO|TBD|lorem|XXX|\?\?\?/i, `${l}: a placeholder`);
    assert.ok(!/[A-Za-z]{12,}/.test(v.replace(/LiquidityHQ|https?:\/\/\S+/g, '')), `${l}: a long English word is left in the translation`);
  }
});

test('T6. /terms and /refund say the same two things', () => {
  const refund = (JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>).REFUND_SECTION_BILLING_ERRORS_BODY2;
  assert.ok(refund.includes('If we withdraw the service entirely, we refund the unused portion of any period you have paid for.'), 'the refund page does not say the withdrawn-service sentence');
  assert.match(refund, /If we end your account for a breach of the Terms, the current billing period/, 'the refund page does not say the breach sentence');
  assert.match(S2, /withdraw the service entirely.*refund the unused portion/); assert.match(S1, /breach of these Terms.*not entitled to a refund of the current billing period/);
});
