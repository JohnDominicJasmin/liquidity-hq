// Shared in-memory response cache for API routes that fetch third-party data
// (exchange APIs, macro feeds, or paid Grok calls) that's the same for every
// visitor within a short window. Module-level Map survives across requests on
// the same server instance - same pattern used by app/api/econ-calendar.
// Not a distributed cache: fine for a small number of long-lived instances,
// not meant for edge/multi-region deployments.

/* On globalThis, not module scope (QA, #1634): Next may compile instrumentation.ts (which starts lib/memWatch.ts) as a separate module graph from the
   routes, and each graph would get its OWN copy of a module-level Map - the [mem] line would then read an empty cache for ever while the routes filled
   another. One shared state object means every copy of this module sees the same store. */
const shared = ((globalThis as { __lhqApiCache?: { store: Map<string, { ts: number; data: unknown; bytes: number }>; bytes: number } }).__lhqApiCache ??= { store: new Map(), bytes: 0 });
const store = shared.store;

/* SIZE CAP, because a Map that only ever grows is a leak with a slow fuse (#253).
 *
 * Expiry stops an entry being SERVED; it does not free it. So before this, every
 * distinct key ever requested was a permanent allocation holding a full JSON
 * response, for the life of the instance. #242 closed the one route that could
 * mint keys freely - /api/proxy with arbitrary timestamp cursors - but that fixed
 * the caller, not the primitive, and the next caller with a user-controllable key
 * would not have that protection.
 *
 * QA sized this honestly and so will I: nobody has demonstrated memory pressure
 * on a running service, and Render restarts often enough that a slow leak might
 * never surface. This is defence in depth on a shared primitive, not an incident.
 *
 * 500 is generous. The real working set is one entry per (route, params) with a
 * short TTL - dozens, not hundreds - so the cap should never be reached by
 * legitimate traffic. If it is, that is itself the signal that something is
 * minting keys.
 */
const MAX_ENTRIES = 500;

/* BYTE BUDGET, because an entry COUNT is not a memory bound (#1397, prod memory creeping toward its 512 MB limit).
 *
 * 500 entries is only small if the entries are. Several callers cache a whole upstream response (klines, the Bybit fan-out maps, the news and
 * ticker snapshots) and a response can be hundreds of KB, so a cap that is "never reached by legitimate traffic" in count can still hold tens of
 * MB once it fills, and it fills one new key at a time (coin x timeframe x type) over days - the slope seen on prod (~2 MB/h, no traffic spike).
 * The budget counts the JSON text length of each stored value (a close, cheap proxy for its heap size) and evicts least-recently-used entries
 * until the total is back under it. 48 MB leaves the rest of a 512 MB instance to Next itself. One entry larger than the whole budget is kept
 * alone (never refuse to cache the thing just fetched) and goes at the next insert. */
const MAX_BYTES = 48 * 1024 * 1024;

function approxBytes(data: unknown): number {
  try { return JSON.stringify(data)?.length ?? 0; } catch { return 0; }
}

/* LRU, not oldest-inserted. A Map iterates in insertion order, so deleting and
   re-setting on every HIT moves the hot keys to the end and leaves the cold ones
   at the front to be evicted first.
   This matters for cachedStale specifically: a stale entry being served as a
   fallback is a READ, so it gets promoted and survives. Evicting purely by age
   would drop exactly the entry that is standing in for a dead upstream - turning
   "serving slightly old data" into "every request hits the failing upstream",
   which is the opposite of what cachedStale exists for. */
function touch(key: string, hit: { ts: number; data: unknown; bytes: number }): void {
  store.delete(key);
  store.set(key, hit);
}

function remember(key: string, data: unknown): void {
  const prior = store.get(key);
  if (prior) shared.bytes -= prior.bytes;
  store.delete(key);                 // so a re-write moves to the end too
  const bytes = approxBytes(data);
  store.set(key, { ts: Date.now(), data, bytes });
  shared.bytes += bytes;
  /* while, not if: a cap lowered at runtime should still converge. Stops at one entry so the value just stored is never the one evicted. */
  while (store.size > 1 && (store.size > MAX_ENTRIES || shared.bytes > MAX_BYTES)) {
    const oldest = store.entries().next();
    if (oldest.done) break;          // cannot happen while size > 0, but a
    shared.bytes -= oldest.value[1].bytes;
    store.delete(oldest.value[0]);   // guard is cheaper than an infinite loop
  }
}

