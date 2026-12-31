/* QA (1 Jan): the switch-to-yearly dialog's first step ends with the sentence that names the next yearly payment, dated one year from today, in en / ko / zh / ru; its label rows are the same on PROD and DEV (#3778, row 298).
 * The date expression and the step-1 text expression are cut out of components/SwitchToYearly.tsx and RUN (a fixed clock, the app's own date formatter, the migration's own wording as the labels). The label file 20261231a is read and checked as data.
 *   L1  migration 20261231a: four rows (en, ko, zh, ru) of SWITCH_YEARLY_NEXT_PAYMENT in the PROD block and the DEV block, and the two blocks are the same rows; both are plain upserts
 *   L2  the md5 header of each locale equals the md5 of its value
 *   L3  the en row equals the shipped default (lib/labelDefaults.en.json and .rest.json) and the key is in the key list
 *   L4  each locale's value has the date place once and no other, and is written in its own script (ko, zh, ru are not the English sentence)
 *   L5  step 1 (the confirm text) ends with that sentence, with the date filled in, for each locale, with and without the "paid until" date
 *   L6  the date is today plus one year: a fixed day gives the same day one year on, in each locale, and not the year before
 *   L7  the sentence is in the confirm step only (not in the payment step)
 * WHAT IT CANNOT PROVE: that the rows are applied to either database (the migration says it is not applied), how the dialog looks, or the provider's own renewal date matching the one shown (the provider charges a year from the payment). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { formatPlanDate } from '../lib/planDate.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const KEY = 'SWITCH_YEARLY_NEXT_PAYMENT';
const SQL = read('supabase/migrations/20261231a_labels_switch_next_yearly_payment.sql');
const SRC = read('components/SwitchToYearly.tsx');
const md5 = (s: string) => createHash('md5').update(s, 'utf8').digest('hex');

const iProd = SQL.indexOf('-- ===================== PROD =====================');
const iDev = SQL.indexOf('-- ===================== DEV =====================');
type LabelRow = { k: string; l: string; v: string };
const rowsOf = (block: string): LabelRow[] => [...block.matchAll(/\(\s*'([A-Za-z0-9_]+)'\s*,\s*'([a-z]{2})'\s*,\s*'((?:[^']|'')*)'\s*\)/g)].map((m) => ({ k: m[1], l: m[2], v: m[3].replace(/''/g, "'") }));
const prodBlock = SQL.slice(iProd, iDev), devBlock = SQL.slice(iDev);
const prod = rowsOf(prodBlock), dev = rowsOf(devBlock);
const LOCALES = ['en', 'ko', 'zh', 'ru'];
const valueOf = (rows: LabelRow[], l: string): string => { const r = rows.find((x) => x.l === l); assert.ok(r, `CONTROL: no ${l} row`); return r.v; };

test('switchYearlyText298 L1. 20261231a: the same four rows on PROD and DEV, plain upserts', () => {
  assert.ok(iProd > 0 && iDev > iProd, 'CONTROL: the PROD and DEV block markers moved');
  assert.ok(prodBlock.includes('insert into lhq_labels (key, locale, value) values'), 'the PROD block does not write lhq_labels');
  assert.ok(devBlock.includes('insert into lhq_dev_labels (key, locale, value) values'), 'the DEV block does not write lhq_dev_labels');
  assert.equal(prodBlock.includes('lhq_dev_labels'), false, 'the PROD block touches the DEV table');
  assert.equal(devBlock.replace('lhq_dev_labels', '').includes('lhq_labels'), false, 'the DEV block touches the PROD table');
  for (const rows of [prod, dev]) {
    assert.equal(rows.length, 4);
    assert.deepEqual(rows.map((r) => r.l).sort(), [...LOCALES].sort());
    assert.ok(rows.every((r) => r.k === KEY));
  }
  assert.deepEqual([...prod].sort((a, b) => a.l.localeCompare(b.l)), [...dev].sort((a, b) => a.l.localeCompare(b.l)), 'PROD and DEV carry different rows');
  const upsert = 'on conflict (key, locale) do update set value = excluded.value, updated_at = now();';
  assert.equal(prodBlock.split(upsert).length - 1, 1); assert.equal(devBlock.split(upsert).length - 1, 1);
  assert.equal(/\bdelete\b|\bdrop\b|\btruncate\b/i.test(SQL.split('\n').filter((l) => !l.startsWith('--')).join('\n')), false, 'the file does more than upsert');
});

test('switchYearlyText298 L2. the md5 header of each locale is the md5 of its value, on both blocks', () => {
  const header = [...SQL.matchAll(/^--\s+SWITCH_YEARLY_NEXT_PAYMENT (\w+) ([0-9a-f]{32})$/gm)].map((m) => ({ l: m[1], md5: m[2] }));
  assert.deepEqual(header.map((h) => h.l).sort(), [...LOCALES].sort(), 'CONTROL: the header lists four locales');
  for (const h of header) {
    assert.equal(md5(valueOf(prod, h.l)), h.md5, `${h.l}: the header md5 is not the PROD value's`);
    assert.equal(md5(valueOf(dev, h.l)), h.md5, `${h.l}: the header md5 is not the DEV value's`);
  }
});

test('switchYearlyText298 L3. the en row is the shipped default, and the key is in the key list', () => {
  const en = valueOf(prod, 'en');
  const shipped = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
  const rest = JSON.parse(read('lib/labelDefaults.rest.json')) as Record<string, string>;
  assert.equal(shipped[KEY], en, 'lib/labelDefaults.en.json differs from the en row');
  assert.equal(rest[KEY], en, 'lib/labelDefaults.rest.json differs from the en row');
  assert.ok(read('lib/labelKeys.ts').includes(`'${KEY}',`), 'the key is not in lib/labelKeys.ts');
});

test('switchYearlyText298 L4. each locale has the date place once and is written in its own language', () => {
  for (const l of LOCALES) {
    const v = valueOf(prod, l);
    assert.equal((v.match(/\{renewDate\}/g) ?? []).length, 1, `${l}: the date place`);
    assert.equal(v.replace('{renewDate}', '').includes('{'), false, `${l}: another place in braces`);
    assert.equal(v.trim(), v);
    if (l !== 'en') assert.notEqual(v, valueOf(prod, 'en'), `${l} is the English sentence`);
  }
  assert.ok(/[가-힯]/.test(valueOf(prod, 'ko')), 'ko has no Korean');
  assert.ok(/[一-鿿]/.test(valueOf(prod, 'zh')), 'zh has no Chinese');
  assert.ok(/[Ѐ-ӿ]/.test(valueOf(prod, 'ru')), 'ru has no Russian');
});

/* ---- the two expressions, cut out of the component and run ---- */
const stepStart = "`${date ? t('SWITCH_YEARLY_PAY_BODY'";
const a = SRC.indexOf(stepStart);
assert.ok(a >= 0, 'CONTROL: the step-1 text expression moved');
const stepExpr = SRC.slice(a, SRC.indexOf('`', a + 1) + 1);
type T = (key: string, vars?: Record<string, string>) => string;
const confirmText = new Function('t', 'date', 'price', 'renewDate', `return ${stepExpr};`) as (t: T, date: string | null, price: string, renewDate: string) => string;

