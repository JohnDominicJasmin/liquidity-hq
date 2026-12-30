'use client';
import { loadLocalLocale } from '@/lib/labels';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { getSupabase, noStoredSession } from '@/lib/supabase';
import { releasePushOnThisBrowser } from '@/lib/pushRelease';
import { forceSignOut, IDLE_SIGNOUT_EVENT, IDLE_SIGNOUT_KEY, INACTIVITY_MS, LAST_ACTIVE_KEY } from '@/lib/authSession';
import { serverNow } from '@/lib/serverClock';
import { clearUserDrafts } from '@/lib/userDraft';
import { clearKeptChoices, KEPT_PREFIX } from '@/lib/useKeptChoice';
const KEPT_OWNER_KEY = `${KEPT_PREFIX}_owner`;
import { adoptDeviceCopies, clearReadCopies, removeDeviceCopies } from '@/lib/accountStorage';
import type { User } from '@supabase/supabase-js';
import { posthog } from '@/lib/posthogLazy';
import { T } from '@/lib/tables';
import { clearPlanBadgeCache } from '@/lib/planBadgeCache';
import { retryWithBackoff } from '@/lib/retryWithBackoff';
import { planKindOfRow, PLAN_ROW_COLUMNS } from '@/lib/paidPeriod';

// #1119, owner ruling 2026-09-11: a failed/timed-out subscription read is a
// DIFFERENT fact than a confirmed free account, and the two must not collapse
// into the same boolean. 'unknown' only means "every retry failed to get a
// real answer" - it is not fail-open (never grants Pro FEATURES) and not
// fail-closed (never asserts the user is on the free plan). A consumer that
// silently treats 'unknown' the same as 'not_entitled' everywhere it shows
// the user something has not implemented this - it has renamed the bug.
export type EntitlementStatus = 'entitled' | 'not_entitled' | 'unknown';

interface AuthCtx {
  user: User | null;
  loading: boolean;
  role: 'free' | 'pro';
  isPro: boolean;          // PAID Pro only - use for "should we sell them Pro" (e.g. /upgrade)
  isTrial: boolean;        // inside the 14-day signup trial (Pro features, Free AI caps)
  /** The stored role is Pro but the paid period (+48 h) is over: a renewal may still be open at the payment provider. Access is Free. */
  paidLapsed: boolean;
  // The gate for Pro FEATURES. Replaces the old `entitled: boolean` (#1119) -
  // every call site that read `entitled`/`!entitled` needs a conscious
  // decision for 'unknown', not a type that lets it fall through unnoticed.
  // 'not_entitled' covers both a confirmed free account AND the window while
  // entitlementsLoading is still true (the same safe default `entitled` used
  // to carry while unresolved - unchanged, not part of this fix). 'unknown'
  // is reserved for entitlementsLoading having settled with entitlementsError
  // true: every retry exhausted, still no real answer.
  entitlementStatus: EntitlementStatus;
  trialEndsAt: number | null; // ms epoch the trial ends, for the countdown banner
  /** The end of the paid period (ms epoch) of an account whose stored role is Pro, or null. With `paidLapsed` it says when paid Pro ended (PaidEndedNotice). */
  paidEndsAt: number | null;
  // True from the moment `user` resolves until the user_subscriptions read
  // below settles (all retries included). `role` defaults to 'free' before
  // that read completes, so a consumer that paints on `role` alone (rather
  // than gating like the three `authLoading || entitlementStatus === 'entitled'`
  // call sites do) shows a real Pro/Trial account as Free for one frame on
  // every cold load (#1090's nav badge, caught by QA). Existing consumers
  // don't need this - they gate on `entitlementStatus`, which is already
  // 'not_entitled' (the safe default to fail toward) while unresolved. This
  // exists for the one kind of consumer that paints `role` itself and cannot
  // afford to show the wrong tier even briefly.
  entitlementsLoading: boolean;
  // True once every entitlements retry has been exhausted with no real
  // answer (#1119) - `entitlementStatus` reads 'unknown' exactly when this is
  // true. `role`/`trialEndsAt` still fall back to their free/null defaults on
  // this path - unfixed here on purpose, see the fetch effect's own comment -
  // so a consumer that paints `role` directly needs this to know "free" is a
  // guess, not a resolved fact. PlanBadge is the one existing consumer of
  // this exact field (#1089/#1118's display-only cache) and is unaffected by
  // this change - its meaning here is the same "we could not get a real
  // answer" it always was, just arrived at after retries instead of one try.
  entitlementsError: boolean;
  // Re-runs the entitlements fetch (fresh retry sequence) on demand - the
  // Retry action on the 'unknown'-state UI (#1119). Automatic retries already
  // ran and exhausted themselves before entitlementStatus ever reads
  // 'unknown', so this exists for the case where the backend recovers after
  // the user is already looking at a "couldn't verify" card.
  retryEntitlements: () => void;
  signOut: () => Promise<unknown>;
  /** Ends the session on EVERY device, this one included (Settings, with a confirm line). */
  /** Resolves to the error when the server did not sign out the other devices (J2); null when it did. */
  signOutAllDevices: () => Promise<unknown>;
}

const AuthContext = createContext<AuthCtx>({
  user: null,
  loading: true,
  role: 'free',
  isPro: false,
  isTrial: false,
  paidLapsed: false,
  entitlementStatus: 'not_entitled',
  trialEndsAt: null,
  paidEndsAt: null,
  entitlementsLoading: true,
  entitlementsError: false,
  retryEntitlements: () => {},
  signOut: async () => {},
  signOutAllDevices: async () => null,
});

