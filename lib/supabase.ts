import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { clockSkewMs, isSessionStorageKey, noteServerDateHeader, noteServerTime, shiftSessionForClock } from './serverClock.ts';

let _client: SupabaseClient | null = null;

/* Longest any one request to Supabase may take before it is abandoned and the
 * caller sees an ordinary network error (no stuck-forever loading, OWNER-RULES
 * 21). supabase-js has no timeout of its own, so every browser read of a table
 * could wait until the browser gave up. Generous enough for a slow but working
 * database; shorter than the 22 s entitlements budget so a retry still fits. */
export const SUPABASE_FETCH_TIMEOUT_MS = 15000;
/** The most a read may take from start to the last byte of its body (the 15 s above only covers the answer starting). */
export const SUPABASE_BODY_TIMEOUT_MS = 60000;

/** What the server's own clock says, taken from an answer that arrives anyway (lib/serverClock.ts): the Date header of a database read, and a fresh token's expires_at minus expires_in.
 *  ONLY a database (/rest/v1/) or sign-in (/auth/v1/) answer counts, and only one that took under 10 s from sending to arrival by the device's own clock: a laptop that slept between the answer and this code,
 *  or an answer served from a cache with an old Date, would otherwise read as a clock that is hours ahead. Anything else keeps the last value. Never throws, never changes the answer. */
export const SERVER_CLOCK_MAX_ROUNDTRIP_MS = 10_000;
function observeServerClock(input: RequestInfo | URL, res: Response, startedAt: number): Response {
  try {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes('/rest/v1/') && !url.includes('/auth/v1/')) return res;
    const arrivedAt = Date.now();
    if (arrivedAt < startedAt || arrivedAt - startedAt >= SERVER_CLOCK_MAX_ROUNDTRIP_MS) return res;
    noteServerDateHeader(res.headers.get('date'), arrivedAt);
    if (res.ok && url.includes('/auth/v1/token')) {
      void res.clone().json().then((b: { expires_at?: unknown; expires_in?: unknown }) => { if (typeof b.expires_at === 'number' && typeof b.expires_in === 'number') noteServerTime((b.expires_at - b.expires_in) * 1000, arrivedAt); }, () => { /* not JSON: nothing to learn */ });
    }
  } catch { /* observing must never break a request */ }
  return res;
}

/** fetch with a deadline that still honours the caller's own abort signal.
 *  ONLY READS (GET/HEAD) are abandoned: a write that reaches the database but is slow to answer must not be aborted client-side, or the UI would report a failure for a row that exists and a retry would duplicate it (a journal trade, a settings save). Writes, storage uploads and auth calls keep the platform's own behaviour. */
export function fetchWithDeadline(input: RequestInfo | URL, init?: RequestInit, ms = SUPABASE_FETCH_TIMEOUT_MS): Promise<Response> {
  const method = (init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
  const sentAt = Date.now();
  if (method !== 'GET' && method !== 'HEAD') return fetch(input, init).then(res => observeServerClock(input, res, sentAt));
  /* THE 15 s IS FOR THE ANSWER TO START, NOT FOR THE WHOLE BODY. AbortSignal.timeout(ms) also cuts a body that is still arriving, so a big read (a long history, a large list) on a slow phone failed with a false error
   * while data was flowing. Now: no response headers within `ms` aborts as before (the owner rule: nothing waits forever); once they arrive the body gets until SUPABASE_BODY_TIMEOUT_MS from the start, still finite. */
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new DOMException('The operation timed out.', 'TimeoutError')), ms);
  const own = init?.signal;
  if (own) {
    if (own.aborted) ctl.abort(own.reason);
    else own.addEventListener('abort', () => ctl.abort(own.reason), { once: true });
  }
  const startedAt = Date.now();
  return fetch(input, { ...init, signal: ctl.signal }).then(res => {
    clearTimeout(timer);
    const left = Math.max(0, SUPABASE_BODY_TIMEOUT_MS - (Date.now() - startedAt));
    const bodyTimer = setTimeout(() => ctl.abort(new DOMException('The operation timed out.', 'TimeoutError')), left);
    /* Aborting after the body has finished is a no-op, so the timer needs no completion tracking; it only cuts a body that is still arriving at the cap. */
    ctl.signal.addEventListener('abort', () => clearTimeout(bodyTimer), { once: true });
    /* On a server or in a test runner an armed timer keeps the process alive until it fires (the body cap, 60 s, after every finished read: a unit file that made three reads took 61 s to exit). Browsers return a number with no unref, so this is a no-op there. */
    (bodyTimer as unknown as { unref?: () => void }).unref?.();
    return observeServerClock(input, res, sentAt);
  }, e => { clearTimeout(timer); throw e; });
}

