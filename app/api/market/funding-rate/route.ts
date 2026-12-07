/* Funding-rate history for every tracked symbol, in one request (#200). Bybit first, Binance for what Bybit cannot give (#1651): the
 * page's "Current" column is Bybit's, and one venue per row is what makes the average comparable with it. Rows are keyed by the Binance
 * symbol and keep Binance's field names whichever venue answered; `viaFallback` names the ones Binance answered.
 *
 * 45 calls, one per symbol, all with limit=42, and only on /funding. QA measured
 * it as the identical shape to account-ratio and revised their own advice to
 * collect it alongside aggTrades rather than leaving it in the tail.
 *
 * TTL is 15 minutes, not the 60s the trade routes use: funding settles on a
 * fixed EIGHT HOUR schedule, so a 42-point history is unchanged between
 * settlements. A shorter TTL would re-fetch 45 symbols to receive the same
 * numbers.
 */
import { NextRequest, NextResponse } from 'next/server';
import { fundingRates } from '@/lib/fundingRateData';
import { cachedAt } from '@/lib/apiCache';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { apiError } from '@/lib/apiError';
import { reportHealth } from '@/lib/apiHealth';
import { polledCacheControl } from '@/lib/cacheHeaders';

/* Every Binance-listed coin, hype included (#2513): excluding it made /funding report "Binance was unavailable for HYPE" and show Bybit's history, though HYPEUSDT is on Binance futures. */
const MAX_LIMIT = 200;

export async function GET(req: NextRequest) {
  if (!rateLimit(`funding-rate:${getClientIp(req)}`, 120, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  const limit = Number(req.nextUrl.searchParams.get('limit') ?? '42');
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    return NextResponse.json(
      { error: `limit must be an integer between 1 and ${MAX_LIMIT}` }, { status: 400 },
    );
  }

  try {
    const { data, ok, total, stopped, viaFallback } = await fundingRates(limit);

    reportHealth(
      'binance:funding-rate', 'market', !stopped,
      viaFallback?.length
        ? `${ok}/${total}, ${viaFallback.length} via binance-fallback${stopped ? ' (primary rate-limited)' : ''}`
        : (stopped ? `${ok}/${total} then rate-limited` : `${ok}/${total}`),
      ok,
    );
    /* `stopped` distinguishes a rate-limit abort from symbols failing one at a
       time (#665). `ok: 12, total: 49` reads identically for both, and they call
       for opposite responses - back off for the TTL, versus investigate a patchy
       upstream. Omitted when false so the healthy response is unchanged and
       `'stopped' in body` is a valid check, the same convention
       /api/market/snapshot uses for `partial`. Reported unhealthy too: a run cut
       short by a ban is not a success with fewer rows.
       `viaFallback`: which symbols came from Binance rather than
       Bybit - additive, so an all-Bybit response's shape is unchanged. */
    return NextResponse.json({
      data, ok, total,
      ...(stopped ? { stopped: true } : {}),
      ...(viaFallback?.length ? { viaFallback } : {}),
      /* The DATA's age (the 15-minute cache entry), not the request's. */
      ts: cachedAt(`binance:funding-rate:${limit}`) ?? Date.now(),
    }, {
      headers: { 'Cache-Control': polledCacheControl(900) },
    });
  } catch (e) {
    reportHealth('binance:funding-rate', 'market', false, String(e));
    return apiError('market-funding-rate', e, 502, 'Upstream unavailable');
  }
}