export function useAuth() {
  return useContext(AuthContext);
}

// INACTIVITY_MS and LAST_ACTIVE_KEY are imported from lib/authSession.ts (#1173): the pre-paint
// landing redirect in RootDocument.tsx reads the same window and the same key, and two copies of
// either would drift without anything failing.

/* How long the initial session read may take before the app gives up and
   renders as signed-out (#727). Generous enough that a slow-but-working
   network still resolves to the real session - Render's free plan can be slow
   and QA measured the healthy anonymous path at 2-3s on staging - and short
   enough that a hang does not read as a broken page. The value is a ceiling on
   a failure, not a target: the normal path settles long before it. */
const SESSION_RESOLVE_MS = 8000;
/* Same reasoning as SESSION_RESOLVE_MS, different call: QA reproduced the
   user_subscriptions read hanging indefinitely with no timeout at all
   (#1089) - entitlementsLoading stuck true forever, badge never appears.
   #949/#1025 already document this backend's latency behaviour, so this
   is not a hypothetical.

   NOT reused at SESSION_RESOLVE_MS's own 8s - measured, not assumed:
   building this fix, a real (uninflated, unmocked) load on this project's
   shared dev Supabase genuinely took longer than 8s and tripped the abort,
   which would have been a second, self-inflicted version of the exact bug
   being fixed - a fast, wrong "error" on a request that was only ever slow.
   15s cleared every observed run with real headroom to spare. Generous on
   purpose: this timeout only matters when something is already wrong, so
   the cost of it being too long is a few extra seconds of `entitlementsLoading`
   on that already-bad path, while the cost of too short is exactly the false
   failure just described. */
const ENTITLEMENTS_FETCH_MS = 15000;
/* #1119: retry-with-backoff, built on purpose to replace resilience this read
   used to get BY ACCIDENT. Before #1177's dedup fix, one page load fired this
   effect up to 3 times (object-identity churn on `[user]`), giving 3
   independent chances against a flaky backend for free. Measured live on
   #1119: 2 of 3 real runs had at least one of those accidental attempts fail
   before a later one succeeded; 1 of 3 had every attempt fail. Deduping to a
   single fetch (below, now keyed on `userId`) would have kept only whichever
   attempt happened to run first - on the runs that were observed, that was
   usually the one that failed. This gives the SAME read the SAME number of
   chances on purpose instead.

   3 attempts, matching the number the bug was already validating as enough
   for this backend's actual failure rate - not a round number picked cold.
   1s then 2s backoff between attempts: long enough to give a transient
   hiccup room to clear before trying again, short enough that 3 failed
   attempts at up to ENTITLEMENTS_FETCH_MS each stay a tail case (worst
   case ~48s) rather than the common path - the common path is a real answer
   on attempt 1, same as before this existed. */
const ENTITLEMENTS_MAX_ATTEMPTS = 3;
const ENTITLEMENTS_RETRY_BACKOFF_MS = [1000, 2000];
/* #1173: overall wall-clock budget for the whole retry sequence. Per-attempt
 * bounds accumulated to ~48s worst case (15s x 3 + backoff) against a dead
 * `/rest/v1`, the biggest number in the auth path. This caps the sequence ONCE
 * without shortening the deliberate 15s per-attempt read (#1089): each attempt's
 * AbortSignal is min(ENTITLEMENTS_FETCH_MS, remaining budget), and no attempt or
 * backoff starts once the budget is spent, so the worst case is ~22s to resolve
 * or settle to 'unknown' (#1119) instead of ~48s. Chosen > one full 15s attempt
 * so a single slow-but-working read still completes; the trigger has never been
 * observed on prod (auth mean 0.5s), so this is a worst-case ceiling, not a
 * tuning of the common path. */
const ENTITLEMENTS_OVERALL_BUDGET_MS = 22000;

/* QA-only hook, #1119 follow-up. QA's own finding: the retry-EXHAUSTION path
   (every attempt failing, landing on entitlementStatus 'unknown') had been
   reasoned about from the code but never actually exercised - a
   `page.route()`/`window.fetch` override loses the race on a reload (this
   effect can already be mid-attempt before a test's override installs), and
   forcing a fresh sign-in to retry hits the login form's Turnstile widget.

   `page.addInitScript()` beats both: Playwright guarantees it runs before ANY
   page script, on every navigation including a reload, so a global it sets
   is reliably in place before this effect's first attempt ever checks it -
   no race to lose. Checked inside `attempt()` itself rather than raced
   against the real network call, so a positive answer here goes through the
   EXACT SAME retry loop, backoff and entitlementStatus derivation a real
   failure would, only the network round trip is skipped.

   FAIL-SAFE BY CONSTRUCTION, not by policy: this can only ever produce
   `failed: true`, which this file's own derivation resolves to 'unknown' -
   never 'entitled'. There is no value this flag can hold that grants access,
   so a test (or, in principle, a hostile page) setting it can only make an
   account look LESS entitled than it is, never more - the one thing #1119's
   own ruling requires anyway.

   BUILD-TIME DEAD ON PROD REGARDLESS: NEXT_PUBLIC_APP_ENV is inlined at
   build time (see AGENTS.md/CONTRIBUTING.md's own warning on this), so
   `QA_FORCE_ENTITLEMENTS_FAIL_ENABLED` is the literal `false` in a
   NEXT_PUBLIC_APP_ENV=prod build and the branch below is eliminated from
   the bundle entirely - not a runtime check a clever caller could flip. */