/** The auth client's own storage: the browser's localStorage with the session READ moved onto the server's clock. Returns undefined (the library then keeps its own default, which falls back to memory) when
 *  localStorage cannot be used at all (blocked storage, some private modes); and if a write fails later it keeps the value in memory, so a sign-in is never dropped. */
function ownStorage(): { getItem: (k: string) => string | null; setItem: (k: string, v: string) => void; removeItem: (k: string) => void } | undefined {
  if (typeof window === 'undefined') return undefined;
  try { window.localStorage.setItem('lhq_storage_probe', '1'); window.localStorage.removeItem('lhq_storage_probe'); } catch { return undefined; }
  const mem = new Map<string, string>();
  return {
    getItem: (k) => { let v: string | null; if (mem.has(k)) v = mem.get(k) ?? null; else { try { v = window.localStorage.getItem(k); } catch { v = null; } } return isSessionStorageKey(k) ? shiftSessionForClock(v, clockSkewMs()) : v; },
    setItem: (k, v) => { try { window.localStorage.setItem(k, v); mem.delete(k); } catch { mem.set(k, v); } },
    removeItem: (k) => { mem.delete(k); try { window.localStorage.removeItem(k); } catch { /* storage blocked */ } },
  };
}

export function getSupabase(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  // REVERTED 2026-07-20: tried flowType: 'pkce' to keep OAuth tokens out of the
  // URL/browser history. Broke real mobile logins in prod within hours:
  // "PKCE code verifier not found in storage" - the code_verifier PKCE stashes
  // in localStorage doesn't survive if the OAuth hop lands in a different
  // browser/storage context than it started in (PWA-installed shortcut vs.
  // regular tab, Brave routing the Google step through a different profile,
  // etc.) - a known, fairly common PKCE-on-mobile failure mode, not a fluke.
  // This app has no server session (see lib/admin-auth.ts), so the textbook
  // fix (@supabase/ssr, cookie-backed verifier) would mean a much bigger
  // auth-architecture change, not a config flag. Back to the default implicit
  // flow, which has zero storage-continuity requirement across the OAuth hop -
  // reliability over the token-in-URL hardening for now. If PKCE is revisited,
  // it needs real multi-browser mobile testing before going anywhere near prod
  // again, not just a local dev-machine smoke test.
  /* THE SESSION IS READ BY THE SERVER'S CLOCK (lib/serverClock.ts): the library compares the stored token's expiry, a server time, with the device clock, and a device clock that is ahead made it refresh
     on every read and finally lose the session. This only changes what the library READS (expires_at moved by the measured skew); what is stored is untouched, and with a correct clock (skew 0) the
     value is returned exactly as stored. */
  /* Built once per page load, inside the check for the existing client: ownStorage() writes and deletes a probe key, which wakes the storage listeners of the other tabs. */
  if (!_client) {
    const storage = ownStorage();
    _client = createClient(url, key, { global: { fetch: fetchWithDeadline }, ...(storage ? { auth: { storage } } : {}) });
  }
  return _client;
}

