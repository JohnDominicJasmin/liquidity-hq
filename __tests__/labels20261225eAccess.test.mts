import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/* #3583 K3 pin: the held migration 20261225e_labels_access.sql (access and payments texts, five languages). Read from the real file; nothing is applied anywhere.
 *   rules: 7 keys; en, ko, zh and ru for every key and ar as well for the three email-change keys (ACCOUNT_EMAIL_CHANGE_SENT4, _PENDING2, _HELP2); ONE upsert per project (PROD into lhq_labels, DEV into lhq_dev_labels) with the exact ON CONFLICT line;
 *   the PROD block equals the DEV block row for row; every row's md5 equals the one in the file's own header list; English equals lib/labelDefaults.en.json and every key is registered in lib/labelKeys.ts; each translated row keeps the English
 *   placeholders ({name}) as a multiset; ko, zh, ru and ar differ from English and are in their own script.
 * Each rule has a CONTROL: the check is run on a copy of the file with that one rule broken and must flag it (so a check that cannot fail cannot pass). WHAT THIS CANNOT PROVE: that the translations are good (AI-drafted, not native-read) or that the file is applied. */
const raw = readFileSync(new URL('../supabase/migrations/20261225e_labels_access.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
const KEYS_SRC = readFileSync(new URL('../lib/labelKeys.ts', import.meta.url), 'utf8');
const EMAIL_KEYS = ['ACCOUNT_EMAIL_CHANGE_SENT4', 'ACCOUNT_EMAIL_CHANGE_PENDING2', 'ACCOUNT_EMAIL_CHANGE_HELP2'];
const ALL_KEYS = ['SETTINGS_SUB_UNPAID_DIALOG_BODY', 'SETTINGS_SUB_UNPAID_DONE', 'UPGRADE_RENEWAL_UNPAID', 'SETTINGS_SUB_PAID_UNTIL', ...EMAIL_KEYS];
const SCRIPT: Record<string, RegExp> = { ko: /[가-힯]/, zh: /[㐀-鿿]/, ru: /[Ѐ-ӿ]/, ar: /[؀-ۿ]/ };
type Row = { key: string; locale: string; value: string };
const rowsOf = (block: string): Row[] => [...block.matchAll(/^\s*\('([A-Z0-9_]+)','(en|ko|zh|ru|ar)','((?:[^']|'')*)'\)[,;]?\s*$/gm)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));
const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

function check(text: string): string[] {
  const v: string[] = [];
  const prod = text.indexOf('-- ===================== PROD'), dev = text.indexOf('-- ===================== DEV');
  if (prod < 0 || dev < prod) return ['the PROD and DEV blocks are not both there, in that order'];
  const head = text.slice(0, prod), P = text.slice(prod, dev), D = text.slice(dev);
  const upsert = /\non conflict \(key, locale\) do update set value = excluded\.value, updated_at = now\(\);\s*$/;
  if ((P.match(/^insert into lhq_labels \(key, locale, value\) values$/gm) ?? []).length !== 1 || !upsert.test(P)) v.push('PROD: not exactly one insert into lhq_labels with the exact ON CONFLICT line');
  if ((D.match(/^insert into lhq_dev_labels \(key, locale, value\) values$/gm) ?? []).length !== 1 || !upsert.test(D)) v.push('DEV: not exactly one insert into lhq_dev_labels with the exact ON CONFLICT line');
  const pr = rowsOf(P), dr = rowsOf(D);
  const fmt = (r: Row[]) => r.map((x) => `${x.key}|${x.locale}|${x.value}`).join('\n');
  if (fmt(pr) !== fmt(dr)) v.push('the PROD block differs from the DEV block');
  const want = ALL_KEYS.flatMap((k) => ['en', 'ko', 'zh', 'ru', ...(EMAIL_KEYS.includes(k) ? ['ar'] : [])].map((l) => `${k}|${l}`));
  const have = pr.map((x) => `${x.key}|${x.locale}`);
  for (const w of want) if (!have.includes(w)) v.push(`missing row ${w}`);
  for (const h of have) if (!want.includes(h)) v.push(`unexpected row ${h}`);
  if (new Set(have).size !== have.length) v.push('a (key, locale) pair is written twice');
  const md5 = new Map([...head.matchAll(/^--\s+([A-Z0-9_]+)\s+(en|ko|zh|ru|ar)\s+([0-9a-f]{32})\s*$/gm)].map((m) => [`${m[1]}|${m[2]}`, m[3]]));
  for (const r of pr) {
    const id = `${r.key}|${r.locale}`; const sum = createHash('md5').update(r.value).digest('hex');
    if (md5.get(id) !== sum) v.push(`${id}: md5 ${sum} is not the header's ${md5.get(id) ?? '(none)'}`);
    if (r.locale === 'en') { if (r.value !== EN[r.key]) v.push(`${id}: English differs from lib/labelDefaults.en.json`); continue; }
    if (slots(r.value) !== slots(EN[r.key] ?? '')) v.push(`${id}: placeholders {${slots(r.value)}} differ from English {${slots(EN[r.key] ?? '')}}`);
    if (r.value === EN[r.key] || !SCRIPT[r.locale].test(r.value)) v.push(`${id}: not in its own language`);
  }
  for (const k of ALL_KEYS) if (!KEYS_SRC.includes(`'${k}'`)) v.push(`${k}: not registered in lib/labelKeys.ts`);
  return v;
}

test('L1. the real file passes every rule', () => { const rows = rowsOf(raw); assert.ok(rows.length >= 62, `CONTROL: only ${rows.length} rows read (31 per project expected)`); assert.deepEqual(check(raw), []); });
test('L2. CONTROLS: each broken copy is flagged', () => {
  const swap = (from: string | RegExp, to: string) => { const out = raw.replace(from, () => to); assert.notEqual(out, raw, `CONTROL: the edit did not change the file: ${String(from).slice(0, 50)}`); return out; };
  const firstKo = /\('SETTINGS_SUB_UNPAID_DONE','ko','([^']*)'\)/.exec(raw)![1];
  const cases: Array<[string, string]> = [
    ['a changed ko value (md5 and PROD/DEV differ)', swap(new RegExp(`\\('SETTINGS_SUB_UNPAID_DONE','ko','${firstKo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'\\)`), `('SETTINGS_SUB_UNPAID_DONE','ko','${firstKo}.')`)],
    ['a dropped ar row', swap(/^\s*\('ACCOUNT_EMAIL_CHANGE_HELP2','ar',[^\n]*\n/m, '')],
    ['a ru row without its placeholder', swap(/\('ACCOUNT_EMAIL_CHANGE_SENT4','ru','([^']*)\{email\}([^']*)'\)/, "('ACCOUNT_EMAIL_CHANGE_SENT4','ru','$1$2')")],
    ['a broken ON CONFLICT line', swap(/on conflict \(key, locale\) do update set value = excluded\.value, updated_at = now\(\);/, 'on conflict (key, locale) do nothing;')],
    ['an English row that differs from the default', swap(/\('ACCOUNT_EMAIL_CHANGE_HELP2','en','We''ll send/, "('ACCOUNT_EMAIL_CHANGE_HELP2','en','We will send")],
    ['a ko row that is English', swap(/\('SETTINGS_SUB_PAID_UNTIL','ko','[^']*'\)/, `('SETTINGS_SUB_PAID_UNTIL','ko','${EN.SETTINGS_SUB_PAID_UNTIL.replace(/'/g, "''")}')`)],
  ];
  for (const [what, text] of cases) assert.ok(check(text).length > 0, `${what}: not flagged`);
});
