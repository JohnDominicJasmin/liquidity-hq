import { NextRequest, NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { readSupabaseUsage, rowsOverThreshold, USAGE_ALARM_FRACTION } from '@/lib/supabaseUsage';
import { sendUsageAlarmEmail } from '@/lib/email';
import { recordApiHealth } from '@/lib/apiHealth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';

export const dynamic = 'force-dynamic';

/* Cron-only, once a day (cron-job.org, header x-cron-secret, like the other scheduled routes). Emails the owner when ANY Supabase organisation limit is at 70% or more, or when the check itself could
 * not read the numbers (fail loud: a silent alarm looks the same as a quiet month). With SUPABASE_MGMT_TOKEN unset it does nothing at all. What it reads and why it needs two sources: lib/supabaseUsage.ts.
 * Production only has the token; the same call on any other site would just repeat the same email. */
export async function GET(req: NextRequest) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const token = process.env.SUPABASE_MGMT_TOKEN;
  /* EVERY RUN LEAVES ONE ROW (api_health, source 'usage-alarm'; /ops shows it, /api/health reports its age as data_age.alarm_s). A quiet day sent nothing and logged nothing, so a dead schedule and a quiet month looked the same. */
  if (!token) {
    await recordApiHealth([{ source: 'usage-alarm', category: 'other', ok: false, detail: 'skipped: no token' }]);
    return NextResponse.json({ ok: true, skipped: 'SUPABASE_MGMT_TOKEN not set' });
  }

  const reading = await readSupabaseUsage(token);
  const over = rowsOverThreshold(reading.rows);
  /* A READ THAT KEEPS FAILING SAYS "UNKNOWN" ONCE, NOT EVERY MORNING (PM, 2026-12-23: the token is refused, 4 identical emails in 4 days, and the row and the freshness issue already carry the state). The owner is emailed on the FIRST failed read of a streak, and on any run that finds a real figure over the limit. A read of the previous row that fails is treated as "first": loud, never silent. */
  let repeatFailure = false;
  if (reading.problems.length > 0 && over.length === 0) {
    try {
      const { data } = await getSupabaseAdmin().from(T.api_health).select('ok,consecutive_failures').eq('source', 'usage-alarm').maybeSingle();
      repeatFailure = !!data && data.ok === false && Number(data.consecutive_failures) >= 1;
    } catch { repeatFailure = false; }
  }
  await recordApiHealth([{
    source: 'usage-alarm', category: 'other', ok: reading.problems.length === 0,
    /* #3407: the row used to say only "read failed", so three days of failures named no cause. The short codes (an HTTP status or "shape", never a name or a token) say which of the three reads failed. */
    detail: reading.problems.length > 0 ? `read failed: ${reading.codes.join(', ')}` : `checked ${reading.rows.length}, over ${over.length}`, items: reading.rows.length,
  }]);
  if (over.length === 0 && reading.problems.length === 0) {
    return NextResponse.json({ ok: true, over: [], checked: reading.rows.length });
  }
  if (repeatFailure) return NextResponse.json({ ok: true, emailed: false, over: [], problems: reading.problems.length, repeat: true });
  const emailed = await sendUsageAlarmEmail({ over, problems: reading.problems, requests: reading.requests, fraction: USAGE_ALARM_FRACTION });
  return NextResponse.json({
    ok: true,
    emailed,
    over: over.map(r => ({ org: r.org, metric: r.metric, percent: Math.round(r.fraction * 100) })),
    problems: reading.problems.length,
  });
}
