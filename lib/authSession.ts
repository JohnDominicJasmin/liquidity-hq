/* Locating the stored Supabase session, so a failed sign-out can still drop it.
 *
 * We never pass a custom `storageKey` to createClient (lib/supabase.ts), so
 * supabase-js uses its default: `sb-<project-ref>-auth-token`. The project ref
 * differs per environment - dev, qa and prod are three different Supabase
 * projects - so the name cannot be hardcoded, and matching by shape is what is
 * left. Chunked sessions (`...-auth-token.0`, `.1`) match too, which is the
 * reason for `includes` rather than `endsWith`.
 *
 * Why this exists at all: see the note on signOut() in AuthProvider (#304).
 * GoTrueClient only clears the session once its POST /logout returns, so a
 * network failure leaves the user signed in with no error surfaced.
 */
export function authTokenKeys(keys: readonly string[]): string[] {
  return keys.filter(k => k.startsWith('sb-') && k.includes('-auth-token'));
}

/* THE INACTIVITY WINDOW HAS TWO READERS NOW, so it lives here rather than in AuthProvider (#1173).
 *
 * AuthProvider enforces it (isSessionExpired -> forceSignOut), and the pre-paint landing redirect in
 * components/RootDocument.tsx has to apply the SAME window before it sends a visitor to /arena -
 * otherwise it redirects someone this app is about to sign out, who then lands on a signed-out Arena
 * instead of the page they asked for.
 *
 * A SECOND LITERAL IS THE FAILURE THIS PREVENTS. The script cannot import at runtime, so the value is
 * interpolated into it at build time from here. Typing `7 * 24 * 60 * 60 * 1000` in both places would
 * let the two drift silently, and the symptom - a visitor redirected a day before or after the app
 * would have expired them - is invisible from either file alone. */
export const INACTIVITY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/** Set when a session was ended for idleness, so the next screen can say so (components/IdleSignOutNotice.tsx). */
/** Did a sign-in happen within `maxAgeMs` (default 10 minutes)? The client's side of the recent-sign-in rule (the server decides for real: lib/authUser.ts signedInRecently). */
export function isRecentSignIn(lastSignInAt: string | null | undefined, maxAgeMs: number = 10 * 60_000, nowMs: number = Date.now()): boolean {
  const t = lastSignInAt ? Date.parse(lastSignInAt) : NaN;
  return Number.isFinite(t) && nowMs - t <= maxAgeMs;
}

export const IDLE_SIGNOUT_KEY = 'lhq_idle_signed_out';
export const IDLE_SIGNOUT_EVENT = 'lhq-idle-signout';
/** Where the last-activity timestamp is stored. Read by AuthProvider and by the pre-paint script. */
export const LAST_ACTIVE_KEY = 'lhq_last_active';

/* One sign-out that survives a failed logout call, for EVERY caller (#304).
 *
 * The first pass at #304 fixed AuthProvider.signOut and nothing else, which QA
 * caught. Three other places called `sb.auth.signOut()` directly and kept the
 * original defect:
 *
 *   app/ops/layout.tsx     the ops console sign-out (two buttons)
 *   AuthProvider           the >7-day inactivity expiry
 *   AuthProvider           BAN ENFORCEMENT
 *
 * The last one is why this is a shared function rather than three copies of a
 * try/catch. Ban enforcement is a security control: a banned user whose logout
 * request happens to fail stays signed in, and nothing reports it. The failure
 * is silent by construction, so it would not have surfaced until someone
 * noticed a banned account still using the app.
 *
 * Not exported as "clear the session" - exported as the ONLY way to sign out,
 * so a future call site cannot reintroduce this by doing the obvious thing.
 */

type SignOutCapable = {
  auth: { signOut: (options?: { scope?: 'global' | 'local' | 'others' }) => Promise<{ error: unknown }> };
};

