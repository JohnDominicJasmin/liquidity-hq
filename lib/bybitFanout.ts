/* Fan out one Bybit per-symbol endpoint across every tracked coin, once (#200).
 *
 * Bybit's account-ratio and open-interest endpoints take ONE symbol per request
 * and have no batch parameter. The client currently loops over ~50 symbols, so
 * every visitor issues ~50 requests for data that is identical for all of them -
 * 393 and 392 calls respectively in QA's measurement, together 60% of what is
 * left after batch 1.
 *
 * A per-symbol proxy route would have moved that loop onto our server without
 * collapsing it: still 50 upstream calls per visitor, just from one IP instead
 * of thousands. Worse, not better - that IP is the one Binance already banned
 * once (#228).
 *
 * So the fan-out happens HERE, behind one cache entry per (endpoint, params).
 * The first visitor in a TTL window pays 50 upstream calls; everyone else pays
 * zero. #201's single-flight means a burst at expiry produces one fan-out rather
 * than one per concurrent visitor, which is the difference between a cache and a
 * thundering herd.
 *
 * The browser side goes from ~50 requests to 1.
 */
import { cachedRefresh, cachedServable, STALE_WHILE_REFRESH_MS } from './apiCache.ts';
import { BYBIT_SYMS } from './coins.ts';
import { runPool, DEFAULT_CONCURRENCY, HttpStatusError, isRateLimitStatus } from './pool.ts';
import { exchangeFetch } from './exchangeGuard.ts';
import { waitForBybitPauseWithin } from './bybitPauseWait.ts';

/** Every symbol this app tracks on Bybit. A closed set, which is what keeps the
 *  cache key space finite - see the note in app/api/market/klines/route.ts. */
const SYMBOLS = Object.values(BYBIT_SYMS);

/** The share of symbols a refresh must bring back to replace an existing good entry. */
export const MIN_COVERAGE = 0.5;

export interface FanoutResult {
  /** symbol -> whatever the caller's `pick` returned. Missing symbols are absent
   *  rather than null: a caller can then tell "we did not get it" from "it is
   *  legitimately zero". */
  data: Record<string, unknown>;
  /** How many symbols came back. Exposed so the route can report health and so a
   *  probe can tell a partial fan-out from a complete one - the #228 lesson: an
   *  empty result must never look like a successful one. */
  ok: number;
  total: number;
  /** True when the run was cut short by a rate-limit stop (418/429/403) rather
   *  than by individual symbols failing (#665, QA's review of #667).
   *
   *  Without this, `ok: 12, total: 49` is ambiguous: it reads identically for
   *  "we were banned on the 13th request and stopped deliberately" and "37
   *  symbols each failed on their own". Those call for opposite responses -
   *  back off for the TTL, versus look at why the upstream is patchy.
   *
   *  Same reason /api/market/snapshot reports `banned` separately from a short
   *  map, and the same reason `partial` exists on its response at all.
   *
   *  Describes the PRIMARY pass only - a run that hit this can still finish
   *  complete via `fallback` below; the two are independent signals. */
  stopped: boolean;
  /** Symbols served by `fallback` rather than the primary upstream (#1077).
   *  Omitted when no symbol needed it, so an all-primary run's shape is
   *  unchanged and `'viaFallback' in result` is a valid check, the same
   *  convention `stopped` above already uses. */
  viaFallback?: string[];
}

/**
 * @param key      cache key, must encode every parameter that changes the result
 * @param ttlMs    how long one fan-out serves
 * @param buildUrl given a symbol, the upstream URL to call
 * @param pick     extract the bit worth keeping from one symbol's response
 *
 * One symbol failing must not lose the other 49 - the same reasoning as
 * /api/market/snapshot's three-way split, and the same trap, so the caller is
 * told how many succeeded rather than being handed a quietly short map.
 *
 * This said "`allSettled`, not `all`" until #665. The tolerance it describes is
 * unchanged; runPool swallows an ordinary per-item failure exactly as
 * `allSettled` did. What changed is that the requests are now BOUNDED - the old
 * shape opened all ~45 at once, which is what produced the missing symbols this
 * text promised the caller would be told about.
 */
