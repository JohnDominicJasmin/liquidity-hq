/* QA: PR #3415, migration 20261219b (wording that named the hidden pages). Held: not applied anywhere until the release.
 *   M1 six keys x five languages in BOTH blocks (PROD writes lhq_labels, DEV writes lhq_dev_labels), the same rows in each, none empty, {placeholders} equal to English in every language
 *   M2 the English rows equal the shipped defaults, so the page reads the same before and after the migration is applied
 *   M3 no English row names a hidden page as something to use (Setup Scanner, Journal, Calculators)
 *   M4 planted defects, each turned red */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readdirSync as __readdirSync, readFileSync as __readFileSync } from 'node:fs';
/* #3778: an older held label file's English row is judged by the NEWEST migration that carries that key (a later held file may rewrite it on purpose): the English the database will end up with must equal the shipped default */
const laterEn = (key: string): string | undefined => { const dir = new URL('../supabase/migrations/', import.meta.url); let found: string | undefined; for (const f of __readdirSync(dir).sort()) { const sql = __readFileSync(new URL(f, dir), 'utf8').replace(/\r\n/g, '\n'); const m = new RegExp(`\\('${key}','en','((?:[^']|'')*)'\\)`).exec(sql); if (m) found = m[1].replace(/''/g, "'"); } return found; };

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const SQL = read('supabase/migrations/20261219b_labels_hidden_pages_wording.sql');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'];
const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function parse(block: string) {
  const rows = new Map<string, Map<string, string>>();
  for (const m of block.matchAll(/^\('([A-Z0-9_]+)','([a-z]{2})',(?:E)?'((?:[^']|'')*)'\)/gm)) { if (!rows.has(m[1])) rows.set(m[1], new Map()); rows.get(m[1])!.set(m[2], m[3].replace(/''/g, "'")); }
  return rows;
}

function problems(sql: string): string[] {
  const bad: string[] = [];
  if (!/NOT YET APPLIED TO ANY DATABASE/.test(sql.slice(0, 300))) bad.push('the header does not say it is held');
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV');
  if (!(p >= 0 && d > p)) return [...bad, 'PROD and DEV blocks are not both there, in that order'];
  const prodB = sql.slice(p, d), devB = sql.slice(d);
  if (!/insert into lhq_labels\b/.test(prodB) || /lhq_dev_labels/.test(prodB)) bad.push('the PROD block does not write only lhq_labels');
  if (!/insert into lhq_dev_labels\b/.test(devB) || /\blhq_labels\b/.test(devB)) bad.push('the DEV block does not write only lhq_dev_labels');
  const prod = parse(prodB), dev = parse(devB);
  if (prod.size !== 6) bad.push(`PROD carries ${prod.size} keys, expected 6`);
  if (!same([...prod.keys()], [...dev.keys()])) bad.push('PROD and DEV carry different keys');
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const [name, b] of [['PROD', prod], ['DEV', dev]] as const) for (const [k, loc] of b) {
    if (!same([...loc.keys()], LANGS)) bad.push(`${name} ${k}: languages ${[...loc.keys()].join(',')}`);
    for (const l of LANGS) { const v = loc.get(l) ?? ''; if (!v.trim()) bad.push(`${name} ${k}/${l}: empty`); else if (ph(v) !== ph(loc.get('en') ?? '')) bad.push(`${name} ${k}/${l}: placeholders differ from English`); }
    if (EN[k] !== undefined && (laterEn(k) ?? loc.get('en')) !== EN[k]) bad.push(`${name} ${k}: English differs from the shipped default`);
    if (EN[k] === undefined) bad.push(`${k}: no English default`);
    if (/\b(Setup Scanner|Journal|Calculators?)\b/.test(loc.get('en') ?? '')) bad.push(`${name} ${k}: English still names a hidden page`);
  }
  for (const [k, loc] of prod) for (const [l, v] of loc) if (dev.get(k)?.get(l) !== v) bad.push(`${k}/${l} differs between PROD and DEV`);
  return bad;
}

test('M1-M3. the held migration is complete, the same in PROD and DEV, equals the defaults, and names no hidden page', () => {
  assert.deepEqual(problems(SQL), []);
});

test('M4. planted defects are caught', () => {
  const mut = (from: RegExp | string, to: string) => { const o = SQL.replace(from, () => to); assert.notEqual(o, SQL, `mutation did not apply: ${String(from)}`); return o; };
  const first = SQL.match(/^\('([A-Z0-9_]+)','ko',.*\n/m)![0];
  for (const [name, sql] of [
    ['a language row dropped', mut(first, '')],
    ['an English row differs from the default', mut(/^\('ABOUT_STEP1_BOLD','en','Check the Dashboard'\)/m, "('ABOUT_STEP1_BOLD','en','Check the dashboard'")],
    ['English names a hidden page', mut(/^\('ABOUT_STEP1_BOLD','en','Check the Dashboard'/m, "('ABOUT_STEP1_BOLD','en','Check the Journal'")],
    ['DEV writes the PROD table', mut('insert into lhq_dev_labels', 'insert into lhq_labels')],
    ['the held header is gone', mut('NOT YET APPLIED TO ANY DATABASE', 'applied')],
    ['an empty value', mut(/^\('ABOUT_STEP1_BOLD','zh','[^']*'/m, "('ABOUT_STEP1_BOLD','zh',''")],
    ['PROD and DEV disagree', mut(/^\('ABOUT_STEP1_BOLD','ru','Проверьте дашборд'\),?\n(?=[\s\S]*===================== DEV)/m, "('ABOUT_STEP1_BOLD','ru','Проверьте панель'),\n")],
  ] as const) assert.notDeepEqual(problems(sql), [], `NOT caught: ${name}`);
});
