/* The label migrations still waiting for a database (20261117 n/u/v/w/x and everything after them): the migrations are applied in file-name order, so for every key and locale the LAST row written is the one the database holds once they are all applied. For every migration present:
 *   Y1  the PROD block and the DEV block carry exactly the same (key, locale, value) rows (they are applied to different projects; a drift between them ships two different texts)
 *   Y2  every key is a real label key and every locale is one of en/ko/zh/ru/ar; a row is not empty
 *   Y3  the LATEST row of each key and locale (across all these migrations, not each file alone: a later migration supersedes an earlier one) keeps exactly the {placeholders} of the shipped English default, and the latest en row equals the shipped default (a stored en row OVERRIDES the default)
 *   Y4  an insert is an upsert on (key, locale), so applying it twice is safe
 * WHAT IT CANNOT PROVE: that a database has the rows applied, or that ko/zh/ru/ar read well (AI-drafted, owner's ruling). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { LABEL_KEYS } from '../lib/labelKeys.ts';

const dir = new URL('../supabase/migrations/', import.meta.url);
/* November 17 on, and December: a later file that puts words back must count as the newest row, or the file it undoes still does (#2897). */
/* 1 Jan 2027: the pattern read only 2026 (Nov 17 and December), so since the new year it saw no 2027 file and Y1, Y2, Y3 and Y4 never ran on them. It now reads Nov 17 2026 on, in every later year. */
const fileList = readdirSync(dir).filter((f) => /^(2026(11(1[7-9]|[23]\d)|12\d\d)|20(2[7-9]|[3-9]\d)\d{4})[a-z]\d?_labels_.*\.sql$/.test(f) && !/^20261117[a-m,o-t,y-z]_/.test(f)).sort();
/* A _dev / _prod PAIR IS ONE MIGRATION (2 Jan 2027, 20270103a_labels_stricter_switch): named BASE.sql here; its text is the PROD half then the DEV half, so every rule below reads it as it reads a one-file migration (Y1: the halves carry the same rows; Y4: each half upserts once). A pair with one half missing is red. */
const halfOf = (f: string) => /^(.*)_(dev|prod)\.sql$/.exec(f);
const files = [...new Set(fileList.map((f) => { const m = halfOf(f); return m ? m[1] + '.sql' : f; }))].sort();
const sqlOf = (f: string) => { const base = f.replace(/\.sql$/, ''); const p = base + '_prod.sql', d = base + '_dev.sql'; if (fileList.includes(p) || fileList.includes(d)) { assert.ok(fileList.includes(p) && fileList.includes(d), `${f}: a pair needs BOTH halves (${p} and ${d})`); return readFileSync(new URL(p, dir), 'utf8') + '\n' + readFileSync(new URL(d, dir), 'utf8'); } return readFileSync(new URL(f, dir), 'utf8'); };
const defaults = JSON.parse(readFileSync(new URL('../lib/labelDefaults.en.json', import.meta.url), 'utf8')) as Record<string, string>;
const keys = new Set<string>(LABEL_KEYS as readonly string[]);
const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
/* a locale is two letters or language-REGION (pt-BR), and a value may be an E'' escape string (TG_BOT_HELP has line breaks): the old pattern read neither, so those rows were never checked (#2638). */
/* 28 Dec (#3700, Channel breakout removed): the strategy's labels are no longer registered; the migrations that created them stay and their rows stay unread (labelMigrationsHeld M7 guards that the keys stay gone). */
const RETIRED_BY_3700 = new Set(['STRAT_CHANNEL_NAME', 'STRAT_CHANNEL_DESC', 'STRAT_CHANNEL_BUY', 'STRAT_CHANNEL_SELL', 'STRAT_CHANNEL_WAIT', 'STRAT_CHANNEL_WAIT_NONE', 'STRAT_OV_CHANNEL_TOP', 'STRAT_OV_CHANNEL_BOTTOM', 'DRAW_STRUCTURE_LEVELS_CAPTION', 'UPGRADE_CMP_CHANNEL', 'UPGRADE_PRO_FEATURE_CHANNEL_BOX']);
/* 31 Dec 2026 (the EMA stack has one name on every timeframe): STRAT_EMASTACK_NAME_4H is no longer registered or shipped. The held file 20261230q that created it stays (its row stays unread in the database); nothing reads the key, and emaLineSet L3 guards that it stays gone from code and defaults. */
const RETIRED_BY_EMA_NAME = new Set(['STRAT_EMASTACK_NAME_4H']);
const KNOWN_LOCALES = ['en', 'ko', 'zh', 'ru', 'ar', 'vi', 'pt-BR', 'tr', 'es', 'id'];
const rowRe = /\(\s*'((?:[^']|'')*)'\s*,\s*'([a-z]{2}(?:-[A-Z]{2})?)'\s*,\s*(E?)'((?:[^']|'')*)'\s*\)/g;
const blocks = (sql: string) => { const dev = sql.search(/insert into lhq_dev_labels/i); const prod = sql.search(/insert into lhq_labels/i); assert.ok(dev > 0 && prod >= 0, 'a block is missing'); return { prod: sql.slice(prod, dev), dev: sql.slice(dev) }; };
const rows = (sql: string) => [...sql.matchAll(rowRe)].map((m) => ({ key: m[1].replace(/''/g, "'"), loc: m[2], val: m[4].replace(/''/g, "'").replace(m[3] === 'E' ? /\\(.)/g : /$^/g, (_w, c: string) => (c === 'n' ? '\n' : c)) }));   // an E'' string decodes its backslash escapes (\n is a line break)

test('the migrations are found (a rename or a new year must not silently empty this test)', () => {
  assert.ok(files.some((f) => f.startsWith('202611')) && files.some((f) => f.startsWith('202612')), 'CONTROL: no November or December 2026 file is read');
  assert.ok(files.some((f) => f.startsWith('2027')), 'CONTROL: no 2027 file is read: the pattern is blind to the new year');
  assert.ok(files.includes('20270102a_labels_draw_structure_patterns.sql'), 'CONTROL: 20270102a (Draw Structure) is not in the list');
  assert.ok(files.includes('20270101a_labels_arena_score_names_ko_ru.sql'), 'CONTROL: 20270101a (the Arena score names) is not in the list');
});
test('a _dev half has its _prod half and the reverse (CONTROL: a pair with one half missing is red)', () => { for (const f of fileList) { const m = halfOf(f); if (m) assert.ok(fileList.includes(m[1] + (m[2] === 'dev' ? '_prod' : '_dev') + '.sql'), `${f} has no other half`); } });
for (const f of files) {
  const sql = sqlOf(f); const { prod, dev } = blocks(sql); const p = rows(prod), d = rows(dev);
  test(`${f}: Y1 prod and dev blocks carry the same rows`, () => {
    assert.ok(p.length > 0, 'no rows parsed'); const fmt = (r: typeof p) => r.map((x) => `${x.key}|${x.loc}|${x.val}`).sort();
    assert.deepEqual(fmt(p), fmt(d));
  });
  test(`${f}: Y2 real keys, known locales, nothing empty`, () => {
    for (const r of p) { assert.ok(keys.has(r.key) || RETIRED_BY_3700.has(r.key) || RETIRED_BY_EMA_NAME.has(r.key), `${r.key} is not a label key`); assert.ok(KNOWN_LOCALES.includes(r.loc), `${r.key}: locale ${r.loc}`); assert.ok(r.val.trim().length > 0, `${r.key}/${r.loc} is empty`); }
  });
  test(`${f}: Y4 upsert on (key, locale)`, () => { assert.equal((sql.match(/on conflict \(key, locale\) do update/gi) ?? []).length, 2, 'each of the two blocks must upsert'); });
}

test('Y3. the LATEST row of every key and locale keeps the English default\'s placeholders, and the latest en row equals the default', () => {
  const latest = new Map<string, { file: string; key: string; loc: string; val: string }>();
  for (const f of files) { const { prod } = blocks(sqlOf(f)); for (const r of rows(prod)) latest.set(`${r.key}|${r.loc}`, { file: f, ...r }); }
  const bad: string[] = [];
  for (const r of latest.values()) {
    if (defaults[r.key] === undefined) continue;
    if (r.loc === 'en' && r.val !== defaults[r.key]) bad.push(`${r.key}/en (${r.file}): the newest stored en row differs from the shipped default (it overrides it)\n    stored:  ${JSON.stringify(r.val)}\n    default: ${JSON.stringify(defaults[r.key])}`);
    if (ph(r.val) !== ph(defaults[r.key])) bad.push(`${r.key}/${r.loc} (${r.file}): placeholders [${ph(r.val)}] differ from the English default [${ph(defaults[r.key])}]`);
  }
  assert.deepEqual(bad, [], `\n${bad.join('\n')}`);
});
