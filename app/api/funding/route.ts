import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiError';
import { COINS, BINANCE_SYMS, BYBIT_SYMS } from '@/lib/coins';
import { rateLimit, getClientIp } from '@/lib/rateLimit';
import { cachedRefresh, cachedPeek } from '@/lib/apiCache';
import { reportHealth, healthError } from '@/lib/apiHealth';
import { polledCacheControl } from '@/lib/cacheHeaders';
import { exchangeFetch } from '@/lib/exchangeGuard';
import { fundingScaleTo8h } from '@/lib/fundingInterval';
import { getBinanceFundingIntervals } from '@/lib/binanceFundingInfo';

export const dynamic = 'force-dynamic';
/* EVERY RATE THIS ROUTE RETURNS IS PER 8 HOURS (lib/fundingInterval.ts). A contract's own interval is not always 8 hours: Bybit lists 4-hour and 1-hour contracts and Binance has moved some perpetuals to 4 h or 1 h, so the raw
   rate of a 4-hour contract is half its 8-hour figure. Both venues are scaled by each contract's interval before the table is built. */
/* FUNDING SETTLES ON A SCHEDULE OF HOURS (every 8 h for most contracts, every 4 h or 1 h for some), so a rate read two minutes ago is as good as one read now for what this route feeds (the Funding table and its sparklines). It used to be re-read every 20 s. Fresh for 2 minutes,
   then served for up to 5 more while ONE refresh runs in the background (lib/apiCache.ts cachedRefresh; a failed refresh holds off for 10 s and the entry still ages out). The response carries `ts` (when the numbers were READ),
   so a screen can say how old they are. Nothing that DECIDES (alerts, the squeeze score) reads this route. */
const CACHE_TTL = 120_000;
const CACHE_MAX_STALE = 300_000;
/* When a read fails past that, the last good table is still served this long, flagged with its age (#1651). */
const LAST_GOOD_MS = 60 * 60_000;

interface BNTicker { symbol: string; lastFundingRate: string; nextFundingTime: number }
interface BBTicker { symbol: string; fundingRate: string; nextFundingTime: string; fundingIntervalHour?: string }

const BN_HOSTS = [
  'https://fapi.binance.com',
  'https://fapi1.binance.com',
  'https://fapi2.binance.com',
];

async function getBinance(): Promise<{ rates: Record<string, number>; nextMs: Record<string, number>; hours: Record<string, number> }> {
  /* The intervals first: a Binance rate is not used without knowing its contract's interval (a read that fails with nothing cached gives no Binance rates, never an assumed 8 h). */
  let intervals: Record<string, number>;
  try { intervals = await getBinanceFundingIntervals(); } catch { return { rates: {}, nextMs: {}, hours: {} }; }
  for (const host of BN_HOSTS) {
    try {
      const ac  = new AbortController();
      const tid = setTimeout(() => ac.abort(), 6000);
      const res = await exchangeFetch(`${host}/fapi/v1/premiumIndex`, {
        cache: 'no-store',
        signal: ac.signal,
        headers: { 'User-Agent': 'Mozilla/5.0' },
      });
      clearTimeout(tid);
      if (!res.ok) continue;
      const data = await res.json() as BNTicker[];
      if (!Array.isArray(data) || data.length === 0) continue;
      const rates: Record<string, number> = {};
      const nextMs: Record<string, number> = {};
      const hours: Record<string, number> = {};
      for (const item of data) {
        const coin = Object.entries(BINANCE_SYMS).find(([, sym]) => sym === item.symbol)?.[0];
        if (coin) {
          const rate = parseFloat(item.lastFundingRate);
          if (Number.isFinite(rate)) rates[coin] = rate * fundingScaleTo8h(intervals[item.symbol]);   // per 8 hours
          nextMs[coin] = item.nextFundingTime;
          hours[coin]  = intervals[item.symbol] ?? 8;   // the contract's own interval, for the page's next-rate estimate
        }
      }
      return { rates, nextMs, hours };
    } catch { continue; }
  }
  return { rates: {}, nextMs: {}, hours: {} };
}