/** Entry count. Exported for tests and for anything that wants to assert the cap
 *  holds - the bound is worth nothing if nobody can see it. */
/** When the cached value under `key` was fetched (epoch ms), or null when nothing is cached. A response served from cache is only as fresh as this, whatever the time of the request. */
export function cachedAt(key: string): number | null {
  return store.get(key)?.ts ?? null;
}

/** Whether the entry under `key` is young enough to still be SERVED (younger than `servableMs`, i.e. ttl + the stale window).
 *  An entry past that is only a record: a caller that keeps "the last good result" instead of a partial new one must check this,
 *  not `cachedAt(key) !== null`, or it throws the partial away while nothing good is left to serve (owner sweep 2026-11-18). */
/** The last good value under `key` and when it was fetched, if it is younger than `maxAgeMs`; null otherwise. For a route that
 *  keeps its fail-hold (`cached(..., { failTtlMs })`) but answers a failure with the last good value instead of an error. */
export function cachedPeek<T>(key: string, maxAgeMs: number): { data: T; ts: number } | null {
  const hit = store.get(key) as { ts: number; data: T } | undefined;
  return hit && Date.now() - hit.ts < maxAgeMs ? { data: hit.data, ts: hit.ts } : null;
}

export function cachedServable(key: string, servableMs: number): boolean {
  const ts = store.get(key)?.ts;
  return ts != null && Date.now() - ts < servableMs;
}

export function _cacheSize(): number {
  return store.size;
}

/** Entry count, total approximate bytes and the largest entries - what lib/memWatch.ts logs so a growing instance names what grew. */
export function _cacheStats(top = 5): { entries: number; bytes: number; biggest: Array<{ key: string; bytes: number }> } {
  const biggest = [...store.entries()].map(([key, v]) => ({ key: key.slice(0, 80), bytes: v.bytes })).sort((a, b) => b.bytes - a.bytes).slice(0, top);
  return { entries: store.size, bytes: shared.bytes, biggest };
}

/* IN-FLIGHT REQUESTS, so N concurrent callers produce ONE upstream call (#199).
 *
 * Without this, a TTL cache still stampedes. Checking the store and then
 * awaiting the fetcher is not atomic, so every caller that arrives while the
 * first fetch is in the air sees a miss and starts its own. Measured against
 * the previous implementation:
 *
 *   cached()      20 concurrent cold callers -> 20 upstream calls
 *   cachedStale() 20 concurrent cold callers -> 20 upstream calls
 *   cached()      20 concurrent AT EXPIRY    -> 21 upstream calls
 *
 * Expiry is the worst moment for this: the cache exists because traffic is
 * concentrated, and it dumps that entire concentration on the upstream once per
 * TTL. For /api/funding at a 20s TTL that is three stampedes a minute at
 * Binance, from a cache whose stated purpose is to prevent exactly that.
 *
 * The map is keyed identically to `store` and cleared in a `finally`, so a
 * rejected fetcher does not wedge the key - the next caller retries rather than
 * awaiting a promise that has already failed.
 */
const inflight = new Map<string, Promise<unknown>>();

/* FAILURE MEMORY, opt-in per call (#1473).
 *
 * Without it, a failure is never stored, so the bound a TTL gives only holds
 * while the upstream answers. While it refuses, every caller retries: an
 * upstream that blocks by IP is answered with one request per visitor, the
 * traffic that got the IP blocked. `failTtlMs` holds the last failure for that
 * long and rethrows it without calling the upstream, so a refusing upstream
 * gets at most one request per key per `failTtlMs`.
 *
 * Opt-in because the right answer differs by route. Seconds, not the success
 * TTL: a one-off failure is served for the whole hold, to every caller.
 *
 * A success clears the key's failure. Capped like `store`, for the same reason. */
const failures = new Map<string, { ts: number; error: unknown }>();

/* A FAILURE MAY SAY WHEN IT ENDS (row 232): an error carrying `holdUntil` (a time in ms) is held until then at most, even when the route's hold is
   longer. The exchange guard's short Bybit pause ends after about 5 s (lib/bybitPauseWait.ts), and holding its refusal for a route's 30 s turned
   a 5-second pause into 30 seconds of refusals for that key. Without `holdUntil` nothing changes. */
function failureHeld(fail: { ts: number; error: unknown } | undefined, failTtlMs: number, now: number): boolean {
  if (!fail || now - fail.ts >= failTtlMs) return false;
  const until = (fail.error as { holdUntil?: unknown } | null)?.holdUntil;
  return !(typeof until === 'number' && Number.isFinite(until) && now >= until);
}