const ra = SRC.indexOf('const renewDate = ');
assert.ok(ra >= 0, 'CONTROL: the date expression moved');
const rawExpr = SRC.slice(ra + 'const renewDate = '.length, SRC.indexOf('\n', ra)).trim().replace(/;$/, '');
assert.ok(rawExpr.startsWith('(() =>') && rawExpr.includes('setFullYear'), `CONTROL: not the date expression: ${rawExpr}`);
const FIXED = new Date(2027, 2, 10, 12, 0, 0);   // local noon, so the same calendar day in any time zone
const FakeDate = function () { return new Date(FIXED.getTime()); } as unknown as DateConstructor;
const renewDateFor = (locale: string): string => (new Function('Date', 'formatPlanDate', 'locale', `return ${rawExpr};`) as (d: DateConstructor, f: typeof formatPlanDate, l: string) => string)(FakeDate, formatPlanDate, locale);

test('switchYearlyText298 L5. step 1 ends with the sentence and the date, in each locale, with and without the paid-until date', () => {
  for (const l of LOCALES) {
    const sentence = valueOf(prod, l);
    const renew = renewDateFor(l);
    const t: T = (key, vars) => (key === KEY ? sentence.replace(/\{(\w+)\}/g, (...m: string[]) => vars?.[m[1]] ?? '') : `[${key}]`);
    const withDate = confirmText(t, 'a paid-until date', '$290', renew);
    assert.equal(withDate, `[SWITCH_YEARLY_PAY_BODY] ${sentence.replace('{renewDate}', renew)}`, `${l}: with the paid-until date`);
    const without = confirmText(t, null, '$290', renew);
    assert.equal(without, `[SWITCH_YEARLY_PAY_BODY_NO_DATE] ${sentence.replace('{renewDate}', renew)}`, `${l}: without it`);
    assert.ok(withDate.includes(renew) && renew.length > 0, `${l}: the date is not in the text`);
  }
});

test('switchYearlyText298 L6. the date is today plus one year, in each locale', () => {
  for (const l of LOCALES) {
    const shown = renewDateFor(l);
    assert.equal(shown, formatPlanDate(new Date(2028, 2, 10, 12, 0, 0), l), `${l}: not 10 March 2028`);
    assert.ok(shown.includes('2028') && shown.includes('10'), `${l}: ${shown}`);
    assert.equal(shown.includes('2027'), false, `${l}: the date is not a year on: ${shown}`);
  }
});

test('switchYearlyText298 L7. the sentence is in the confirm step only', () => {
  const i = SRC.indexOf(`'${KEY}'`);
  assert.ok(i > 0);
  assert.equal(SRC.split(`'${KEY}'`).length - 1, 1, 'the sentence is used more than once');
  assert.ok(SRC.indexOf("step === 'confirm' ?") < i && i < SRC.indexOf(': embedFailed ?'), 'the sentence is not in the confirm step');
});
