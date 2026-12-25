import { NextResponse } from 'next/server';
import { getRecentNews } from '@/lib/newsRecent';

export const dynamic = 'force-dynamic';

/* GET /api/news/recent: the stories of the last 6 hours (newest first, at most 150) for the ticker and the Arena. PUBLIC and the same for everyone: the table is readable by anyone (its policy is `select using (true)`
 * for anon and authenticated), so a signed-out visitor, a Free account and a Pro account get the same rows as the direct read this replaces; what each one SEES of them is decided in the page, as before.
 * One read of ours serves every browser (lib/newsRecent.ts), and it is dropped when the ingest job stores a story. `readAt` is when the database was read; `stale` is true when that read failed and an older good list
 * (at most 30 minutes) was served instead. The shared-cache lifetime is 10 s: a CDN, if one is ever switched on for this path, can hold the list for that long and no longer. */
export async function GET() {
  try {
    const r = await getRecentNews();
    const ageS = Math.max(0, Math.round((Date.now() - r.readAt) / 1000));
    return NextResponse.json(
      { rows: r.rows, readAt: new Date(r.readAt).toISOString(), stale: r.stale },
      { headers: r.stale
        ? { 'Cache-Control': 'public, max-age=0, s-maxage=5', 'X-Data-Stale': `true; age=${ageS}` }
        : { 'Cache-Control': 'public, max-age=0, s-maxage=10' } },
    );
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