function rememberFailure(key: string, error: unknown): void {
  failures.delete(key);
  failures.set(key, { ts: Date.now(), error });
  while (failures.size > MAX_ENTRIES) {
    const oldest = failures.keys().next();
    if (oldest.done) break;
    failures.delete(oldest.value);
  }
}

/** True when `cached(key, ttlMs, f, { failTtlMs })` would really call its fetcher now: no fresh entry, no held failure, no call already in flight
 *  for the key. Reads only. Lets a route charge a caller for an upstream read only when one really leaves (row 204). */
export function cachedWouldFetch(key: string, ttlMs: number, failTtlMs = 0): boolean {
  const hit = store.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) return false;
  const fail = failTtlMs > 0 ? failures.get(key) : undefined;
  if (failureHeld(fail, failTtlMs, Date.now())) return false;
  return !inflight.has(key);
}

export interface CachedOptions {
  /** Hold a failure this long and rethrow it without calling the fetcher.
   *  Omitted or 0: a failure is not held, and the next caller retries. */
  failTtlMs?: number;
}

// Returns the cached value for `key` if it's younger than `ttlMs`, otherwise
// calls `fetcher()`, caches the result, and returns it. Only successful
// results are cached - a throwing fetcher leaves the previous entry (or none)
// in place so a single upstream failure can't poison the cache. With
// `failTtlMs`, the failure itself is held that long (see above).
export async function cached<T>(
  key: string, ttlMs: number, fetcher: () => Promise<T>, opts: CachedOptions = {},
): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.ts < ttlMs) { touch(key, hit); return hit.data as T; }

  const failTtlMs = opts.failTtlMs ?? 0;
  if (failTtlMs > 0) {
    const fail = failures.get(key);
    if (failureHeld(fail, failTtlMs, Date.now())) throw fail!.error;
  }

  /* Note the key namespace: `cached` and `cachedStale` share `store`, so they
     share `inflight` too. That is correct - two callers asking for the same key
     want the same upstream call regardless of which helper they used. */
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const p = (async () => {
    try {
      const data = await fetcher();
      failures.delete(key);
      remember(key, data);
      return data;
    } catch (e) {
      if (failTtlMs > 0) rememberFailure(key, e);
      throw e;
    }
  })().finally(() => { inflight.delete(key); });

  inflight.set(key, p);
  return p;
}

/** How long past its TTL a hot multi-coin read may still be served while it refreshes behind the caller (see cachedRefresh). */
export const STALE_WHILE_REFRESH_MS = 60_000;

/** Same as `cached`, but an entry that has JUST expired is served at once while one background refresh runs.
 *
 *  `cached` makes the first visitor after an expiry wait for the whole upstream read (the 49-coin snapshot and the RSI tables are hundreds of exchange
 *  calls behind 8 shared slots, so that wait is seconds and it also queues chart klines behind it: PM's server-slowness audit, #1651). Here the visitor
 *  gets the previous value and the next one gets the refreshed value.
 *
 *  BOUNDED, because these numbers reach users and the AI prompt: an entry older than `ttlMs + maxStaleMs` is NOT served; the caller waits for a fresh read exactly
 *  as with `cached`. So the oldest data ever shown is `ttlMs + maxStaleMs`, and a failed background refresh does not extend that: it leaves the entry to age out and
 *  the next caller then waits and sees the real error. Concurrent callers share one refresh (the same `inflight` map as `cached`). */
/* A FAILED BACKGROUND REFRESH HOLDS OFF THE NEXT ONE (QA watch item, #2393). Without this, an upstream outage inside the stale window started a refresh on EVERY call (each one failing, each one costing an upstream request);
 *  now a failure sets a short hold per key during which callers still get the stale value and no refresh starts. The hold only suppresses refreshes: it never extends the stale bound (the entry still ages out at
 *  ttlMs + maxStaleMs and the next caller then waits and sees the real error). Cleared by the next success. */
export const REFRESH_FAIL_HOLD_MS = 10_000;
const refreshFailUntil = new Map<string, number>();

