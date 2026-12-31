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

/* 31 Dec (QA): migrations whose dev block is a plain "-- ===== DEV (lhq_dev_) =====" section of LIVE statements (20261230p adds the cancel mark every plan read selects). Only the alter table lines are run. */
const DIRECT = ['20261230p_subscription_cancel_mark.sql'];
for (const f of DIRECT) {
  let text; try { text = readFileSync(`supabase/migrations/${f}`, 'utf8').replace(/\r\n/g, '\n'); } catch { continue; }   // a branch without that file has nothing to add
  const i = text.search(/^-- ===== DEV/m); if (i < 0) { console.error(`[column-migrations] ${f}: no DEV section`); process.exit(1); }
  const sql = text.slice(i).split('\n').slice(1).filter((l) => /^alter table public\.lhq_dev_/i.test(l)).join('\n');
  if (!sql) { console.error(`[column-migrations] ${f}: the DEV section holds no alter table`); process.exit(1); }
  const r = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], { input: sql, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`[column-migrations] ${f}: FAILED\n${r.stderr}`); process.exit(1); }
  console.log(`[column-migrations] ${f}: applied (${sql.split('\n').length} statements)`);
}
/* THE CHECK: a signed-in test account's plan must load. Every column the app's plan read selects (PLAN_ROW_COLUMNS in lib/paidPeriod.ts; the three old ones on a branch without it) has to exist in the runner's database, or every signed-in picture and test would show no plan and no notice. */
{
  let cols = 'role, trial_ends_at, current_period_end';
  try { const m = /export const PLAN_ROW_COLUMNS = '([^']+)'/.exec(readFileSync('lib/paidPeriod.ts', 'utf8')); if (m) cols = m[1]; } catch { /* keep the old three */ }
  const r = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', `select ${cols} from lhq_dev_user_subscriptions limit 0`], { encoding: 'utf8' });
  if (r.status !== 0) { console.error(`[column-migrations] STOP: the plan read selects "${cols}" but the runner database cannot answer it (${(r.stderr || '').trim().split('\n')[0]}). A signed-in test account would show no plan. Add the migration that adds the column to qa/localdb/apply-column-migrations.mjs.`); process.exit(1); }
  console.log(`[column-migrations] the plan read (${cols}) answers on the runner database`);
}

/* QA 1 Jan: the owner's new NO_TRIAL_NOTICE words, stored BEFORE the server starts (it keeps its labels for 10 minutes). Run branch only, never merged. */
{ const r = spawnSync('psql', [DB, '-v', 'ON_ERROR_STOP=1', '-q', '-f', '-'], { input: "insert into lhq_dev_labels (key, locale, value) values ('NO_TRIAL_NOTICE','en','You''re on Free. The free trial is given once per person and not to temporary emails.'), ('NO_TRIAL_NOTICE','ko','지금은 Free입니다. 무료 체험은 1인 1회이며 임시 이메일은 제외됩니다.'), ('NO_TRIAL_NOTICE','zh','您现在使用 Free。免费试用每人仅限一次，不提供给临时邮箱。'), ('NO_TRIAL_NOTICE','ru','У вас Free. Пробный период: один раз на человека, не для временных адресов.') on conflict (key, locale) do update set value = excluded.value, updated_at = now()", encoding: 'utf8' }); if (r.status !== 0) { console.error('[column-migrations] new notice words FAILED\n' + r.stderr); process.exit(1); } console.log('[column-migrations] the new NO_TRIAL_NOTICE words are stored'); }
