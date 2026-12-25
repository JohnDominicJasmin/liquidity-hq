/* Applies the DEV block of the label migrations that are newer than what production already serves, to the LOCAL e2e database only.
 *   node qa/localdb/apply-label-migrations.mjs [from-prefix]      default 20261223
 * Why: seed-labels.mjs copies the rows production serves today, so a label migration that is not applied to production yet (the Terms
 * termination text, the renewal email sentence, Russian words) is missing from the runner database and a browser check of it would read the old text.
 * Each migration file has a "-- ===================== DEV =====================" block written for lhq_dev_labels, the table name of this database.
 * Needs psql on the runner (ubuntu-latest has it). Refuses anything but the local database port. */
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const FROM = process.argv[2] || '20261223';
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
const MARK = '-- ===================== DEV =====================';
const dir = 'supabase/migrations';
const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && f >= FROM).sort();
let applied = 0;
for (const f of files) {
  const text = readFileSync(`${dir}/${f}`, 'utf8').replace(/\r\n/g, '\n');
  const i = text.indexOf(MARK);
  if (i < 0) { console.log(`[label-migrations] ${f}: no DEV block, skipped`); continue; }
  const sql = text.slice(i + MARK.length);
  if (!/lhq_dev_labels|lhq_dev_/.test(sql)) { console.log(`[label-migrations] ${f}: DEV block names no dev table, skipped`); continue; }
  const r = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], { input: sql, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`[label-migrations] ${f}: FAILED ${r.error ? r.error.message : ''}\n${r.stderr}`); process.exit(1); }
  applied++;
  console.log(`[label-migrations] ${f}: applied (${sql.length} chars)`);
}
console.log(`[label-migrations] ${applied} of ${files.length} files applied (from ${FROM})`);
