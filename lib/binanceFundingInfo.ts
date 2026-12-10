/* SERVER ONLY. The funding interval of each Binance perpetual that is not on the default 8 hours (GET /fapi/v1/fundingInfo), cached for an hour (an interval changes rarely, and only by Binance's own announcement).
 * A read that fails with nothing cached THROWS: the caller must treat Binance's rates as unreadable rather than assume 8 hours, because a 4-hour contract's rate read as an 8-hour one is half its real figure. */
import { exchangeFetch } from '@/lib/exchangeGuard';
import { cachedRefresh } from '@/lib/apiCache';
import { parseBinanceFundingInfo } from '@/lib/fundingInterval';

const HOSTS = ['https://fapi.binance.com', 'https://fapi1.binance.com', 'https://fapi2.binance.com'];
const TTL_MS = 60 * 60_000;
const MAX_STALE_MS = 6 * 60 * 60_000;

export async function getBinanceFundingIntervals(): Promise<Record<string, number>> {
  return cachedRefresh('binance:fundingInfo', TTL_MS, MAX_STALE_MS, async () => {
    for (const host of HOSTS) {
      try {
        const res = await exchangeFetch(`${host}/fapi/v1/fundingInfo`, { cache: 'no-store', signal: AbortSignal.timeout(6_000), headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) continue;
        const rows = await res.json();
        if (Array.isArray(rows)) return parseBinanceFundingInfo(rows);
      } catch { continue; }
    }
    throw new Error('binance fundingInfo unavailable');
  });
}
