import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { T } from '@/lib/tables';
import { apiError } from '@/lib/apiError';
import { polledCacheControl } from '@/lib/cacheHeaders';

export const dynamic = 'force-dynamic';

/* HOW MANY NEWS SOURCES ARE ANSWERING (path 11 hunt, PM 2026-12-12). The ingest job records every source's health each run (lib/apiHealth.ts: `rss:<name>` for each feed, `finnhub:<category>`). The News page used to
 * say nothing when some of them failed: three dead sources out of ten looked like a normal feed. This returns two numbers and nothing else, so it is public on purpose, like /api/version: no source name, no error text.
 *
 * A source counts as NOT ANSWERING after three failures in a row (one failed run is a blip, not a gap), and only sources the job reported in the last 15 minutes are counted at all: a row nobody updates any more is not a
 * source we depend on. */
const FRESH_MS = 15 * 60_000;
const FAILING_AFTER = 3;

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from(T.api_health)
      .select('source, ok, consecutive_failures, updated_at')
      .or('source.like.rss:*,source.like.finnhub:*');
    if (error) throw new Error(error.message);
    const cutoff = Date.now() - FRESH_MS;
    const rows = (data ?? []).filter(r => Date.parse(String(r.updated_at)) >= cutoff);
    const failing = rows.filter(r => r.ok === false && Number(r.consecutive_failures ?? 0) >= FAILING_AFTER).length;
    return NextResponse.json({ total: rows.length, failing }, { headers: { 'Cache-Control': polledCacheControl(60) } });
  } catch (e) {
    return apiError('news/sources', e, 502, 'Request failed');
  }
}
