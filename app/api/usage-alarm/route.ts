import { NextRequest, NextResponse } from 'next/server';
import { checkCronAuth } from '@/lib/cronAuth';
import { readSupabaseUsage, rowsOverThreshold, USAGE_ALARM_FRACTION } from '@/lib/supabaseUsage';
import { sendUsageAlarmEmail } from '@/lib/email';

export const dynamic = 'force-dynamic';

/* Cron-only, once a day (cron-job.org, header x-cron-secret, like the other scheduled routes). Emails the owner when ANY Supabase organisation limit is at 70% or more, or when the check itself could
 * not read the numbers (fail loud: a silent alarm looks the same as a quiet month). With SUPABASE_MGMT_TOKEN unset it does nothing at all. What it reads and why it needs two sources: lib/supabaseUsage.ts.
 * Production only has the token; the same call on any other site would just repeat the same email. */
export async function GET(req: NextRequest) {
  if (!checkCronAuth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const token = process.env.SUPABASE_MGMT_TOKEN;
  if (!token) return NextResponse.json({ ok: true, skipped: 'SUPABASE_MGMT_TOKEN not set' });

  const reading = await readSupabaseUsage(token);
  const over = rowsOverThreshold(reading.rows);
  if (over.length === 0 && reading.problems.length === 0) {
    return NextResponse.json({ ok: true, over: [], checked: reading.rows.length });
  }
  const emailed = await sendUsageAlarmEmail({ over, problems: reading.problems, requests: reading.requests, fraction: USAGE_ALARM_FRACTION });
  return NextResponse.json({
    ok: true,
    emailed,
    over: over.map(r => ({ org: r.org, metric: r.metric, percent: Math.round(r.fraction * 100) })),
    problems: reading.problems.length,
  });
}
