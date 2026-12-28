/* WAITING OUT BYBIT'S SHORT PAUSE INSIDE ONE REQUEST (row 232, PM's choice B, 27 Dec).
 *
 * In the seconds after a five-minute mark Bybit refuses this server for a moment, and the exchange guard (lib/exchangeGuard.ts) then pauses
 * every Bybit call for about 5 s. A read that only Bybit can serve (the candles of gold, BONK, PEPE ...; the market proxy's Bybit types) was
 * answered 502 for those seconds. Serving the last good answer instead is ruled out at exactly those moments: it was read before the close,
 * so the candle that has just closed lacks its final values, and a candle without its final close must not be served.
 *
 * So the request waits for the pause to end and reads ONCE more. The rules:
 *   - only the guard's OWN short pause: a 429 while the guard is cooling Bybit down with at most BYBIT_PAUSE_WAIT_MAX_MS left. A real ban
 *     (a stop of minutes) is never waited for.
 *   - at most BYBIT_PAUSE_WAITERS_MAX requests wait at once; above that the answer is the refusal, as before.
 *   - a request whose visitor has gone (its signal aborted) stops waiting at once, keeps no timer and triggers no read.
 *   - the wait ends with 100 to 600 ms of jitter after the pause, so the waiters do not all ask at the same millisecond; the guard's own
 *     Bybit budget (25 a second, 150 per 5 s) spaces them further, and requests for the same key share one read (lib/apiCache.ts).
 *   - after the wait the caller reads once. If Bybit pauses again, that answer is the refusal.
 * A refusal from such a pause is held by lib/apiCache.ts only until the pause ends (holdUntil), not the route's full failure hold. */
import { exchangeCoolingDown } from './exchangeGuard.ts';

export const BYBIT_PAUSE_WAIT_MAX_MS = 6_000;
/* WHY 60: a waiting request costs a timer and an open connection, nothing else, so memory is not the limit. The limit is what happens when the
   pause ends: every waiter reads at once, and the guard lets Bybit calls out at 25 a second. 60 different reads are out within about 2.5 s, so the
   last waiter still answers well inside the 12 s that the chart and the strategy reads give a request (many waiters share a key, so fewer go out). */
export const BYBIT_PAUSE_WAITERS_MAX = 60;
const JITTER_MIN_MS = 100, JITTER_SPAN_MS = 500;

const g = globalThis as { __lhqBybitPauseWaiting?: number };
/** How many requests are waiting right now (for /api/health-style checks and tests). */
export const bybitPauseWaiting = (): number => g.__lhqBybitPauseWaiting ?? 0;

/** When the guard's short Bybit pause behind this refusal ends, or null when it is not one (another status, no pause, or a stop longer than
 *  BYBIT_PAUSE_WAIT_MAX_MS, which is a ban). */
export function bybitShortPauseEnd(err: unknown, now: number = Date.now()): number | null {
  if ((err as { status?: unknown } | null)?.status !== 429) return null;
  const c = exchangeCoolingDown('bybit', now);
  if (!c) return null;
  return c.until - now <= BYBIT_PAUSE_WAIT_MAX_MS ? c.until : null;
}

/** Marks a refusal from the guard's short Bybit pause so lib/apiCache.ts holds it only until the pause ends. Returns the same error. */
export function holdOnlyForPause<E>(err: E): E {
  const end = bybitShortPauseEnd(err);
  if (end != null && err && typeof err === 'object') (err as { holdUntil?: number }).holdUntil = end;
  return err;
}

/** For a run that has its own budget and no visitor attached (the batch fan-out, lib/bybitFanout.ts): when the guard is in its short Bybit pause, waits
 *  until it ends (plus jitter) and returns true, but only if that end still leaves `minLeftMs` before `deadline`; otherwise false at once, and the run goes
 *  ahead as before. Its callers run inside the cache's single flight, so the visitors asking for the same entry share this one wait and one read. */
export async function waitForBybitPauseWithin(deadline: number, minLeftMs: number, random: () => number = Math.random): Promise<boolean> {
  const now = Date.now();
  const c = exchangeCoolingDown('bybit', now);
  if (!c || c.until - now > BYBIT_PAUSE_WAIT_MAX_MS) return false;
  const until = c.until + JITTER_MIN_MS + Math.floor(random() * JITTER_SPAN_MS);
  if (until + minLeftMs > deadline) return false;
  await new Promise<void>((r) => setTimeout(r, until - now));
  return true;
}

/** Wraps a fetcher so its refusals from a short Bybit pause are held only until the pause ends. */
export function withPauseHold<T>(fetcher: () => Promise<T>): () => Promise<T> {
  return async () => {
    try { return await fetcher(); } catch (e) { throw holdOnlyForPause(e); }
  };
}

/** Waits until the guard's short Bybit pause behind `err` has ended (plus jitter). True: the caller may read once more. False at once when the
 *  refusal is not such a pause, when BYBIT_PAUSE_WAITERS_MAX requests already wait, or when `signal` is already aborted; false as well when the
 *  signal aborts during the wait (the timer is cleared, nothing is read). */
export function waitOutBybitPause(err: unknown, signal?: AbortSignal | null, random: () => number = Math.random): Promise<boolean> {
  const end = bybitShortPauseEnd(err);
  if (end == null || signal?.aborted || bybitPauseWaiting() >= BYBIT_PAUSE_WAITERS_MAX) return Promise.resolve(false);
  g.__lhqBybitPauseWaiting = bybitPauseWaiting() + 1;
  const ms = Math.max(0, end - Date.now()) + JITTER_MIN_MS + Math.floor(random() * JITTER_SPAN_MS);
  return new Promise<boolean>((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      g.__lhqBybitPauseWaiting = Math.max(0, bybitPauseWaiting() - 1);
      resolve(ok);
    };
    const onAbort = () => finish(false);
    const timer = setTimeout(() => finish(!signal?.aborted), ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}
