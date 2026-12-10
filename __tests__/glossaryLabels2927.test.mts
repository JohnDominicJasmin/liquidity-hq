/* QA: PR #2927, the /learn glossary became labels. lib/glossary.ts stays the English source, so each English label must equal it word for word, and each key has five rows in
 * both blocks. WHAT IT CANNOT PROVE: that the translations are right (AI-drafted), or that the page search matches on screen. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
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

/* RE-ANCHORED for #3188 / #3104 (PM 2026-12-10): a later held migration may REWRITE a glossary key (the session-windows entry, the EMA ribbon description). The rows that count for a key are the LAST ones written, so the check reads 20261208e and every later migration in file order and lets a later row replace an earlier one, per (table, key, language). The first migration still has to carry every key in five languages in both blocks. */
const FIRST = '20261208e_labels_learn_glossary.sql';
const blockRows = (sql: string, table: string) => {
  const from = sql.indexOf(`insert into ${table} (`); if (from < 0) return [];
  const to = sql.indexOf('on conflict', from);
  return [...sql.slice(from, to).matchAll(/\('([A-Z0-9_]+)','([a-z]{2})','((?:[^']|'')*)'\)/g)].map((m) => ({ key: m[1], locale: m[2], value: m[3].replace(/''/g, "'") }));
};
test('every key has a row in five languages in both blocks, English rows equal the built-in English; a later held migration may rewrite a key', () => {
  const dir = new URL('../supabase/migrations/', import.meta.url);
  const files = readdirSync(dir).filter((n) => n >= FIRST && n.endsWith('.sql')).sort();
  assert.equal(files[0], FIRST, 'CONTROL: the first glossary migration was not found');
  const wanted = [...Object.values(CATEGORY_LABEL_KEYS), ...Object.values(ENTRY_LABEL_KEYS).flatMap((k) => [k.term, k.definition])];
  const first = read(`supabase/migrations/${FIRST}`);
  for (const table of ['lhq_labels', 'lhq_dev_labels']) {
    const rows0 = blockRows(first, table);
    assert.equal(rows0.length, new Set(rows0.map((r) => r.key)).size * 5, `${table}: ${rows0.length} rows in ${FIRST}`);
    const last = new Map<string, string>(); const wroteIn = new Map<string, string>();
    for (const n of files) for (const r of blockRows(read(`supabase/migrations/${n}`), table)) { if (!(wanted as string[]).includes(r.key)) continue; last.set(`${r.key}|${r.locale}`, r.value); wroteIn.set(`${r.key}|${r.locale}`, n); }
    for (const key of wanted) {
      const locales = ['ar', 'en', 'ko', 'ru', 'zh'].filter((l) => last.has(`${key}|${l}`));
      assert.deepEqual(locales, ['ar', 'en', 'ko', 'ru', 'zh'], `${table} ${key}`);
      assert.equal(last.get(`${key}|en`), EN[key], `${table} ${key}: the LAST English row (${wroteIn.get(`${key}|en`)}) differs`);
    }
  }
});
