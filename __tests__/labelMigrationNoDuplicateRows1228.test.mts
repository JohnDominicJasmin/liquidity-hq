/* QA, 28 Dec (found by the runner: "20261228d_labels_new_signal_rules.sql: FAILED  ON CONFLICT DO UPDATE command cannot affect row a second time"): a label migration is a set of INSERT ... VALUES (...) ON CONFLICT (key, locale) DO UPDATE statements; Postgres refuses the whole statement when two of its rows name the same (key, locale), so such a migration cannot be applied to ANY database (the DEV block of 20261228d held the eight Arabic rows twice).
 *   D1  in every label migration, within every INSERT statement, no (key, locale) appears twice
 *   D2  CONTROL: the detector finds a planted duplicate, and the migrations it reads hold many statements
 * Written from Postgres' rule, not from the migration. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url);
function duplicates(sql: string): string[] {
  const out: string[] = [];
  for (const st of sql.replace(/\r\n/g, '\n').split(/;\s*\n/)) {
    if (!/insert\s+into\s+lhq_(dev_)?labels/i.test(st)) continue;
    const seen = new Set<string>();
    for (const m of st.matchAll(/^\s*\('([A-Z0-9_]+)'\s*,\s*'([a-z]{2})'\s*,/gm)) { const k = `${m[1]}|${m[2]}`; if (seen.has(k)) out.push(k); seen.add(k); }
  }
  return out;
}
test('D1. no label migration names a (key, locale) twice in one insert', () => {
  const bad: string[] = []; let statements = 0;
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(f, DIR), 'utf8'); statements += (sql.match(/insert\s+into\s+lhq_(dev_)?labels/gi) ?? []).length;
    const d = duplicates(sql); if (d.length) bad.push(`${f}: ${[...new Set(d)].slice(0, 4).join(', ')}${new Set(d).size > 4 ? ' ...' : ''} (${new Set(d).size} keys)`);
  }
  assert.ok(statements > 100, `CONTROL: only ${statements} label insert statements read`); assert.deepEqual(bad, [], 'a migration with a repeated (key, locale) cannot be applied');
});
test('D2. CONTROL: a planted duplicate is found, and a clean statement is not', () => {
  assert.deepEqual(duplicates("insert into lhq_labels (key, locale, value) values\n  ('A_B','en','x'),\n  ('A_B','ar','y'),\n  ('A_B','en','z')\non conflict (key, locale) do update set value = excluded.value;"), ['A_B|en']);
  assert.deepEqual(duplicates("insert into lhq_labels (key, locale, value) values\n  ('A_B','en','x'),\n  ('A_B','ar','y')\non conflict (key, locale) do update set value = excluded.value;\ninsert into lhq_dev_labels (key, locale, value) values\n  ('A_B','en','x')\non conflict (key, locale) do update set value = excluded.value;"), []);
});
