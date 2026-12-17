import { NextResponse } from 'next/server';
import { withAdmin } from '@/lib/admin-auth';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { SHOWN_ERROR_AREAS } from '@/lib/shownErrors';

export const dynamic = 'force-dynamic';

/* Customer-facing errors in the last 24 hours, by area (lib/shownErrors.ts). One exact count per area rather than reading
 * rows back and summing in JavaScript: PostgREST caps a plain select at 1,000 rows, which would silently under-count a bad day. */
export const GET = withAdmin(async () => {
  const admin = getSupabaseAdmin();
  const since = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const results = await Promise.all(SHOWN_ERROR_AREAS.map(async (area) => {
    const { count, error } = await admin.from(T.shown_errors).select('id', { count: 'exact', head: true }).eq('area', area).gte('created_at', since);
    return { area, count: count ?? 0, error: error?.message ?? null };
  }));
  const failed = results.find(r => r.error);
  if (failed) return NextResponse.json({ error: failed.error }, { status: 500 });
  const areas = results.filter(r => r.count > 0).sort((a, b) => b.count - a.count).map(({ area, count }) => ({ area, count }));
  return NextResponse.json({ total: areas.reduce((n, a) => n + a.count, 0), areas, generatedAt: new Date().toISOString() });
});