export async function cachedRefresh<T>(
  key: string, ttlMs: number, maxStaleMs: number, fetcher: () => Promise<T>,
): Promise<T> {
  const hit = store.get(key) as { ts: number; data: T; bytes: number } | undefined;
  const age = hit ? Date.now() - hit.ts : Infinity;
  if (hit && age >= ttlMs && age < ttlMs + maxStaleMs) {
    touch(key, hit);
    if (!inflight.has(key) && Date.now() >= (refreshFailUntil.get(key) ?? 0)) {
      const p = (async () => {
        const d = await fetcher();
        remember(key, d);
        refreshFailUntil.delete(key);
        return d;
      })().finally(() => { inflight.delete(key); });
      inflight.set(key, p);
      p.catch(() => { /* a failed background refresh keeps the old entry until it ages out and holds the next refresh off for REFRESH_FAIL_HOLD_MS; nobody is waiting on this promise */ refreshFailUntil.set(key, Date.now() + REFRESH_FAIL_HOLD_MS); });
    }
    return hit.data;
  }
  return cached(key, ttlMs, fetcher);
}

/* Same as `cached`, but keeps serving the last good value when the fetcher
 * fails instead of propagating the error.
 *
 * `cached` leaves a stale entry in place on failure but will not hand it back,
 * so a caller gets an exception and typically turns it into a 5xx. For data
 * that barely moves, that is the wrong trade: an all-time high from six hours
 * ago is correct to several decimal places, while a 502 is a hole on the page.
 *
 * Written for /api/ath, which asks CoinGecko's keyless public API for
 * all-time highs. That endpoint rate-limits per IP, and adding a third
 * environment was enough to start tripping it: the qa service returned
 * `{"error":"CoinGecko 429"}` on every attempt while production, on a
 * different instance, was fine. Nothing was wrong with the code - the IP had
 * simply spent its budget, and each failed request re-asked immediately
 * because a 429 is never cached.
 *
 * Only use this where stale is genuinely better than absent. Prices, balances
 * and anything a user acts on directly should fail loudly instead.
 */
export async function cachedStale<T>(
  key: string, ttlMs: number, fetcher: () => Promise<T>,
): Promise<{ data: T; stale: boolean; ageMs: number }> {
  const hit = store.get(key) as { ts: number; data: T; bytes: number } | undefined;
  const age = hit ? Date.now() - hit.ts : Infinity;
  if (hit && age < ttlMs) { touch(key, hit); return { data: hit.data, stale: false, ageMs: age }; }

  try {
    /* Same single-flight as `cached`, and deliberately the SAME map. The
       in-flight promise always resolves to the raw fetcher value rather than
       this function's `{ data, stale, ageMs }` wrapper, so either helper can
       await a promise the other one started. Wrapping happens per caller,
       after the shared await, because `stale` and `ageMs` are properties of
       the CALLER's moment, not of the upstream request. */
    const existing = inflight.get(key) as Promise<T> | undefined;
    const data = existing ? await existing : await (() => {
      const p = (async () => {
        const d = await fetcher();
        remember(key, d);
        return d;
      })().finally(() => { inflight.delete(key); });
      inflight.set(key, p);
      return p;
    })();
    return { data, stale: false, ageMs: 0 };
  } catch (e) {
    /* Deliberately does NOT refresh the timestamp. Every subsequent request
       retries the upstream rather than settling into serving stale data
       forever, so recovery is automatic once the rate limit resets. */
    /* Promote on the STALE path too. This entry is actively standing in for a
       failing upstream, so it is the last thing that should be evicted. */
    if (hit) { touch(key, hit); return { data: hit.data, stale: true, ageMs: age }; }
    throw e;   // nothing cached yet - the caller has to handle a real failure
  }
}

/** `cached()` for a loader that RESERVES a per-user use inside the cache miss (the AI tool routes). Concurrent requests for one key share ONE in-flight loader, so when user A's loader threw A's own block (A is at
 *  their cap, or the usage RPC failed for A), user B, who joined the same in-flight promise and has quota, was handed A's rejection (U10). A block thrown for a DIFFERENT user is not B's answer: the shared entry is gone
 *  (nothing is cached for a failure), so B asks again and, as the next loader, reserves for B. The thrown error carries `blockedUserId`. At most two retries; a cache hit and a joiner of a successful loader are untouched. */
export async function cachedOwn<T>(
  userId: string, key: string, ttlMs: number, fetcher: () => Promise<T>, opts: CachedOptions = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await cached(key, ttlMs, fetcher, opts);
    } catch (e) {
      const blockedUserId = (e as { blockedUserId?: unknown } | null)?.blockedUserId;
      if (typeof blockedUserId === 'string' && blockedUserId !== userId && attempt < 2) continue;
      throw e;
    }
  }
}