/** Drop any Supabase session this origin has stored. Never throws. */
export function clearStoredSession(): void {
  try {
    authTokenKeys(Object.keys(localStorage)).forEach(k => localStorage.removeItem(k));
  } catch {
    // Storage can throw (private mode, quota). Callers navigate regardless -
    // do not let this abort whatever cleanup follows.
  }
}

/* How long the network signOut() call may take before this gives up and
 * clears locally anyway (#1149). qa/e2e/signout-resilience.spec.ts already
 * covered a FAILED request (500, aborted connection) - both reject quickly,
 * so the try/catch below always caught them and this function always
 * settled. What it never covered, because Playwright's route interception
 * has no way to express it, is a request that neither resolves nor rejects
 * at all: the owner's report ("clicked Sign Out, nothing happened") turned
 * out to be exactly that - not dead, just outstanding for minutes with the
 * page giving no indication anything was in flight. An unbounded `await`
 * here waits on that promise forever; the button, the drawer, and the hard
 * navigation after it all never run.
 *
 * Same reasoning and the same value as AuthProvider's SESSION_RESOLVE_MS:
 * generous enough that a slow-but-working network still gets the real
 * server-side sign-out, short enough that a hang does not look like a
 * broken button. A ceiling on a failure, not a target - the normal path
 * settles in well under this. */
const SIGN_OUT_TIMEOUT_MS = 8000;

/**
 * Sign out, and guarantee the local session is gone even if the server call
 * fails, rejects, or never answers at all.
 *
 * Returns the error rather than swallowing it, so a caller that wants to report
 * or log the failure can - but the local cleanup has already happened either
 * way, because that is the part that must not be optional. A timeout is
 * reported the same way a real error is: the caller's contract is already
 * "truthy return means clean up locally", and a hang is exactly the case
 * that contract exists for.
 *
 * Still calls the server first, deliberately. Clearing locally without asking
 * would leave a live refresh token on the server on every sign-out, which is
 * strictly worse than the bug being fixed - and is precisely the shortcut QA's
 * healthy-path control in qa/e2e/signout-resilience.spec.ts exists to catch.
 * A hung request is not abandoned either - only this function stops waiting
 * on it; whatever eventually happens on the wire happens regardless.
 */
/** `scope` is supabase-js's: omitted means its default, GLOBAL (every refresh token of the user is revoked, so every device is signed out). The inactivity expiry passes 'local': a stale old browser profile must end ITS OWN
 *  session, not the one the user is actively using on another device. */
export async function forceSignOut(sb: SignOutCapable | null | undefined, opts?: { scope?: 'global' | 'local' | 'others' }): Promise<unknown> {
  if (!sb) return null;
  let error: unknown = null;
  // The timeout timer is never cleared when signOut() itself resolves first,
  // which keeps a plain `node --test` process alive until it fires (QA
  // found this the same way as lib/rateLimit.ts's sweep interval). Clearing
  // it here is a no-op if it already fired, and harmless if it never does.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      sb.auth.signOut(opts?.scope ? { scope: opts.scope } : undefined),
      new Promise<{ error: unknown }>(resolve => {
        timer = setTimeout(() => resolve({ error: new Error('signOut timed out') }), SIGN_OUT_TIMEOUT_MS);
      }),
    ]);
    error = result.error;
  } catch (e) {
    error = e ?? new Error('signOut rejected');
  } finally {
    clearTimeout(timer);
  }
  /* J2 (PM's review, 2026-12-25): an explicit "sign out of every device" (scope 'global') that failed keeps this device's session: the person is told it did
     not work and stays signed in here, instead of being signed out here while the other devices stay signed in. Every other caller cleans up as before. */
  if (error && opts?.scope !== 'global') clearStoredSession();
  return error;
}

/**
 * End every OTHER session of the signed-in user, and keep this one (#1113: a
 * password reset left refresh tokens issued before it valid on other devices).
 *
 * Not forceSignOut(sb, { scope: 'others' }): on an error forceSignOut clears
 * the LOCAL session, which here would sign out the one device that just proved
 * it owns the account. Same bound as forceSignOut, never throws, returns the
 * error (null on success) so a caller can log it.
 */
