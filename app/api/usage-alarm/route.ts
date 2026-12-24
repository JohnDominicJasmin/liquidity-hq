import { NextRequest, NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { rowsOverThreshold } from '@/lib/supabaseUsage';
import { sendUsageAlarmEmail } from '@/lib/email';
import { recordApiHealth } from '@/lib/apiHealth';
import { databaseSizeNow, DB_CAP_MB } from '@/lib/dbSize';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

export const dynamic = 'force-dynamic';

/** Warn at 80% of the plan's database limit (PM, 2026-12-23). */
export const DB_ALARM_FRACTION = 0.8;

/* Cron-only, once a day (cron-job.org, header x-cron-secret, like the other scheduled routes). Emails the owner when the DATABASE SIZE is at 80% or more of the plan's limit (lib/dbSize.ts: 500 MB, the Free plan's
 * database size per project, from https://supabase.com/pricing, read 2026-12-23), or when the size could not be read (once per streak, see below).
 *
 * NO TOKEN (PM, 2026-12-23). This used to read the organisation's usage with SUPABASE_MGMT_TOKEN through Supabase's Management API; that token was refused (organisations and projects: 403) and a full-access token
 * in an environment variable is not worth a usage warning. The size is read with the service key the app already has (lib/dbSize.ts), so nothing here needs SUPABASE_MGMT_TOKEN any more.
 * OUTGOING TRAFFIC (egress), the figure that went over on 2026-12-17, is NOT measured here: Supabase has no documented endpoint a limited token can read. It is a manual look at the Supabase dashboard
 * (docs/INFRASTRUCTURE.md), and the row says "traffic: not measured" so nobody reads a green row as covering it. */
export async function GET(req: NextRequest) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  /* EVERY RUN LEAVES ONE ROW (api_health, source 'usage-alarm'; /ops shows it, /api/health reports its age as data_age.alarm_s). A quiet day sent nothing and logged nothing, so a dead schedule and a quiet month looked the same. */
  const size = await databaseSizeNow();
  const rows = size ? [{ org: 'Database', metric: 'DATABASE_SIZE', usage: size.size_mb * 1024 * 1024, limit: DB_CAP_MB * 1024 * 1024, fraction: size.size_mb / DB_CAP_MB }] : [];
  const over = rowsOverThreshold(rows, DB_ALARM_FRACTION);
  const problems = size ? [] : ['The database size could not be read.'];

  /* A READ THAT KEEPS FAILING SAYS "UNKNOWN" ONCE, NOT EVERY MORNING (PM, 2026-12-23). The owner is emailed on the FIRST failed read of a streak, and on every run that finds the size over the limit. A read of the previous row that fails is treated as "first": loud, never silent. */
  let repeatFailure = false;
  if (problems.length > 0) {
    try {
      const { data } = await getSupabaseAdmin().from(T.api_health).select('ok,consecutive_failures').eq('source', 'usage-alarm').maybeSingle();
      repeatFailure = !!data && data.ok === false && Number(data.consecutive_failures) >= 1;
    } catch { repeatFailure = false; }
  }

  await recordApiHealth([{
    source: 'usage-alarm', category: 'other', ok: problems.length === 0,
    detail: size ? `database ${size.size_mb} MB of ${DB_CAP_MB} MB (${Math.round(size.percent)}%)${over.length ? ', over the warning' : ''}; traffic: not measured` : 'read failed: dbsize; traffic: not measured',
    items: rows.length,
  }]);

  if (over.length === 0 && problems.length === 0) return NextResponse.json({ ok: true, over: [], checked: rows.length });
  if (repeatFailure) return NextResponse.json({ ok: true, emailed: false, over: [], problems: problems.length, repeat: true });
  const emailed = await sendUsageAlarmEmail({ over, problems, requests: [], fraction: DB_ALARM_FRACTION });
  return NextResponse.json({
    ok: true,
    emailed,
    over: over.map(r => ({ org: r.org, metric: r.metric, percent: Math.round(r.fraction * 100) })),
    problems: problems.length,
  });
}