const QA_FORCE_ENTITLEMENTS_FAIL_ENABLED = process.env.NEXT_PUBLIC_APP_ENV !== 'prod';
function qaForcedEntitlementsFailure(): boolean {
  if (!QA_FORCE_ENTITLEMENTS_FAIL_ENABLED) return false;
  if (typeof window === 'undefined') return false;
  return Boolean((window as unknown as { __LHQ_QA_FORCE_ENTITLEMENTS_FAIL__?: boolean }).__LHQ_QA_FORCE_ENTITLEMENTS_FAIL__);
}


// Read by AuthGate - shared here so both sides reference the same literal.
export const BAN_NOTICE_KEY = 'lhq_ban_notice';

// Module-scope (not state) - just suppresses a redundant welcome-email fetch
// if SIGNED_IN refires for the same user within this tab. Not a correctness
// guarantee (resets on reload) - the DB-side dedup in the route is that.
let lastWelcomeCheckUserId: string | null = null;
let lastRestoredWelcomeUserId: string | null = null;   // the restored-session welcome retry, once per page load (item N)

function touchActivity() {
  localStorage.setItem(LAST_ACTIVE_KEY, String(Date.now()));
}

/* `lastSignInAt` is the session's own sign-in time. A session created AFTER the stored last-active stamp is brand new (a magic link, Google or confirm-email full-page load on a browser whose stamp had gone stale), and
   signing it out for the old stamp's sake stranded the user, who then had to request another link. Only a stamp newer than the sign-in can expire a session. */
