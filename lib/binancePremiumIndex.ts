/* SERVER ONLY. Binance's premium index for every perpetual (GET /fapi/v1/premiumIndex with no symbol): one read shared by /api/funding and the
 * alert pass, which each made their own. A read is held PREMIUM_INDEX_AGE_MS; readers within that age get the same rows, and readers that arrive
 * while a read is in flight share it (lib/apiCache.ts cached). A failed read is not held, so the next reader asks again. The rows are Binance's
 * own, unchanged: each caller still parses and scales them as before. Throws when no host gave a non-empty list. */
import { exchangeFetch } from '@/lib/exchangeGuard';
import { cached } from '@/lib/apiCache';

export interface BinancePremiumRow { symbol: string; lastFundingRate: string; nextFundingTime: number }

/** How long one read serves. The rate it carries is Binance's estimate for the next settlement, which settles every 8, 4 or 1 hours. */
export const PREMIUM_INDEX_AGE_MS = 0;
const HOSTS = ['https://fapi2.binance.com', 'https://fapi1.binance.com', 'https://fapi.binance.com'];
const CALL_MS = 6_000;

export function readBinancePremiumIndex(): Promise<BinancePremiumRow[]> {
  return cached('binance:premiumIndex:all', PREMIUM_INDEX_AGE_MS, async () => {
    for (const host of HOSTS) {
      try {
        const res = await exchangeFetch(`${host}/fapi/v1/premiumIndex`, { cache: 'no-store', signal: AbortSignal.timeout(CALL_MS), headers: { 'User-Agent': 'Mozilla/5.0' } });
        if (!res.ok) continue;
        const rows = await res.json() as BinancePremiumRow[];
        if (Array.isArray(rows) && rows.length > 0) return rows;
      } catch { continue; }
    }
    throw new Error('binance premiumIndex unavailable');
  }, { failTtlMs: 30_000 });
}
