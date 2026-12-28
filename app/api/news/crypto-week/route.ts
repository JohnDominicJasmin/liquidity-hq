import { NextResponse } from 'next/server';
import { getCryptoWeek } from '@/lib/newsCryptoWeek';

export const dynamic = 'force-dynamic';

/* GET /api/news/crypto-week: the crypto newsrooms' stories of the last 7 days (headline, source, time; newest first, at most 600), for the AI read's
 * "about this coin" headlines only (row 242). PUBLIC and the same for everyone, as /api/news/recent: the table is readable by anyone. One cached read of
 * ours (5 minutes) serves every browser and every coin (lib/newsCryptoWeek.ts). The shared-cache lifetime is 60 s. */
export async function GET() {
  try {
    const r = await getCryptoWeek();
    return NextResponse.json(
      { rows: r.rows, readAt: new Date(r.readAt).toISOString(), stale: r.stale },
      { headers: { 'Cache-Control': r.stale ? 'public, max-age=0, s-maxage=5' : 'public, max-age=0, s-maxage=60' } },
    );
  } catch {
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
  }
}
