/* Every coin's candles for the Correlation page, in one answer (PM 2026-12-29; lib/closeSet.ts reads them).
 *
 * ONE CACHE ENTRY PER SHAPE, single-flight (lib/apiCache.ts cached): the first visitor of a window pays the upstream reads, everyone else none.
 * A COMPLETE answer is kept as long as the per-coin route keeps the same candles (1h: 5 minutes, 4h: 15 minutes). AN INCOMPLETE ONE (a coin
 * missing) is kept 30 seconds at most, so one bad minute at an exchange does not leave holes in the page for a quarter of an hour; the page
 * reads the missing coins on its own meanwhile. Only the shapes in CLOSE_SET_SHAPES are served: each is a fan-out of 50 upstream reads. */
import { NextRequest, NextResponse } from 'next/server';
import { cached, cachedPeek } from '@/lib/apiCache';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiError';
import { polledCacheControl } from '@/lib/cacheHeaders';
import { CLOSE_SET_SHAPES, CLOSE_SET_FULL_TTL_MS, closeSetExpiresAt, closeSetRemainingMs, loadCloseSet, type CloseSet } from '@/lib/closeSet';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!rateLimit(`close-set:${getClientIp(req)}`, 60, 60_000)) return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  const q = req.nextUrl.searchParams;
  const interval = q.get('interval');
  const limit = Number(q.get('limit'));
  const shape = CLOSE_SET_SHAPES.find(s => s.interval === interval && s.limit === limit);
  if (!shape && (!interval || !limit)) return NextResponse.json({ error: 'not a shape this page uses' }, { status: 400 });
  const key = `close-set:${shape.interval}:${shape.limit}`;
  try {
    /* the held answer is served while it is younger than its own expiry; `cached` measures age from when the entry was stored, so the expiry is turned
       into that clock (a held set expired already is read again, single-flight) */
    const held = cachedPeek<CloseSet>(key, CLOSE_SET_FULL_TTL_MS[shape.interval]);
    const ttl = held ? Math.max(0, closeSetExpiresAt(held.data, shape.interval) - held.ts) : CLOSE_SET_FULL_TTL_MS[shape.interval];
    const set = await cached(key, ttl, () => loadCloseSet(shape.interval, shape.limit, exchangeFetch as never));
    return NextResponse.json(set, { headers: { 'Cache-Control': polledCacheControl(Math.floor(closeSetRemainingMs(set, shape.interval) / 1000)) } });
  } catch (e) {
    return apiError('market-close-set', e, 502, 'Upstream unavailable');
  }
}