function isSessionExpired(lastSignInAt?: string | null): boolean {
  const raw = localStorage.getItem(LAST_ACTIVE_KEY);
  if (!raw) return false; // first visit or cleared - let Supabase decide
  const lastActive = Number(raw);
  const signedInAt = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  if (Number.isFinite(signedInAt) && signedInAt > lastActive) return false;
  return Date.now() - lastActive > INACTIVITY_MS;
}

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  /* #1177 source-level fix. Supabase hands back a brand new User object on
     every setUser() call - the initial getSession() resolve, then up to two
     onAuthStateChange fires (SIGNED_IN, INITIAL_SESSION) - for the SAME
     signed-in person, because its own internal bookkeeping fields
     (last_sign_in_at, updated_at, etc.) are not stable across those calls
     even when nothing this app reads actually changed. #1206 fixed the two
     downstream consumers that were re-firing on that churn; this fixes it
     at the source so the next one written is safe by construction.

     CHECKED FIRST, per this issue's own open question: does anything
     legitimately need a NEW object when a field changes? Swept every
     client-side read of a non-id User field (`user.email`/`user?.email` -
     TerminalNav, settings/upgrade pages, app/ops/layout.tsx's deny screen).
     All of them read directly in a render body, not inside a [user]-keyed
     effect or memo, so they already see a fresh value on every AuthProvider
     re-render regardless of this file's own churn (the context's own value
     object is reconstructed every render, unmemoized). `identities` also
     showed up in a grep, but that read is off a raw signup response
     (app/login/page.tsx), not this context's `user` - irrelevant here.
     Nothing found needs id-unchanged-but-object-refreshed to notice a
     value change.

     So the comparison below is deliberately scoped to `id` and `email` -
     the only two fields anything in this app actually reads off `user` -
     not every field Supabase's object carries. If a future consumer starts
     reading another field (user_metadata, phone, ...) off `user`, add it
     here, or that field's changes will go unnoticed by anything keyed on
     `[user]` instead of reading it directly in render. */
  /* `last_sign_in_at` is compared too, as a time (not as text): the sign-in-again steps (delete account, change email, set a password; app/(main)/login with
     reauth=1, ChangeEmail, DeleteAccount) read it off `user` to see the fresh sign-in. A token refresh does not move it, so a refresh keeps the same object. */
  const setUserStable = useCallback((next: User | null) => {
    const signedInAt = (u: User | null | undefined) => { const t = u?.last_sign_in_at ? Date.parse(u.last_sign_in_at) : NaN; return Number.isFinite(t) ? t : null; };
    setUser(prev => (prev?.id === next?.id && prev?.email === next?.email && signedInAt(prev) === signedInAt(next)) ? prev : next);
  }, []);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<'free' | 'pro'>('free');
  const [paidLapsed, setPaidLapsed] = useState(false);
  const [trialEndsAt, setTrialEndsAt] = useState<number | null>(null);
  const [paidEndsAt, setPaidEndsAt] = useState<number | null>(null);
  // Starts true, same reasoning as `loading`: unknown until proven otherwise,
  // never a default that happens to read as correct.
  const [entitlementsLoading, setEntitlementsLoading] = useState(true);
  const [entitlementsError, setEntitlementsError] = useState(false);
  // Bumped by retryEntitlements() to force a fresh retry sequence on demand -
  // the entitlements-fetch effect below depends on it alongside `userId`, so
  // incrementing it re-runs the effect without needing a user change (#1119).
  const [entitlementsRetryNonce, setEntitlementsRetryNonce] = useState(0);
  // Depend on the id, not the user object - same reasoning as app/ops/layout.tsx's
  // admin check. Supabase hands back a new user object on every setUser() call
  // (including the 2-3 that fire on one page load, see #1177) even when it is
  // the same person; keying the entitlements fetch on the object re-ran it that
  // many times for no reason, which is what made 3 accidental attempts look
  // like resilience in the first place (#1119). The id is what actually decides
  // the answer.
  const userId = user?.id;
  // Tracks the CURRENT user id for the sign-out handler below, which fires
  // with the new (null) session and has no other way to know whose cache
  // to clear. A ref, not state read in that closure - onAuthStateChange's
  // callback is created once inside the effect with `[]` deps, so `user`
  // itself would be permanently stale there.
  const userIdRef = useRef<string | null>(null);
  /* #1173: how long the first session read took. The entitlements read that follows spends the SAME wait the person is sitting through, so its budget is
     what is left of ENTITLEMENTS_OVERALL_BUDGET_MS, never a fresh 22 s on top (QA measured 37 s from navigation with a 6.5 s-held session read). Cleared once
     entitlements settle, so a later re-fetch gets the full budget. */
  const sessionReadMsRef = useRef(0);
  /* The entitlements effect can start from the auth-state event (SIGNED_IN / INITIAL_SESSION) BEFORE the getSession read below settles, so the read's own
     duration is not yet known when the budget is computed (QA measured the leg at the full 22 s). The first entitlements fetch therefore measures from when this
     provider mounted - what the person has actually waited - and later re-fetches get the full budget. */
  const authMountedAtRef = useRef(Date.now());
  const firstEntitlementsRef = useRef(true);
  useEffect(() => { userIdRef.current = user?.id ?? null; }, [user]);
  /* KEPT CHOICES BELONG TO ONE ACCOUNT (security review of #3595): the per-tab picks and typed calculator values (lib/useKeptChoice.ts) are cleared when
     the signed-in account ends or changes in any way - an expiry, a ban, a sign-out in another tab, the idle sign-out - not only on a deliberate sign-out,
     and a tab whose kept values were written under another account drops them when this one is resolved. */
  useEffect(() => {
    if (loading) return;
    const id = user?.id ?? null;
    let owner: string | null = null;
    try { owner = sessionStorage.getItem(KEPT_OWNER_KEY); } catch { /* storage blocked */ }
    // '-' is the signed-out owner: what is kept while signed out is not adopted by the account that signs in next.
    const now = id ?? '-';
    if (owner && owner !== now) clearKeptChoices();
    try { sessionStorage.setItem(KEPT_OWNER_KEY, now); } catch { /* storage blocked */ }
  }, [user, loading]);
  useEffect(() => { if (user?.id) adoptDeviceCopies(user.id); }, [user?.id]);

  useEffect(() => {
    const sb = getSupabase();
    if (!sb) { setLoading(false); return; }
    /* A visitor with no stored session is signed out NOW, not when the auth client's lock gets round to saying so
       (lib/supabase.ts noStoredSession: 6-10 s on a busy phone). The read below still runs and has the last word. */
    if (noStoredSession()) setLoading(false);

    /* Seed initial session, force sign-out if inactive >7 days.
     *
     * BOUNDED, because `loading` staying true is a page-blocking failure and
     * this promise does not always settle (#727).
     *
     * A browser holding an EXPIRED session made `getSession()` hang: supabase-js
     * tries to refresh the token on read, and when that refresh neither resolves
     * nor rejects the `.finally` below never runs, so `loading` stays true
     * forever. `/upgrade` is the one screen that gates its whole render on
     * `loading` (page.tsx:105), so it sat on "Loading…" indefinitely while the
     * rest of the app looked fine - QA measured /dashboard settling in 1ms and
     * /upgrade stuck past 25s in the same browser, same commit.
     *
     * That is the ordinary state of a returning user's browser, since tokens
     * expire by design, and the wall is exactly where they try to pay.
     *
     * The timeout treats "no answer" as "no session" rather than guessing at a
     * user. That is the safe direction: a real session that merely arrives late
     * is still delivered by the onAuthStateChange subscription below, which
     * fires on TOKEN_REFRESHED and SIGNED_IN and sets the user then. The
     * failure this replaces had no recovery path at all.
     *
     * NOT the opposite bug. #377 was a stuck `loading` that GRANTED Pro; this
     * resolves to signed-out, which grants nothing. */
    /* ONE DEADLINE FOR THE WHOLE CHAIN, not one per call.
     *
     * Both awaits were bounded at SESSION_RESOLVE_MS each, which QA flagged as
     * stacking: they cannot both time out (a timed-out read yields no user, so
     * the sign-out branch is not entered), but a read that SUCCEEDS slowly and
     * is then followed by a hanging forceSignOut adds up to ~16s. Narrow - it
     * needs a session idle past the 7-day window - and still finite, but 16s of
     * spinner is not meaningfully better than 25s to the person looking at it.
     *
     * The deadline is taken once, so `loading` resolves within
     * SESSION_RESOLVE_MS of the effect starting no matter how the time is split
     * between the two calls. */
    const readStartedAt = Date.now();
    const deadline = readStartedAt + SESSION_RESOLVE_MS;
    const withTimeout = <T,>(p: PromiseLike<T>): Promise<T | null> =>
      Promise.race([
        Promise.resolve(p),
        new Promise<null>(resolve =>
          setTimeout(() => resolve(null), Math.max(0, deadline - Date.now()))),
      ]);

    withTimeout(sb.auth.getSession()).then(async (res) => {
      sessionReadMsRef.current = Math.min(SESSION_RESOLVE_MS, Date.now() - readStartedAt);
      const data = res?.data;
      const sessionUser = data?.session?.user ?? null;
      if (sessionUser && isSessionExpired(sessionUser.last_sign_in_at)) {
        adoptDeviceCopies(sessionUser.id); // whose they are is known here, before the session ends
        /* Bounded for the same reason as the read above: signOut() is a network
           call and this branch awaits it, so a hang here would keep `loading`
           true just as effectively. forceSignOut itself is now also
           internally time-bounded (#1149, lib/authSession.ts), so this outer
           withTimeout is redundant rather than load-bearing - kept anyway as
           a second, independent bound on `loading` specifically, which is
           what this effect actually promises to resolve. */
        // forceSignOut, not sb.auth.signOut: this path exists to END a session
        // that has outlived its window, so it failing quietly would keep the
        // user signed in past the expiry it is enforcing (#304).
        /* scope 'local': this device's own stale session ends; the user's other devices (one they are using right now) are not signed out with it. */
        await withTimeout(releasePushOnThisBrowser(async () => data?.session?.access_token ?? null));
        await withTimeout(forceSignOut(sb, { scope: 'local' }));
        localStorage.removeItem(LAST_ACTIVE_KEY);
        /* Said on the next screen (#2875 item 12). Drafts are deliberately kept: they come back when the same account signs in. */
        try { localStorage.setItem(IDLE_SIGNOUT_KEY, '1'); window.dispatchEvent(new Event(IDLE_SIGNOUT_EVENT)); } catch { /* storage blocked */ }
        setUserStable(null);
      } else {
        if (sessionUser) touchActivity();
        /* setEntitlementsLoading(true) alongside setUser, same synchronous
           block, batched into the same render - a REAL race found while
           building #1089's cache fix, pre-existing in this file since
           before it. Without this, there is one render frame where `user`
           is already the real one but `entitlementsLoading` still reads
           the stale `false` this effect's own `!user` branch left behind
           on the very first mount (user starts null, so that branch always
           runs once before any real session resolves) - the entitlements
           fetch effect below hasn't re-run yet to flip it back to `true`,
           because effects run after commit, not synchronously with the
           state update that changed `user`. A consumer reading `role`
           during exactly that frame sees the free/null defaults and reads
           them as resolved, not pending - which is the same shape #1095
           fixed for `entitlementsLoading` staying true through the initial
           load, just a narrower, single-frame instance of it neither that
           fix nor its regression test (#1096/#1104, which widen the window
           via an artificial fetch delay) were positioned to catch, because
           the race is in a different pair of effects settling, not in the
           fetch's own duration. */
        if (sessionUser) setEntitlementsLoading(true);
        setUserStable(sessionUser);
      }
    }).finally(() => setLoading(false));
    /* .finally, NOT a trailing statement inside the .then (QA, on #377).
     *
     * `touchActivity` and `isSessionExpired` above both read localStorage bare,
     * and storage throws for real users - Safari private mode, blocked site
     * data, quota. `lib/authSession.ts:43` already wraps its own storage access
     * for exactly this reason.
     *
     * If any of them throws, the handler dies and `loading` stays true for the
     * life of the page. That was harmless until this PR, because a stuck
     * `loading` produced `entitled === false` and the paywall showed. The three
     * call sites now read `authLoading || entitled`, which inverts it:
     *
     *   before   stuck loading -> paywall shown      FAIL CLOSED
     *   after    stuck loading -> Pro content shown  FAIL OPEN
     *
     * A signed-in FREE user whose storage throws would get Arena's Confluence
     * card and both Alerts sections unlocked until they reloaded. The bug is
     * pre-existing; this PR removes the accident that was covering it.
     *
     * `.finally` makes "auth finished trying" true regardless of outcome, which
     * is what `authLoading` means at all three call sites. */

    // Keep in sync on sign-in / sign-out / token refresh
    const { data: { subscription } } = sb.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null;
      // Same race, same fix as the initial session resolve above - batched
      // with setUser so a consumer never sees the new user paired with a
      // stale `entitlementsLoading=false` left over from before this user
      // existed.
      //
      // CORRECTION (#1177): this comment used to claim the entitlements
      // effect "already re-runs... on every user reference change (which a
      // refresh also produces)" - not true since #1119 keyed that effect on
      // `userId`, not `user`, specifically so it would NOT re-run on a
      // same-id refresh. Whether this line's own `setEntitlementsLoading(true)`
      // ever gets flipped back to `false` on a same-id redundant fire (since
      // the effect that would do that isn't re-running) was left open there.
      //
      // ANSWERED (#1376): it never does. Any same-user event - supabase-js
      // re-fires SIGNED_IN when the tab regains visibility, and a token
      // refresh takes this same path - set the flag with nothing to bring it
      // home, so `entitlementsLoading` stayed true for the rest of the page's
      // life and PlanBadge (`if (... || entitlementsLoading) return null`)
      // vanished until reload. Observed live on a production build with a
      // bubbling visibilitychange; the same events dispatched without
      // bubbling never reach supabase's window listener and changed nothing,
      // which is the control that puts the cause here rather than in the
      // harness.
      //
      // So only flag loading when the user actually CHANGED - a different id
      // is the case the fetch effect DOES re-run for, and the one the race
      // this line exists for (a new user paired with a stale `false`) needs.
      // `userIdRef` is the same ref this handler's sign-out branch already
      // reads for the same reason: this callback is created once with `[]`
      // deps, so `user` itself would be permanently stale in here.
      if (u && u.id !== userIdRef.current) setEntitlementsLoading(true);
      setUserStable(u);
      if (!u) {
        setRole('free');
        // Cleanup, not a read for a decision: this is the one place PlanBadge's
        // display-only cache is touched from outside PlanBadge.tsx. A remembered
        // PRO surviving into the next account signed in on this browser would be
        // a real defect (#1089), so it goes the moment there is no user.
        if (userIdRef.current) clearPlanBadgeCache(userIdRef.current);
      }
      /* Idle sign-out: check before refreshing the activity stamp (#136). This callback can run before the load-time check above reads it. */
      if (u && !isSessionExpired(u.last_sign_in_at)) touchActivity();
      // Identify / reset in PostHog so all events are tied to this user.
      // distinct_id is the account's own uuid (u.id), never the email, and NO
      // email is sent as a person property: PostHog must not hold PII (#1398,
      // owner-approved). Purging the email already stored on old person records
      // is a separate cleanup, tracked elsewhere - not done here.
      try {
        if (u) posthog.identify(u.id);
        else    posthog.reset();
      } catch { /* PostHog may not be initialised yet */ }
      // Best-effort welcome-email trigger, covers all 3 signup methods (they
      // all converge on SIGNED_IN). Fires on every real sign-in, not just
      // signups - that's fine, the route itself dedupes via a DB column so
      // the email only ever actually sends once per account. The module-level
      // guard here just avoids a redundant network call if SIGNED_IN refires
      // for the same user within this tab (e.g. multi-tab broadcast).
      /* THE WELCOME IS TRIED AGAIN ON A RESTORED SESSION IN THE ACCOUNT'S FIRST DAY (PM, item N): a send that failed at the first sign-in released its
         claim, but a kept session only restores itself (INITIAL_SESSION), so nothing asked again and after the first day the route calls it too late. Once
         per page load, quietly; the route's claim stops a second mail and its own limit (welcomeIsTooLate) stops a late one. A confirmed address only. */
      const createdMs = u ? Date.parse((u as { created_at?: string }).created_at ?? '') : NaN;
      const restoredFirstDay = event === 'INITIAL_SESSION' && !!u && !!(u as { email_confirmed_at?: string | null }).email_confirmed_at
        && Number.isFinite(createdMs) && Date.now() - createdMs < 86_400_000;
      if (restoredFirstDay && u && session && u.id !== lastRestoredWelcomeUserId) {
        lastRestoredWelcomeUserId = u.id;   // its own guard: the SIGNED_IN block below (welcome and the Whop claim) still runs for a real sign-in
        fetch('/api/auth/welcome-email', { method: 'POST', headers: { Authorization: `Bearer ${session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ locale: loadLocalLocale() }) }).catch(() => {});
      }
      if (event === 'SIGNED_IN' && u && u.id !== lastWelcomeCheckUserId) {
        lastWelcomeCheckUserId = u.id;
        fetch('/api/auth/welcome-email', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session!.access_token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ locale: loadLocalLocale() }),   // X1: the page's language, used until the account has a saved one
        }).catch(() => {});
        /* #1567: a buyer who paid on Whop before this account existed (or was confirmed) has a payment waiting for this email. This is the
           other half of the Whop unlock: the route grants it, once, by the same rules as the webhook. Best effort, and silent: it tells the
           page nothing except how many it applied, and a grant makes the subscription read run again so Pro shows without a reload. */
        fetch('/api/whop/claim', {
          method: 'POST',
          headers: { Authorization: `Bearer ${session!.access_token}` },
        })
          .then(r => (r.ok ? r.json() : null))
          .then((b: { granted?: number } | null) => { if (b && typeof b.granted === 'number' && b.granted > 0) setEntitlementsRetryNonce(n => n + 1); })
          .catch(() => {});
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Push-based ban enforcement - no polling. lhq_user_status mirrors
  // auth.users.banned_until via a DB trigger (Realtime can't watch the auth
  // schema directly); subscribing here means a ban takes effect the moment
  // an admin flips it, instead of waiting up to ~1h for the JWT to naturally
  // refresh and fail its own ban check.
  // Keyed on the id, not `user` itself - see userId's own comment above
  // (#1177): a new user object per setUser() call, same person, used to
  // re-subscribe/unsubscribe this channel up to 3x per page load for no
  // reason.
  useEffect(() => {
    if (!userId) return;
    const sb = getSupabase();
    if (!sb) return;
    const channel = sb
      .channel(`user-status-${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: T.user_status, filter: `user_id=eq.${userId}` },
        (payload) => {
          if ((payload.new as { banned?: boolean } | null)?.banned) {
            localStorage.removeItem(LAST_ACTIVE_KEY);
            // AuthGate reads this once (and clears it) to show a specific
            // suspended message instead of the generic sign-in prompt -
            // without it, this signOut() just silently drops the user with
            // no explanation for why their own open tab went dark.
            sessionStorage.setItem(BAN_NOTICE_KEY, '1');
            // Ban enforcement is a security control, so it must not depend on
            // the logout request succeeding. Before #304's follow-up, a banned
            // user whose request happened to fail simply stayed signed in and
            // nothing said so.
            void forceSignOut(sb);
          }
        },
      )
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, [userId]);

  // Retry-triggerable from outside this effect (the 'unknown'-state UI's
  // Retry button) - see retryEntitlements below.
  const retryEntitlements = () => setEntitlementsRetryNonce(n => n + 1);

  // Fetch subscription role + trial window whenever the user (by id) changes,
  // or a manual retry is requested.
  useEffect(() => {
    if (!userId) { setRole('free'); setPaidLapsed(false); setTrialEndsAt(null); setPaidEndsAt(null); setEntitlementsLoading(false); setEntitlementsError(false); return; }
    const sb = getSupabase();
    if (!sb) { setEntitlementsLoading(false); return; }
    // Set even though the initial state is already `true` - this effect also
    // reruns on a user SWITCH (sign-out then a different sign-in in the same
    // tab), where the previous user's fetch already flipped it false.
    setEntitlementsLoading(true);
    setEntitlementsError(false);
    let cancelled = false;

    /* #1089/#1119: this read had NO bound at all originally - QA reproduced
       it hanging indefinitely, entitlementsLoading stuck true forever with
       no console error. Supabase resolves (rather than rejects) most
       failures, error field included, but an unbounded fetch can still
       simply never settle - .abortSignal(...) is what stops that. Called
       before `.maybeSingle()`: that narrows to a builder type that does not
       expose `.abortSignal()`. Wrapped in Promise.resolve() below because
       the builder's own .then() returns a bare PromiseLike with no .catch()
       at the type level, even though it behaves like a real promise at
       runtime. try/catch (not just .catch() below) covers a genuine
       rejection from that same call, for the same reason. */
    async function attempt(n: number, remainingBudgetMs: number): Promise<{ data: { role?: string; trial_ends_at?: string | null; current_period_end?: string | null } | null; failed: boolean }> {
      if (qaForcedEntitlementsFailure()) return { data: null, failed: true };
      try {
        // #1173: bound this attempt at whichever is shorter - the per-attempt
        // read timeout, or what's left of the overall sequence budget - so a
        // late attempt can't run the full 15s past the budget.
        const { data, error } = await Promise.resolve(
          sb!.from(T.user_subscriptions)
            .select('role, trial_ends_at, current_period_end')
            .eq('user_id', userId!)
            .abortSignal(deadlineSignal(Math.min(ENTITLEMENTS_FETCH_MS, remainingBudgetMs)))
            .maybeSingle(),
        );
        return { data: data ?? null, failed: Boolean(error) };
      } catch {
        return { data: null, failed: true };
      }
    }

    if (firstEntitlementsRef.current) {
      /* Only a start within the session-read window counts as the same wait: someone who sits on the login page and signs in later has waited for nothing yet. */
      const sinceMount = Date.now() - authMountedAtRef.current;
      sessionReadMsRef.current = sinceMount <= SESSION_RESOLVE_MS ? sinceMount : 0;
    }
    (async () => {
      const { result, cancelled: bailedEarly } = await retryWithBackoff(attempt, {
        maxAttempts: ENTITLEMENTS_MAX_ATTEMPTS,
        backoffMs: ENTITLEMENTS_RETRY_BACKOFF_MS,
        isCancelled: () => cancelled,
        // Shared deadline (#1173): the wait already spent on the session read counts, but one full per-attempt read (15 s) always stays possible.
        overallBudgetMs: Math.max(ENTITLEMENTS_FETCH_MS, ENTITLEMENTS_OVERALL_BUDGET_MS - sessionReadMsRef.current),
      });
      if (bailedEarly) return;
      sessionReadMsRef.current = 0;
      firstEntitlementsRef.current = false;
      const { data, failed } = result;

      if (!failed) {
        /* NOT FIXED HERE, ON PURPOSE for a CONFIRMED answer - reported,
           not patched (#1089 audit). `data === null` with `failed: false`
           means Supabase genuinely found no subscription row: a real free
           account, not a failure. `role`/`trialEndsAt` resolving to their
           free/null defaults on that path is correct, not a guess. What
           #1119 fixes is the OTHER path, below: every attempt failing no
           longer resolves to this same free/null shape silently - see
           entitlementStatus's derivation for what a genuine failure now
           produces instead. */
        /* #1630 GO-LIVE 1: paid Pro ends when the paid time (plus the 48 h grace) ends, not only in the AI routes. A stored role of 'pro' with a
           lapsed period end reads as free here, the same rule every server reader now uses (planKindOfRow). */
        setRole(planKindOfRow(data, serverNow()) === 'pro' ? 'pro' : 'free');
        setPaidLapsed(data?.role === 'pro' && planKindOfRow(data, serverNow()) !== 'pro');
        const t = data?.trial_ends_at ? new Date(data.trial_ends_at as string).getTime() : null;
        setTrialEndsAt(t);
        const pe = data?.role === 'pro' && data?.current_period_end ? new Date(data.current_period_end as string).getTime() : NaN;
        setPaidEndsAt(Number.isFinite(pe) ? pe : null);
        setEntitlementsLoading(false);
        setEntitlementsError(false);
        return;
      }
      // Every attempt failed - genuinely unknown. `role`/`trialEndsAt` are
      // left at whatever they already were (free/null on a first load, or
      // the last confirmed answer on a re-fetch) - entitlementsError is the
      // signal that they are not to be trusted, same as before #1119.
      setEntitlementsLoading(false);
      setEntitlementsError(true);
    })();

    return () => { cancelled = true; };
  }, [userId, entitlementsRetryNonce]);

  /* A FAILED PLAN READ HEALS ITSELF WHEN THE CAUSE GOES AWAY. After every attempt failed the status is 'unknown' and Arena's chips are no-ops until the Retry button is pressed; a Pro user whose phone
     lost signal for half a minute stayed in that state after the network came back. While the read is unknown (signed in, error set, none running), the browser coming back online or the tab becoming visible
     runs one fresh bounded sequence. It listens only in that state, so a healthy page carries no listener. */
  useEffect(() => {
    if (!userId || !entitlementsError || entitlementsLoading) return;
    const again = () => { if (document.visibilityState === 'visible') setEntitlementsRetryNonce(n => n + 1); };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => { window.removeEventListener('online', again); document.removeEventListener('visibilitychange', again); };
  }, [userId, entitlementsError, entitlementsLoading]);

  /* SIGN OUT IS THIS DEVICE (PM 2026-12-10): the library's default ended the session on every device and said nothing. `scope: 'local'` ends this one; ending all of them is its own button in Settings (signOutAllDevices). */
  const signOutWithScope = async (scope: 'local' | 'global') => {
    const sb = getSupabase();
    /* This browser's push subscription goes with the sign-out (lib/pushRelease.ts), asked while the session can still say who is asking. */
    await releasePushOnThisBrowser(async () => (await sb?.auth.getSession())?.data.session?.access_token ?? null);
    /* J2: "sign out of all devices" asks the server FIRST. When it fails nothing else changes here: the session, the activity stamp the inactivity expiry
       reads, the typed drafts and the device copies all stay, and Settings says it did not work. */
    let globalDone = false;
    if (scope === 'global') {
      const globalError = await forceSignOut(sb, { scope });
      if (globalError) return globalError;
      globalDone = true;
    }
    localStorage.removeItem(LAST_ACTIVE_KEY);
    clearUserDrafts(); // signing out on purpose leaves nothing typed behind
    if (user) adoptDeviceCopies(user.id);
    removeDeviceCopies();
    if (user) clearReadCopies(user.id); // a deliberate sign-out leaves no reads or briefing behind
    /* The stored session is dropped locally when the server call fails - see
     * forceSignOut in lib/authSession.ts for why, and for the two other paths
     * that need the same guarantee.
     *
     * Callers hard-navigate afterwards rather than router.push, because /login
     * bounces a signed-in user straight back (app/login/page.tsx:57) and a soft
     * navigation keeps every provider alive to be bounced by. */
    const signOutError = globalDone ? null : await forceSignOut(sb, { scope });
    if (signOutError) {
      // The success path clears the badge cache via onAuthStateChange's
      // SIGNED_OUT event above - this is the local-only fallback for when
      // the network signOut() call itself failed, which never fires that
      // event, so it needs the same cleanup done explicitly here.
      if (user) clearPlanBadgeCache(user.id);
      setUserStable(null);
    }
    return null;
  };

  const signOut = () => signOutWithScope('local');
  const signOutAllDevices = () => signOutWithScope('global');

  // Trial expiry is compared against a clock held in state rather than a
  // Date.now() call in the render body. Beyond the purity rule, the old form
  // was wrong in a way users would eventually hit: isTrial only re-evaluated
  // when something else happened to re-render this provider, so on a long-lived
  // tab a trial could keep reporting active well after it had actually ended.
  //
  // Deliberately NOT a polling tick. Every page in the app sits under this
  // provider, so an interval here would re-render the whole tree on a timer for
  // a value that changes exactly once. This schedules a single timeout for the
  // moment the trial ends, re-renders once, and then does nothing further.
  const [clock, setClock] = useState(() => serverNow());
  useEffect(() => {
    if (trialEndsAt === null) return;
    /* The clock is taken fresh whenever the trial end changes: it was set once at mount, so a provider mounted on /login (before a later sign-in, or before a laptop woke from sleep) kept an old `clock` and an ended trial still read as active. */
    setClock(serverNow());
    const ms = trialEndsAt - serverNow();
    if (ms <= 0) return; // already past
    const id = setTimeout(() => setClock(serverNow()), ms + 1_000);
    return () => clearTimeout(id);
  }, [trialEndsAt]);

  const isPro   = role === 'pro';
  // Trial is active only for non-paid users still inside the window. Paid Pro
  // ignores the trial flag entirely (isPro already grants everything).
  const isTrial = !isPro && trialEndsAt !== null && trialEndsAt > clock;

  /* #1119. 'unknown' is checked FIRST but only wins when isPro/isTrial are
     both false - a read that failed after already having confirmed Pro/Trial
     from an earlier successful attempt (a re-fetch on a later retry, or a
     stale-but-real answer this render hasn't re-fetched yet) must not
     downgrade a real Pro account to 'unknown' just because entitlementsError
     is also true from a past attempt. In practice `entitlementsError` and
     `isPro`/`isTrial` are never both meaningfully true at once with the
     effect above (a successful attempt always clears entitlementsError in
     the same update as setting role) - ordered this way anyway so that
     invariant is enforced by this line, not assumed from the effect. */
  const entitlementStatus: EntitlementStatus =
    (isPro || isTrial) ? 'entitled' :
    entitlementsError  ? 'unknown' :
    'not_entitled';

  return (
    <AuthContext.Provider value={{
      user, loading, role,
      isPro, isTrial, paidLapsed, entitlementStatus, trialEndsAt, paidEndsAt,
      entitlementsLoading, entitlementsError, retryEntitlements,
      signOut, signOutAllDevices,
    }}>
      {children}
    </AuthContext.Provider>
  );
}
