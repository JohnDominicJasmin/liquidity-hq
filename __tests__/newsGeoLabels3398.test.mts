/* QA: PR #3398 (#1185 item 74), the News page's war and geopolitics tags and notes, and the Events notes, read from labels. The real maps and the real
 * classify.ts data; nothing mocked.
 *   N1 every tag and note in classify.ts has a label key (a new tag added there cannot ship unmapped), and the maps carry nothing classify.ts does not
 *   N2 the English label of each note is the English sentence classify.ts always had, so the English page did not change
 *   N3 every key is registered, has an English default, and the migration carries it in all five languages in BOTH the PROD and the DEV block with the same {placeholders}
 *   N4 planted defects (a tag unmapped, a note swapped, a language missing, a key unregistered) are caught */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GEO_KEYWORDS, ECON_NOTES } from '../lib/classify.ts';
import { GEO_TAG_KEYS, GEO_NOTE_KEYS, ECON_NOTE_KEYS } from '../lib/newsGeoLabels.ts';

const read = (rel: string) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const REGISTERED = read('lib/labelKeys.ts');
const SQL = read('supabase/migrations/20261218b_labels_news_geo_econ_notes.sql');
const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'] as const;

interface Maps { tag: Record<string, string>; note: Record<string, string>; econ: Record<string, string> }
const same = (a: string[], b: string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

function mapProblems(m: Maps): string[] {
  const bad: string[] = [];
  const tags = GEO_KEYWORDS.map((g) => g.tag);
  if (!same(Object.keys(m.tag), tags)) bad.push(`tag map keys differ from classify.ts: ${Object.keys(m.tag).filter((t) => !tags.includes(t)).join(',')} extra, ${tags.filter((t) => !(t in m.tag)).join(',')} missing`);
  if (!same(Object.keys(m.note), tags)) bad.push('note map keys differ from classify.ts tags');
  if (!same(Object.keys(m.econ), Object.keys(ECON_NOTES))) bad.push(`econ map keys differ from ECON_NOTES: ${Object.keys(m.econ).join(',')}`);
  for (const g of GEO_KEYWORDS) {
    const k = m.note[g.tag];
    if (k && EN[k] !== g.note) bad.push(`English note of ${g.tag} changed: "${EN[k]}" vs classify.ts "${g.note}"`);
  }
  for (const [type, text] of Object.entries(ECON_NOTES)) {
    const k = m.econ[type];
    if (k && EN[k] !== text) bad.push(`English event note of ${type} changed: "${EN[k]}" vs classify.ts "${text}"`);
  }
  const keys = [...Object.values(m.tag), ...Object.values(m.note), ...Object.values(m.econ)];
  if (new Set(Object.values(m.tag)).size !== Object.values(m.tag).length) bad.push('two tags share a label');
  for (const k of new Set(keys)) {
    if (typeof EN[k] !== 'string' || !EN[k].trim()) bad.push(`${k}: no English default`);
    if (!REGISTERED.includes(`'${k}'`)) bad.push(`${k}: not registered in labelKeys.ts`);
  }
  return bad;
}

function sqlProblems(sql: string, keys: string[]): string[] {
  const bad: string[] = [];
  const p = sql.indexOf('===================== PROD'), d = sql.indexOf('===================== DEV');
  if (!(p >= 0 && d > p)) return ['the PROD and DEV blocks are not both there, in that order'];
  const blocks: Array<[string, string, string]> = [['PROD', sql.slice(p, d), 'lhq_labels'], ['DEV', sql.slice(d), 'lhq_dev_labels']];
  for (const [name, b, table] of blocks) {
    if (!new RegExp(`insert into ${table}\\b`).test(b)) bad.push(`${name}: does not write ${table}`);
    const rows = new Map<string, Map<string, string>>();
    for (const m of b.matchAll(/^\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/gm)) { if (!rows.has(m[1])) rows.set(m[1], new Map()); rows.get(m[1])!.set(m[2], m[3].replace(/''/g, "'")); }
    if (!same([...rows.keys()], keys)) bad.push(`${name}: keys in the migration differ from the maps (${[...rows.keys()].filter((k) => !keys.includes(k)).length} extra, ${keys.filter((k) => !rows.has(k)).length} missing)`);
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of keys) {
      const r = rows.get(k);
      if (!r) continue;
      if (!same([...r.keys()], [...LANGS])) bad.push(`${name} ${k}: languages ${[...r.keys()].join(',')}`);
      for (const l of LANGS) { const v = r.get(l) ?? ''; if (!v.trim()) bad.push(`${name} ${k}/${l}: empty`); if (ph(v) !== ph(r.get('en') ?? '')) bad.push(`${name} ${k}/${l}: placeholders differ from English`); }
      if (r.get('en') !== EN[k]) bad.push(`${name} ${k}: the migration's English differs from the default`);
    }
  }
  return bad;
}

