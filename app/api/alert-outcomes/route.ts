import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { SHOW_PERFORMANCE_STATS } from '@/lib/flags';
import { ALERT_OUTCOME_RULES } from '@/lib/alertOutcomeRules';

export const dynamic = 'force-dynamic';

type Admin = Pick<ReturnType<typeof getSupabaseAdmin>, 'from'>;

/* The alert track record, read on the server. Only rows whose 24 h outcome is resolved are returned: a row is resolved 24 h after it fired, so none is fresher than that, and the panel only ever
   counted resolved rows. Newest 500, the same window the panel always read. Public: a stat, no user data.
   IT FOLLOWS THE PANEL'S SWITCH (lib/flags.ts SHOW_PERFORMANCE_STATS, the one that shows components/AlertOutcomes.tsx): switched off, the answer is no rows,
   no database read, and nothing kept in a cache. Switched on, only the alert rules the panel counts (lib/alertOutcomeRules.ts), chosen in the query, so no
   other row takes a place in the 500. `enabled` and `admin` are parameters so both states can be checked without a build or a database. */
export async function alertOutcomesResponse(enabled: boolean, admin: () => Admin): Promise<NextResponse> {
  if (!enabled) return NextResponse.json({ rows: [] }, { headers: { 'Cache-Control': 'no-store' } });
  try {
    const { data, error } = await admin()
      .from(T.alert_fires)
      .select('rule_key, coin, dir, label, fired_at, outcome_pct_24h, resolved_24h, outcome_pct_48h, resolved_48h')
      .in('rule_key', [...ALERT_OUTCOME_RULES])
      .eq('resolved_24h', true)
      .order('fired_at', { ascending: false })
      .limit(500);
    if (error) return NextResponse.json({ error: 'unavailable' }, { status: 502 });
    return NextResponse.json({ rows: data ?? [] }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=300' } });
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502 });
  }
}

export async function GET() {
  return alertOutcomesResponse(SHOW_PERFORMANCE_STATS, getSupabaseAdmin);
}