export async function signOutOtherSessions(sb: SignOutCapable | null | undefined): Promise<unknown> {
  if (!sb) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      sb.auth.signOut({ scope: 'others' }),
      new Promise<{ error: unknown }>(resolve => {
        timer = setTimeout(() => resolve({ error: new Error('signOut timed out') }), SIGN_OUT_TIMEOUT_MS);
      }),
    ]);
    return result.error ?? null;
  } catch (e) {
    return e ?? new Error('signOut rejected');
  } finally {
    clearTimeout(timer);
  }
}

/* How long a password change may take before the form stops waiting (#1173).
 *
 * updateUser() is not just one request. It waits for supabase-js's single auth
 * lock, then reads the session under it, refreshing the token first if it has
 * expired - the same lock #1173 traced a blocked /auth/v1/token refresh
 * holding forever. A second caller in the same tab queues behind the holder
 * with no timeout of its own (lockAcquireTimeout only bounds the cross-tab
 * Navigator lock). So when the session goes stale and the refresh never
 * answers, both password forms spun forever: Settings → Password and
 * /reset-password, the only two updateUser() callers.
 *
 * NOT SIGN_OUT_TIMEOUT_MS's 8s. This is a write that can legitimately take two
 * round trips (a refresh, then PUT /user), and qa/staging run on the shared dev
 * Supabase, where #1173 recorded a 9.7s auth outlier. A false timeout here is
 * worse than on a read: the change may have landed while the form says it
 * could not confirm it. Same 15s as AuthProvider's ENTITLEMENTS_FETCH_MS, for
 * the same measured reason. A ceiling on a failure, not a target. */
const PASSWORD_UPDATE_TIMEOUT_MS = 15000;

/* Shown when the call timed out or threw instead of answering. "Couldn't
 * confirm", not "failed": a request that outlived the bound may still have
 * changed the password on the server. If it did, trying again gets GoTrue's
 * own "should be different from the old password" error, which says so. */
const PASSWORD_UPDATE_UNCONFIRMED = "Couldn't confirm your password change. Check your connection and try again.";

/* The error for that case carries `unconfirmed: true`, so a caller can tell "the server said no" (nothing changed) from "we stopped waiting"
 * (it may have changed). /reset-password ends the other sessions in the second case too (#1113). */
export type PasswordUpdateError = { message: string; unconfirmed?: true };
const unconfirmedError = (): PasswordUpdateError => Object.assign(new Error(PASSWORD_UPDATE_UNCONFIRMED), { unconfirmed: true as const });

type PasswordUpdateCapable = {
  auth: { updateUser: (attributes: { password: string }) => Promise<{ error: { message: string } | null }> };
};

/**
 * Set or change the signed-in user's password, and always answer.
 *
 * Same contract as updateUser() itself - `{ error }`, with null meaning the
 * change succeeded - so a caller's existing error handling covers the timeout
 * and the rejection too. A rejection matters as much as the hang: a lock error
 * is thrown, not returned, and an `await` that throws skips the caller's
 * setLoading(false) the same way one that never settles does.
 *
 * Only this function stops waiting; the request itself is not cancelled.
 */
export async function updatePassword(
  sb: PasswordUpdateCapable,
  password: string,
): Promise<{ error: PasswordUpdateError | null }> {
  // Cleared for the same reason as forceSignOut's timer above.
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { error } = await Promise.race([
      sb.auth.updateUser({ password }),
      new Promise<{ error: PasswordUpdateError }>(resolve => {
        timer = setTimeout(() => resolve({ error: unconfirmedError() }), PASSWORD_UPDATE_TIMEOUT_MS);
      }),
    ]);
    return { error };
  } catch (e) {
    console.error('[auth] updateUser rejected:', e);
    return { error: unconfirmedError() };
  } finally {
    clearTimeout(timer);
  }
}