const REAL: Maps = { tag: GEO_TAG_KEYS, note: GEO_NOTE_KEYS, econ: ECON_NOTE_KEYS };
const allKeys = () => [...new Set([...Object.values(GEO_TAG_KEYS), ...Object.values(GEO_NOTE_KEYS), ...Object.values(ECON_NOTE_KEYS)])];

test('N1-N2. every classify.ts tag and event type is mapped, and the English did not change', () => {
  assert.deepEqual(mapProblems(REAL), []);
  assert.equal(GEO_KEYWORDS.length, 9);
  assert.equal(Object.keys(ECON_NOTES).length, 10);
});

test('N3. the migration carries every key in five languages in both blocks, and the defaults match its English', () => {
  assert.equal(allKeys().length, 27, '9 tags + 9 notes + 9 event notes (the Fed event reuses the Fed speech note)');
  assert.deepEqual(sqlProblems(SQL, allKeys()), []);
});

test('N4. planted defects are caught', () => {
  const clone = (): Maps => ({ tag: { ...GEO_TAG_KEYS }, note: { ...GEO_NOTE_KEYS }, econ: { ...ECON_NOTE_KEYS } });
  const a = clone(); delete a.tag['OPEC'];
  const b = clone(); b.tag['NEW TAG'] = 'NEWS_GEO_TAG_OPEC';
  const c = clone(); c.note['OPEC'] = 'NEWS_GEO_NOTE_TAIWAN_CHINA';
  const d = clone(); d.econ['CPI'] = 'NEWS_ECON_NOTE_PPI';
  const e = clone(); delete e.econ['MACRO'];
  const f = clone(); f.tag['OPEC'] = 'NEWS_GEO_TAG_NOT_REGISTERED';
  for (const [name, m] of [['a tag unmapped', a], ['a tag classify.ts does not have', b], ['a note swapped', c], ['an event note swapped', d], ['an event type unmapped', e], ['a key with no default or registration', f]] as const) assert.notDeepEqual(mapProblems(m), [], `NOT caught: ${name}`);
  const keys = allKeys();
  const sqlMut = (from: RegExp | string, to: string) => { const o = SQL.replace(from, () => to); assert.notEqual(o, SQL, `mutation did not apply: ${String(from)}`); return o; };
  for (const [name, sql] of [
    ['a language missing in PROD', sqlMut(/^\('NEWS_GEO_TAG_OPEC','ar',.*\),?\n/m, '')],
    ['a key dropped', sqlMut(/^\('NEWS_ECON_NOTE_GDP','ko',.*\n/m, '')],
    ['English differs from the default', sqlMut("'en','Fed rate decision day.'", "'en','Fed rate decision day!'")],
    ['the DEV block missing', SQL.slice(0, SQL.indexOf('===================== DEV'))],
    ['wrong table in DEV', sqlMut('insert into lhq_dev_labels', 'insert into lhq_labels')],
  ] as const) assert.notDeepEqual(sqlProblems(sql, keys), [], `NOT caught: ${name}`);
});