/* How long getSession() may take before this gives up and reports "no
 * token" (#1165). Same value and reasoning as AuthProvider's
 * SESSION_RESOLVE_MS / lib/authSession.ts's SIGN_OUT_TIMEOUT_MS: generous
 * enough that a slow-but-working auth backend still returns the real
 * token, short enough that a hang does not stall whatever called this.
 *
 * getSession() can hang rather than reject when the backend it talks to
 * degrades - AuthProvider's own comment on #727 documents supabase-js
 * trying to refresh an expired token on read and never settling either
 * way. That bound only ever protected AuthProvider's own call; every
 * caller of THIS function had none, three separate times (see below).
 *
 * Falling back to "no token" on timeout is not a new failure mode - this
 * function's whole contract is already optional (its own doc comment
 * above), and every caller already handles a missing token by omitting
 * the Authorization header. A slow answer and a missing session look
 * identical to the caller either way; this just guarantees an answer
 * arrives. */
const AUTH_TOKEN_TIMEOUT_MS = 8000;

// Current session's access token, if any - for attaching an optional
// Authorization header to unauthenticated-allowed routes (cmc, econ-calendar)
// so a signed-in caller is attributable, without requiring auth to use them.
//
// The ONE place this reads getSession() - app/alerts/page.tsx and
// components/GrokChat.tsx each carried their own copy of this exact
// function until #1165, the same "one caller gets a fix, the others keep
// the defect" shape lib/authSession.ts's forceSignOut doc comment already
// describes for sign-out. Both now import this one instead.
/* SIGNED OUT, KNOWN WITHOUT ASKING THE AUTH CLIENT (speed sweep, OWNER-RULES 21). Every getSession() takes the
 * auth client's one exclusive lock, and a page load makes about 14 of them; on a busy phone each hand-over waits
 * behind the page's own rendering, so a signed-out visitor's "no session" answer arrived 6-10 s after the page
 * mounted (measured on /arena and /alerts, 4G + 4x CPU) and everything gated on it waited too.
 * supabase-js keeps the session in ONE localStorage key, `sb-<project ref>-auth-token`. With that key absent and
 * no sign-in callback in the address bar (implicit-flow tokens in the hash, an auth error, a PKCE `code`), there
 * is no session for getSession() to find. Anything uncertain (no browser, storage throws, the URL is not parsable)
 * answers false, so the caller takes the normal path. */
/* The page was LOADED with a sign-in callback in its address bar (read ONCE, at module load, before supabase-js clears the hash or a router push replaces the URL). supabase-js then validates the tokens over the network BEFORE it writes the session key, so for that whole page life noStoredSession() would read "signed out" for someone who is signing in (QA review of #2578). */
const LOADED_WITH_CALLBACK = (() => {
  try {
    if (typeof window === 'undefined') return false;
    const { hash, search } = window.location;
    return /access_token|refresh_token|error/.test(hash) || /[?&](code|error)=/.test(search);
  } catch { return true; }
})();

export function noStoredSession(): boolean {
  if (LOADED_WITH_CALLBACK) return false;
  try {
    if (typeof window === 'undefined') return false;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url) return false;
    const key = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
    if (window.localStorage.getItem(key) != null) return false;
    const { hash, search } = window.location;
    if (/access_token|refresh_token|error/.test(hash) || /[?&](code|error)=/.test(search)) return false;
    return true;
  } catch { return false; }
}

export async function getAuthToken(): Promise<string | undefined> {
  const sb = getSupabase();
  if (!sb) return undefined;
  if (noStoredSession()) return undefined;
  // The timeout timer is never cleared when getSession() itself resolves
  // first, which keeps a plain `node --test` process alive until it fires
  // (same shape as lib/rateLimit.ts's sweep interval and
  // lib/authSession.ts's forceSignOut, both QA found the same way).
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data } = await Promise.race([
      sb.auth.getSession(),
      new Promise<{ data: { session: null }; error: null }>(resolve => {
        timer = setTimeout(() => resolve({ data: { session: null }, error: null }), AUTH_TOKEN_TIMEOUT_MS);
      }),
    ]);
    return data.session?.access_token;
  } finally {
    clearTimeout(timer);
  }
}

export interface Signal {
  id?: number;
  coin: string;
  signal: string;
  confidence: number;
  entry_zone: string;
  reasoning: string;
  session: string;
  result?: string;   // 'win' | 'loss' | 'pending' | undefined
  created_at?: string;
}
