import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

/* #3588 T16 pin: the held migration 20261225h_labels_rsi_reversal_hover.sql (the RSI reversal marker's hover, en ko zh ru ar). Read from the real file; nothing is applied anywhere.
 *   rules: 2 keys (CHART_RW_BEARISH, CHART_RW_BULLISH) in all five languages; ONE upsert per project (PROD into lhq_labels, DEV into lhq_dev_labels) with the exact ON CONFLICT line; the PROD block equals the DEV block row for row; every row's md5 equals the
 *   header list; English equals lib/labelDefaults.en.json and the keys are registered in lib/labelKeys.ts; no placeholder in any language (the text names no value); ko, zh, ru and ar differ from English and are in their own script.
 * Each rule has a CONTROL: a copy of the file with that rule broken must be flagged. WHAT THIS CANNOT PROVE: that the translations are good (AI-drafted) or that the file is applied. */
const raw = readFileSync(new URL('../supabase/migrations/20261225h_labels_rsi_reversal_hover.sql', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
const KEYS_SRC = readFileSync(new URL('../lib/labelKeys.ts', import.meta.url), 'utf8');
const KEYS = ['CHART_RW_BEARISH', 'CHART_RW_BULLISH'];
const LOCALES = ['en', 'ko', 'zh', 'ru', 'ar'];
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
  const want = KEYS.flatMap((k) => LOCALES.map((l) => `${k}|${l}`)); const have = pr.map((x) => `${x.key}|${x.locale}`);
  for (const w of want) if (!have.includes(w)) v.push(`missing row ${w}`);
  for (const h of have) if (!want.includes(h)) v.push(`unexpected row ${h}`);
  if (new Set(have).size !== have.length) v.push('a (key, locale) pair is written twice');
  const md5 = new Map([...head.matchAll(/^--\s+([A-Z0-9_]+)\s+(en|ko|zh|ru|ar)\s+([0-9a-f]{32})\s*$/gm)].map((m) => [`${m[1]}|${m[2]}`, m[3]]));
  for (const r of pr) {
    const id = `${r.key}|${r.locale}`; const sum = createHash('md5').update(r.value).digest('hex');
    if (md5.get(id) !== sum) v.push(`${id}: md5 ${sum} is not the header's ${md5.get(id) ?? '(none)'}`);
    if (slots(r.value) !== '') v.push(`${id}: a placeholder {${slots(r.value)}} in a text that names no value`);
    if (r.locale === 'en') { if (r.value !== EN[r.key]) v.push(`${id}: English differs from lib/labelDefaults.en.json`); continue; }
    if (r.value === EN[r.key] || !SCRIPT[r.locale].test(r.value)) v.push(`${id}: not in its own language`);
  }
  for (const k of KEYS) if (!KEYS_SRC.includes(`'${k}'`)) v.push(`${k}: not registered in lib/labelKeys.ts`);
  return v;
}

test('L1. the real file passes every rule', () => { assert.equal(rowsOf(raw).length, 20, 'CONTROL: 10 rows per project expected (2 keys x 5 languages)'); assert.deepEqual(check(raw), []); });
test('L2. CONTROLS: each broken copy is flagged', () => {
  const swap = (from: RegExp, to: string) => { const out = raw.replace(from, () => to); assert.notEqual(out, raw, `CONTROL: the edit did not change the file: ${String(from).slice(0, 50)}`); return out; };
  const ko = /\('CHART_RW_BEARISH','ko','([^']*)'\)/.exec(raw)![1];
  const cases: Array<[string, string]> = [
    ['a changed ko value (md5 and PROD/DEV differ)', swap(/\('CHART_RW_BEARISH','ko','[^']*'\)/, `('CHART_RW_BEARISH','ko','${ko}.')`)],
    ['a dropped ar row', swap(/^\s*\('CHART_RW_BULLISH','ar',[^\n]*\n/m, '')],
    ['a placeholder in a ru row', swap(/\('CHART_RW_BEARISH','ru','([^']*)'\)/, "('CHART_RW_BEARISH','ru','$1 {x}')")],
    ['a broken ON CONFLICT line', swap(/on conflict \(key, locale\) do update set value = excluded\.value, updated_at = now\(\);/, 'on conflict (key, locale) do nothing;')],
    ['an English row that differs from the default', swap(/\('CHART_RW_BULLISH','en','Possible reversal up/, "('CHART_RW_BULLISH','en','Likely reversal up")],
    ['a zh row that is English', swap(/\('CHART_RW_BEARISH','zh','[^']*'\)/, `('CHART_RW_BEARISH','zh','${EN.CHART_RW_BEARISH.replace(/'/g, "''")}')`)],
  ];
  for (const [what, text] of cases) assert.ok(check(text).length > 0, `${what}: not flagged`);
});
