/* QA: PR #2927, the /learn glossary became labels. lib/glossary.ts stays the English source, so each English label must equal it word for word, and each key has five rows in
 * both blocks. WHAT IT CANNOT PROVE: that the translations are right (AI-drafted), or that the page search matches on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as glossary from '../lib/glossary.ts';
import { CATEGORY_LABEL_KEYS, ENTRY_LABEL_KEYS } from '../lib/glossaryLabels.ts';

const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const EN = JSON.parse(read('lib/labelDefaults.en.json')) as Record<string, string>;
const CATEGORIES = Object.values(glossary).find((v) => Array.isArray(v) && v.every((c) => c && Array.isArray((c as { entries?: unknown }).entries))) as { key: string; label: string; entries: { slug: string; term: string; definition: string }[] }[];

test('every category and entry the page shows has its keys, and the English label is the glossary text word for word', () => {
  assert.ok(CATEGORIES?.length >= 5, 'CONTROL: the glossary categories were not found');
  const entries = CATEGORIES.flatMap((c) => c.entries);
  assert.ok(entries.length >= 25, `CONTROL: only ${entries.length} entries`);
  for (const c of CATEGORIES) { const key = CATEGORY_LABEL_KEYS[c.key]; assert.ok(key, `category ${c.key} has no key`); assert.equal(EN[key], c.label, c.key); }
  for (const e of entries) {
    const keys = ENTRY_LABEL_KEYS[e.slug]; assert.ok(keys, `${e.slug} has no keys`);
    assert.equal(EN[keys.term], e.term, `${e.slug}: term`);
    assert.equal(EN[keys.definition], e.definition, `${e.slug}: definition`);
  }
});

test('every key has a row in five languages in both blocks, English rows equal the built-in English', () => {
  const sql = read('supabase/migrations/20261208e_labels_learn_glossary.sql');
  const wanted = [...Object.values(CATEGORY_LABEL_KEYS), ...Object.values(ENTRY_LABEL_KEYS).flatMap((k) => [k.term, k.definition])];
  for (const table of ['lhq_labels', 'lhq_dev_labels']) {
    const from = sql.indexOf(`insert into ${table} (`); const to = sql.indexOf('on conflict', from);
    const rows = [...sql.slice(from, to).matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));
    assert.equal(rows.length, new Set(rows.map((r) => r.key)).size * 5, `${table}: ${rows.length} rows`);
    for (const key of wanted) {
      const mine = rows.filter((r) => r.key === key);
      assert.deepEqual(mine.map((r) => r.locale).sort(), ['ar', 'en', 'ko', 'ru', 'zh'], `${table} ${key}`);
      assert.equal(mine.find((r) => r.locale === 'en')!.value, EN[key], `${table} ${key}: the English row differs`);
    }
  }
});