/* THE WHOLE FAN-OUT HAS A DEADLINE (#1651). Each call had only the guard's own 15 s, so a host that hung made ~50 symbols wait in turn,
   well past a minute, with the visitor's request held. Now the primary pass stops at FANOUT_PRIMARY_MS, the whole run at
   FANOUT_DEADLINE_MS, and one call never gets more than FANOUT_CALL_MS. A symbol that did not make it is a miss like any other. */
export const FANOUT_DEADLINE_MS = 20_000;
/** Row 232: a wait for Bybit's short pause is taken only if at least this much of the run's budget is left after it. */
const PAUSE_MIN_LEFT_MS = 8_000;
export const FANOUT_PRIMARY_MS = 14_000;
export const FANOUT_CALL_MS = 8_000;

/** The signal for one call that must be over by `until`; throws when that time has already passed. */
function callSignal(until: number): AbortSignal {
  const left = until - Date.now();
  if (left <= 0) throw new Error('fan-out deadline passed');
  return AbortSignal.timeout(Math.min(FANOUT_CALL_MS, left));
}

export async function bybitFanout(
  key: string,
  ttlMs: number,
  buildUrl: (symbol: string) => string,
  pick: (body: unknown) => unknown,
): Promise<FanoutResult> {
  return symbolFanout(SYMBOLS, key, ttlMs, buildUrl, pick);
}

/**
 * The same collapse for any closed symbol list, not just Bybit's.
 *
 * Added for the Binance sweeps in #200 batch 3 - `aggTrades` (360 calls) and
 * `fundingRate` (45). Both are the identical shape: one request per symbol over
 * the app's own coin list, with no batch parameter upstream.
 *
 * `symbols` must be a CLOSED set for the same reason the Bybit version uses one:
 * the cache key is per (endpoint, params), and the fan-out width is the symbol
 * count, so free-text symbols would be both a key leak and an egress amplifier.
 *
 * @param fallback #1077: a second exchange to retry for whatever the primary
 * didn't answer for. Runs as its OWN bounded pool, over only the symbols
 * still missing after the primary pass - not inline per-symbol inside the
 * primary's own pool. That distinction matters under a real ban: the
 * primary pool already stops early on the first 418/429/403 (`isRateLimitStatus`
 * below) rather than spending the rest of its requests into an active ban, and
 * an inline retry would defeat that by making every remaining symbol try the
 * banned host once more before falling back. Retrying only what's missing,
 * once, after the primary pool has already made its stop-or-continue decision,
 * gets every symbol a real chance at the fallback without that cost. A symbol
 * with no fallback mapping (`buildUrl` throwing for it, e.g. a coin the
 * fallback exchange doesn't list) is caught by this pool's own per-item
 * handling exactly like a normal miss - it stays missing, same as today.
 */
