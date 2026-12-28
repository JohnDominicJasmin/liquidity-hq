/* Applies the DEV block of the COLUMN migrations (the ones the label script skips because their dev lines are commented) to the LOCAL e2e database only, so a browser test of a feature that saves into the new column runs on the real column.
 *   node qa/localdb/apply-column-migrations.mjs
 * Each listed file keeps its dev statements as "-- alter table lhq_dev_..." / "-- grant ..." lines after a "-- ── dev" marker; those lines are un-commented and run. Refuses anything but the local database port. Add a file name to FILES when its migration adds a column a test needs. */
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const FILES = ['20261228a_user_settings_strategy_chips.sql'];
const DB = 'postgresql://postgres:postgres@127.0.0.1:54322/postgres';
for (const f of FILES) {
  const text = readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/\r\n/g, '\n');
  const i = text.search(/^-- ── dev/m); if (i < 0) { console.error(`[column-migrations] ${f}: no dev marker`); process.exit(1); }
  const sql = text.slice(i).split('\n').slice(1).map((l) => l.replace(/^--\s+(?=(alter table|grant|create index|update) )/i, '')).filter((l) => /^(alter table|grant|create index|update) /i.test(l)).join('\n');
  if (!/lhq_dev_/.test(sql) || /\blhq_(?!dev_)/.test(sql.replace(/lhq_dev_/g, ''))) { console.error(`[column-migrations] ${f}: the dev block does not look like dev-only statements`); process.exit(1); }
  const r = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], { input: sql, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`[column-migrations] ${f}: FAILED\n${r.stderr}`); process.exit(1); }
  console.log(`[column-migrations] ${f}: applied (${sql.split('\n').length} statements)`);
}
