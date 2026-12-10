import { NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { purgeUnconfirmedAccounts } from '@/lib/unconfirmedAccounts';
import { deleteOlderInSlices } from '@/lib/sliceDelete';

/* Retention for the alert history (`lhq_alert_fires`), run daily with the service role (#1651, PM decision 2026-11-18: keep 90 days).
 *
 * Same shape as app/api/liq-events/purge: a server-side delete on a schedule, never a browser-side delete. Every reader of this table looks
 * at far less than 90 days (the Track Record reads the newest 500 fires, the outcome dedup a few candles, /ops/crons the last 25 h), so
 * nothing on screen changes. Retention below 100 MB was measured and declined earlier (13 MB of a 32 MB database); 90 days keeps the
 * history the hit-rate work needs and stops the one table that grows with users from growing without bound.
 *
 * SCHEDULING: no code in this repo schedules it; cron-job.org daily (docs/INFRASTRUCTURE.md). POST with an `x-cron-secret` header.
 *
 * The same daily run also removes accounts left unconfirmed for a day (lib/unconfirmedAccounts.ts); only counts are logged.
 * UNCONFIRMED_PURGE_DRY_RUN: set to 1 to count and log only, deleting no account. Unset (or 0) is the real run; any other value is
 * treated as 1, so a mistyped value never deletes. */

export const dynamic = 'force-dynamic';

/** THE retention period, the only definition of it. */
const RETAIN_MS = 90 * 24 * 60 * 60 * 1000;

/** A cutoff that landed in the future would delete the whole table, so the value is checked rather than trusted. */
function cutoffIso(nowMs: number): string | null {
  const cutoff = nowMs - RETAIN_MS;
  if (!Number.isFinite(cutoff) || cutoff <= 0 || cutoff >= nowMs) return null;
  return new Date(cutoff).toISOString();
}

export async function POST(req: Request) {
  if (!checkCronAuth(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const now = Date.now();
  const cutoff = cutoffIso(now);
  if (cutoff == null) {
    console.error(`[alert-fires-purge] refused: cutoff did not compute from now=${now}`);
    return NextResponse.json({ error: 'cutoff_invalid' }, { status: 500 });
  }

  /* TWO INDEPENDENT JOBS, ONE ANSWER (hunt A1, A2). The history delete and the unconfirmed-accounts purge no longer block each other: the second always runs, and a failure of either makes the answer non-200 so the
     scheduler's own failure notice fires (it used to read success while the accounts purge failed, and a failed history delete skipped the accounts purge for the day). */
  let admin: ReturnType<typeof getSupabaseAdmin>;
  try { admin = getSupabaseAdmin(); } catch (e) {
    console.error(`[alert-fires-purge] threw: ${e instanceof Error ? e.message : String(e)}`);
    return NextResponse.json({ error: 'purge_failed' }, { status: 500 });
  }

  let historyError: string | null = null;
  let deleted = 0;
  try {
    /* One day of rows per statement, oldest first (hunt A1): a long gap cannot turn the first run into one statement that times out and fails every day after. */
    const r = await deleteOlderInSlices(admin, T.alert_fires, 'fired_at', Date.parse(cutoff), { sliceMs: 24 * 60 * 60_000, toValue: (ms) => new Date(ms).toISOString(), fromValue: (v) => Date.parse(String(v)) });
    deleted = r.deleted; historyError = r.error;
    if (r.error) console.error(`[alert-fires-purge] delete failed after ${r.deleted} rows in ${r.slices} slices: ${r.error}`);
    // Logged on every run, including the zero: "nothing to delete" and "the job stopped running" look identical from the table alone.
    else console.log(`[alert-fires-purge] deleted=${r.deleted} older_than=${cutoff} slices=${r.slices} complete=${r.complete}`);
  } catch (e) {
    historyError = e instanceof Error ? e.message : String(e);
    console.error(`[alert-fires-purge] threw: ${historyError}`);
  }

  /* PROBLEM REPORTS ARE KEPT 90 DAYS (path 140, PM 2026-12-12): a signed-out sender's reply address is in the row. The same cutoff as the alert history. A table that is not there yet (the
     migration is held) is not a failure of the job: it is logged and skipped. */
  let reportsFailed = false;
  const nothingDeleted = !['', '0'].includes((process.env.UNCONFIRMED_PURGE_DRY_RUN ?? '').trim());   // the same switch as the accounts purge
  if (nothingDeleted) console.log('[problem-reports-purge] dry-run: nothing deleted');
  else {
    try {
      const { error, count } = await admin.from(T.problem_reports).delete({ count: 'exact' }).lt('created_at', cutoff);
      if (error && (error.code === '42P01' || error.code === 'PGRST205')) console.log('[problem-reports-purge] table not present yet: skipped');
      else if (error) { reportsFailed = true; console.error(`[problem-reports-purge] delete failed: ${error.message}`); }
      else console.log(`[problem-reports-purge] deleted=${count ?? 0} older_than=${cutoff}`);
    } catch (e) {
      reportsFailed = true;
      console.error(`[problem-reports-purge] threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  let accountsFailed = false;
  try {
    const dryRun = !['', '0'].includes((process.env.UNCONFIRMED_PURGE_DRY_RUN ?? '').trim());
    const { candidates, kept, removed, failed } = await purgeUnconfirmedAccounts(admin, { nowMs: now, dryRun });
    console.log(dryRun
      ? `[unconfirmed-accounts] dry-run would_remove=${candidates} kept=${kept} removed=0`
      : `[unconfirmed-accounts] removed=${removed} failed=${failed}`);
    if (!dryRun && failed > 0) accountsFailed = true;
  } catch (e) {
    accountsFailed = true;
    console.error(`[unconfirmed-accounts] threw: ${e instanceof Error ? e.message : String(e)}`);
  }

  if (historyError || accountsFailed || reportsFailed) {
    return NextResponse.json({ error: historyError ? 'delete_failed' : accountsFailed ? 'accounts_purge_failed' : 'reports_purge_failed', deleted, historyFailed: !!historyError, accountsFailed, reportsFailed }, { status: 502 });
  }
  return NextResponse.json({ deleted, cutoff, retainDays: RETAIN_MS / 86_400_000 });
}