export async function symbolFanout(
  symbols: string[],
  key: string,
  ttlMs: number,
  buildUrl: (symbol: string) => string,
  pick: (body: unknown) => unknown,
  // `pick` takes the symbol too - unlike the primary `pick` above, a fallback
  // conversion routinely needs it (e.g. #1233's per-coin price factor), and
  // the primary signature couldn't change without touching every existing
  // caller of this function.
  fallback?: { buildUrl: (symbol: string) => string; pick: (body: unknown, symbol: string) => unknown },
): Promise<FanoutResult> {
  return cachedRefresh(key, ttlMs, STALE_WHILE_REFRESH_MS, async () => {
    /* Bounded, not `symbols.map` inside allSettled (#665).
     *
     * That fired every symbol simultaneously - ~45 requests from one server IP
     * in one burst, at hosts that rate-limit per IP. Losers threw and landed
     * ABSENT from `data`, which the pages render as a blank cell, so the
     * symptom was an arbitrary few symbols missing and a DIFFERENT few on the
     * next run. A mapping bug or an upstream gap would have blanked the same
     * ones every time; that non-determinism is what identified this.
     *
     * `allSettled` was never the problem and the reasoning in the doc comment
     * above still holds - one symbol failing must not lose the other 49. The
     * defect was the WIDTH of the burst. runPool keeps that tolerance and adds
     * the bound,
     * plus the 418/429/403 stop that the two hand-rolled pools in
     * snapshot/route.ts and rsi/route.ts already had and this path did not.
     *
     * Two of the four callers point at Binance - funding-rate at fapi and
     * agg-trades at api.binance.com on a 60s TTL - which is the host that
     * already banned this IP once (#228). */
    const data: Record<string, unknown> = {};
    const started = Date.now();
    const primaryUntil = started + (fallback ? FANOUT_PRIMARY_MS : FANOUT_DEADLINE_MS);
    /* ROW 232: BYBIT'S SHORT PAUSE IS WAITED OUT, inside this run's own budget (lib/bybitPauseWait.ts). In the seconds after a five-minute mark the guard
       pauses Bybit for about 5 s and every symbol of the batch was refused ("fan-out returned nothing for all 50 symbols"). The wait happens before the
       pass, and once more after a pass that the pause stopped, only for the symbols still missing, and only while at least PAUSE_MIN_LEFT_MS of the
       budget remain. This runs inside cachedRefresh's single flight, so all visitors asking for the batch share the one wait and the one read. */
    const primaryIsBybit = symbols.length > 0 && (() => { try { const h = new URL(buildUrl(symbols[0])).hostname; return h === 'bybit.com' || h.endsWith('.bybit.com'); } catch { return false; } })();
    if (primaryIsBybit) await waitForBybitPauseWithin(primaryUntil, PAUSE_MIN_LEFT_MS);
    const primaryPass = (list: string[]) => runPool(list, DEFAULT_CONCURRENCY, async (sym) => {
      const r = await exchangeFetch(buildUrl(sym), { cache: 'no-store', signal: callSignal(primaryUntil) });
      if (!r.ok) throw new HttpStatusError(r.status, `${sym} ${r.status}`);
      const v = pick(await r.json());
      if (v != null) data[sym] = v;
    }, isRateLimitStatus);
    let stopped = await primaryPass(symbols);
    if (stopped && primaryIsBybit) {
      const missing = symbols.filter(s => !(s in data));
      if (missing.length > 0 && await waitForBybitPauseWithin(primaryUntil, PAUSE_MIN_LEFT_MS)) stopped = await primaryPass(missing);
    }

    const viaFallback: string[] = [];
    if (fallback) {
      const missing = symbols.filter(s => !(s in data));
      if (missing.length > 0) {
        await runPool(missing, DEFAULT_CONCURRENCY, async (sym) => {
          const url = fallback.buildUrl(sym);
          const r = await exchangeFetch(url, { cache: 'no-store', signal: callSignal(started + FANOUT_DEADLINE_MS) });
          if (!r.ok) throw new HttpStatusError(r.status, `${sym} fallback ${r.status}`);
          const v = fallback.pick(await r.json(), sym);
          if (v != null) { data[sym] = v; viaFallback.push(sym); }
        }, isRateLimitStatus);
      }
    }

    /* Throwing on a total wipeout rather than caching an empty map. `cached()`
       does not store a rejection, so a refused upstream is retried by the next
       caller instead of being pinned for the TTL - and the route turns this into
       a non-2xx rather than an empty success. */
    if (Object.keys(data).length === 0) {
      throw new Error(`fan-out returned nothing for all ${symbols.length} symbols`);
    }

    /* A PARTIAL REFRESH IS A FAILURE WHEN A GOOD ENTRY EXISTS (PM audit 2026-11-17). If fewer than half of the symbols came back (both venues refusing, a run stopped halfway), replacing the cached map with this
       one blanked cells for the whole TTL and the response still said it was fresh. Throwing keeps the last good entry serving (cachedRefresh holds it for a bounded time) and the response carries that entry's own
       time. With NO earlier entry the partial result is still returned, as before: some cells beat none. */
    if (symbols.length > 0 && Object.keys(data).length / symbols.length < MIN_COVERAGE && cachedServable(key, ttlMs + STALE_WHILE_REFRESH_MS)) {
      throw new Error(`partial fan-out ${Object.keys(data).length}/${symbols.length} for ${key}: keeping the last good result`);
    }

    return {
      data, ok: Object.keys(data).length, total: symbols.length, stopped,
      ...(viaFallback.length ? { viaFallback } : {}),
    };
  });
}