async function getBybit(): Promise<{ rates: Record<string, number>; nextMs: Record<string, number> }> {
  const res = await exchangeFetch('https://api.bybit.com/v5/market/tickers?category=linear', { cache: 'no-store' });
  if (!res.ok) throw new Error(`Bybit ${res.status}`);
  const data = await res.json() as { result?: { list?: BBTicker[] } };
  const rates: Record<string, number> = {};
  const nextMs: Record<string, number> = {};
  for (const item of data.result?.list ?? []) {
    const coin = Object.entries(BYBIT_SYMS).find(([, sym]) => sym === item.symbol)?.[0];
    if (coin) {
      if (item.fundingRate && Number.isFinite(parseFloat(item.fundingRate))) rates[coin] = parseFloat(item.fundingRate) * fundingScaleTo8h(item.fundingIntervalHour);   // per 8 hours
      if (item.nextFundingTime) nextMs[coin] = parseInt(item.nextFundingTime);
    }
  }
  return { rates, nextMs };
}

export async function GET(req: NextRequest) {
  if (!rateLimit(`funding:${getClientIp(req)}`, 20, 60_000)) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }
  try {
    const result = await cachedRefresh('funding', CACHE_TTL, CACHE_MAX_STALE, async () => {
      const [bnResult, bbResult] = await Promise.allSettled([getBinance(), getBybit()]);

      const bn = bnResult.status === 'fulfilled' ? bnResult.value : { rates: {}, nextMs: {}, hours: {} as Record<string, number> };
      const bb = bbResult.status === 'fulfilled' ? bbResult.value : { rates: {}, nextMs: {} };

      // allSettled means neither exchange failing can fail the request - the
      // response is still a 200, just full of nulls, which on screen is a table
      // of dashes that looks like a market with no funding rather than a dead
      // feed. getBinance() additionally swallows its own failures by walking
      // three hosts and returning {} if all of them miss, so even a rejection
      // is not the signal here: zero rates is.
      //
      // Separate sources from binance:klines / bybit:klines deliberately -
      // these are different endpoints on the same hosts and can fail
      // independently, and "funding is stale but candles are fine" is a
      // distinction worth being able to see.
      reportHealth('binance:funding', 'market', Object.keys(bn.rates).length > 0,
        bnResult.status === 'rejected' ? healthError(bnResult.reason)
          : `${Object.keys(bn.rates).length} coins`,
        Object.keys(bn.rates).length);
      reportHealth('bybit:funding', 'market', Object.keys(bb.rates).length > 0,
        bbResult.status === 'rejected' ? healthError(bbResult.reason)
          : `${Object.keys(bb.rates).length} coins`,
        Object.keys(bb.rates).length);

      /* BOTH EXCHANGES EMPTY IS A FAILURE (PM audit 2026-11-17): the all-blank table used to be cached as a success and read as "no funding". Throwing keeps the last good entry serving (cachedRefresh) and answers an error when there is none. */
      if (Object.keys(bn.rates).length === 0 && Object.keys(bb.rates).length === 0) {
        throw new Error('funding: both exchanges returned no rates');
      }

      const data = COINS.map(coin => ({
        coin,
        binance:       bn.rates[coin] ?? null,
        bybit:         bb.rates[coin] ?? null,
        nextFundingMs: bn.nextMs[coin] ?? bb.nextMs[coin] ?? null,
        binanceHours:  bn.hours[coin] ?? null,
      }));

      return { data, ts: Date.now() };
    });
    /* Edge cache, so upstream cost stops scaling with visitors (#177).
       Funding settles every 8, 4 or 1 hours depending on the contract, so 60s is already far tighter
       than the data moves. CACHE_TTL above is the in-process cache and only
       collapses concurrent requests on ONE instance; this collapses them across
       every visitor. The two are complementary, not duplicates.
       Success only - the 429 and the 500 above must never be cached, or one
       rate-limited request serves an error to everyone for a minute. */
    return NextResponse.json(result, {
      headers: { 'Cache-Control': polledCacheControl(60) },
    });
  } catch (err) {
    const last = cachedPeek<unknown>('funding', LAST_GOOD_MS);
    if (last) {
      return NextResponse.json(last.data, {
        headers: { 'Cache-Control': 'no-store', 'x-data-stale': '1', 'x-data-age-ms': String(Date.now() - last.ts) },
      });
    }
    return apiError('funding', err, 502, 'Request failed');
  }
}
