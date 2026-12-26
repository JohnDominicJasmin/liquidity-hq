/* THE TWO SLOWEST FIRST ANSWERS STAY WARM (PM 2026-12-24, from QA's quiet-hour table #1263: the RSI table 6.3 s and the premium index 5.8 s for the first request after a quiet stretch).
 *
 * Production only, called from the market ingest job (every five minutes), NOT awaited and never able to throw, like the Hyperliquid sweep:
 *  - the slow RSI group (1h to 1M, about 265 requests) is refreshed in the background when it is past its 15-minute TTL (lib/marketRsi.ts warmRsiSlow);
 *  - the premium index (one request for every symbol) is asked once through the server's own proxy route, which refreshes its held copy when it is past 60 s.
 * Both are served stale-while-revalidate up to 25 and 5 minutes (so a request in between is answered at once) and the answers keep their true time: RSI in its `ts`, the premium index in
 * `x-data-age-ms`. The fast RSI group (5m, Pro, under a second cold) is NOT warmed: it would add about 430,000 requests a month for a read that is not slow. */
import { warmRsiSlow } from './marketRsi.ts';

export const warmsMarketReads = (): boolean => process.env.NEXT_PUBLIC_APP_ENV === 'prod';

export function warmMarketReads(): void {
  try {
    if (!warmsMarketReads()) return;
    warmRsiSlow();
    const port = process.env.PORT || '3000';
    void fetch(`http://127.0.0.1:${port}/api/proxy?type=premium-index`, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
      .then(r => r.arrayBuffer()).catch(() => { /* the next tick tries again */ });
  } catch { /* never breaks the ingest */ }
}
