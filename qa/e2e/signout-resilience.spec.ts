import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, FIXTURES, SUPABASE_URL, SUPABASE_ANON } from './_auth';

/* Sign-out must clear the session even when the logout REQUEST fails. (#304, #317)
 *
 * GoTrueClient._signOut clears the stored session only AFTER its POST /logout
 * returns. It treats 401/403/404 as "already gone" and clears anyway, but on a
 * network error, timeout or 5xx it returns the error and never reaches
 * _removeSession(). The old handler discarded that error, so the token stayed in
 * localStorage, no SIGNED_OUT event fired, and the app carried on fully signed
 * in - a failed sign-out was indistinguishable from a successful one.
 *
 * WHY NEITHER OF US REPRODUCED IT. Every run we did had a healthy network, so
 * the request always succeeded and the bug never fired. The owner hit it on
 * production with whatever their connection did that moment. This spec makes
 * that moment reproducible instead of waiting for it.
 *
 * The session is seeded ONCE against a loaded page rather than via
 * addInitScript, which re-runs on every document and would re-inject the token
 * after a successful sign-out - that produced a false "signed back in" reading
 * on an earlier probe.
 */

const LOGOUT = '**/auth/v1/logout**';

async function seedSession(page: Page, session: Record<string, unknown>, ref: string) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, v]) => {
    localStorage.setItem(k as string, v as string);
    localStorage.setItem('lhq_analytics_consent_v1', 'denied');
  }, [`sb-${ref}-auth-token`, JSON.stringify({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_in: session.expires_in,
    expires_at: Math.floor(Date.now() / 1000) + (session.expires_in as number),
    token_type: 'bearer',
    user: session.user,
  })]);
}

/** THE SIGN OUT BUTTON: data-testid="sign-out" (#3654 on); before it, the first .st-signout-btn. On the new build only "Delete account" keeps that class, so the class alone is never used when the testid exists, and a button that says delete is refused whichever way it was found (a test must never press Delete account). */
const signOutBtn = async (page: Page) => {
  const byId = page.locator('[data-testid="sign-out"]'); const btn = (await byId.count()) > 0 ? byId.first() : page.locator('.st-signout-btn').first();
  const text = ((await btn.innerText({ timeout: 20_000 }).catch(() => '')) || '').trim();
  if (/delete|удал|삭제|删除|حذف/i.test(text)) throw new Error(`the sign-out lookup found a button that says "${text}": refusing to press it`);
  return btn;
};
const state = (page: Page) => page.evaluate(() => ({
  url: location.pathname,
  token: !!Object.keys(localStorage).find(k => k.startsWith('sb-') && k.endsWith('-auth-token')),
  avatar: !!document.querySelector('.auth-avatar-btn'),
  emailField: !!document.querySelector('[data-testid="login-email"]'),
}));

test.describe('sign-out resilience', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);

  /* A FRESH SESSION PER TEST, not one shared from beforeAll.
   *
   * The first version minted once and reused it. The healthy-path control then
   * passed alone and failed in sequence: a completed logout revokes the refresh
   * token server-side, so by the third test the shared session was already dead
   * and the control failed for a reason that had nothing to do with the code
   * under test.
   *
   * That is a test-isolation bug producing a red on correct behaviour - the
   * mirror of the day's other error, where uncontrolled inputs produced a red on
   * correct behaviour too. Minting per test costs one request and removes the
   * coupling entirely. */
  const freshSession = async () => {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: FIXTURES.aEmail, password: FIXTURES.aPassword }),
    });
    const s = await res.json();
    expect(s?.access_token, `sign-in failed: HTTP ${res.status}`).toBeTruthy();
    return { session: s as Record<string, unknown>, ref: new URL(SUPABASE_URL).hostname.split('.')[0] };
  };

  test('the session clears even when POST /logout returns 500', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      const { session, ref } = await freshSession();
      await seedSession(page, session, ref);

      let logoutHits = 0;
      await page.route(LOGOUT, route => {
        logoutHits++;
        return route.fulfill({ status: 500, contentType: 'application/json', body: '{"msg":"boom"}' });
      });

      await page.goto('/settings', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(7000);

      const before = await state(page);
      expect(before.token, 'not signed in before the attempt - this run measured nothing').toBe(true);

      const btn = await signOutBtn(page);
      await expect(btn, 'no sign-out button on /settings').toBeVisible({ timeout: 20_000 });
      await btn.click();
      await page.waitForTimeout(8000);

      /* CONTROL: the failure was actually exercised. Without this, a run where
         the interception never matched would report a clean sign-out and look
         like a pass. */
      expect(logoutHits,
        'POST /logout was never intercepted - the failure path was not exercised, so a green ' +
        'result here says nothing about it').toBeGreaterThan(0);

      const after = await state(page);
      expect(after.token,
        'the session survived a failed logout request. GoTrue does not clear on 5xx, so the ' +
        'handler must clear locally regardless - otherwise a failed sign-out is ' +
        'indistinguishable from a successful one').toBe(false);
      expect(after.avatar, 'still showing the signed-in avatar after sign-out').toBe(false);
    } finally { await ctx.close(); }
  });

  test('the session clears even when POST /logout never answers', async ({ browser }) => {
    /* The owner's likely case. A timeout is not a 5xx - GoTrue rejects rather
       than returning, so a handler that only inspects `{ error }` on a resolved
       promise still misses it. */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      const { session, ref } = await freshSession();
      await seedSession(page, session, ref);
      await page.route(LOGOUT, route => route.abort('connectionfailed'));

      await page.goto('/settings', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(7000);
      expect((await state(page)).token, 'not signed in before the attempt').toBe(true);

      await (await signOutBtn(page)).click();
      await page.waitForTimeout(10_000);

      const after = await state(page);
      expect(after.token, 'the session survived an aborted logout request').toBe(false);
      expect(after.avatar, 'still showing the signed-in avatar').toBe(false);
    } finally { await ctx.close(); }
  });

  test('the session clears when POST /logout hangs forever - neither resolves nor rejects', async ({ browser }) => {
    /* The genuine shape of #1149, which neither test above actually covers.
     * `route.abort('connectionfailed')` above rejects near-instantly - GoTrue's
     * fetch throws fast, and the old unbounded-await code already survived that
     * (its try/catch caught the rejection). The owner's report was different:
     * outstanding for MINUTES with nothing visible, which is a request that
     * never settles at all, not one that fails quickly. #1154's own PR body
     * names this exact gap and says it tried and could not reproduce a real
     * hang via injected fetch overrides (supabase-js captures its own fetch
     * reference before any post-navigation script can intercept it).
     *
     * Route interception does not have that problem - a handler that never
     * calls fulfill/abort/continue leaves Playwright holding the request open
     * indefinitely, which IS a genuine hang from the page's perspective, not a
     * simulation of one.
     *
     * page.clock, not a real 8-second wall-clock wait, drives past
     * SIGN_OUT_TIMEOUT_MS (lib/authSession.ts's Promise.race). Same technique
     * plan-badge-trial-flip.spec.ts already uses and for the same reason: the
     * clock only fakes the page's own JS timers, never the network, so the
     * still-pending fetch and the fast-forwarded setTimeout race exactly as
     * they would with a real 8-second wait - just without spending 8 real
     * seconds on every CI run. */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      const { session, ref } = await freshSession();
      await seedSession(page, session, ref);

      let logoutHits = 0;
      await page.route(LOGOUT, () => {
        logoutHits++;
        return new Promise<void>(() => { /* intentionally never settles */ });
      });

      await page.goto('/settings', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(7000);
      expect((await state(page)).token, 'not signed in before the attempt - this run measured nothing').toBe(true);

      /* Installed HERE, not before goto - installing before navigation froze
         every timer the app itself needs during initial load (most likely
         AuthProvider's own bounded session-resolve path), not just the one
         timer this test means to control, and the page never got past its
         own loading gate. Real time is what real page load needs; only the
         sign-out action itself needs the clock under control. */
      const nowMs = Date.now();
      await page.clock.install({ time: nowMs });

      await (await signOutBtn(page)).click();

      /* CONTROL: the hang was real, not a race this test wins by accident. If
         the session already cleared before the timeout has had any chance to
         fire, either the interception missed (logoutHits check below would
         also catch that) or something other than the timeout cleared it -
         either way this test would be proving nothing. */
      await page.waitForTimeout(500);
      expect((await state(page)).token,
        'the session cleared before the sign-out timeout could have fired - the hang was not ' +
        'genuinely exercised, so a pass here would not test the timeout path').toBe(true);

      expect(logoutHits,
        'POST /logout was never intercepted - the hang was not exercised, so a green result here ' +
        'says nothing about it').toBeGreaterThan(0);

      // Past SIGN_OUT_TIMEOUT_MS (8000ms) with margin for the fallback's own setTimeout to fire
      // and the subsequent hard navigation to begin.
      await page.clock.fastForward(9000);
      // A HARD navigation (window.location.assign), not a route change - a full
      // page load of /login takes real wall-clock time the fake clock does not
      // speed up. 500ms was not enough; waiting for the real network/render to
      // settle instead of guessing a longer fixed number.
      await page.waitForURL('**/login**', { timeout: 15_000 }).catch(() => {});
      await page.waitForLoadState('domcontentloaded').catch(() => {});

      const after = await state(page);
      expect(after.token,
        'the session survived a /logout request that never resolved or rejected - forceSignOut\'s ' +
        'timeout must clear locally regardless of whether the network call ever answers').toBe(false);
      /* URL, not `emailField` - confirmed by screenshot that the real sign-in
         form DOES render here, but /login defaults to its magic-link mode in
         this run rather than the password mode `emailField`'s selector
         targets (a "Use password instead" toggle sits between them). Which
         mode is default isn't this test's concern; landing on /login at all
         after the timeout fired is. */
      expect(after.url, 'did not land on /login after the timeout fired').toBe('/login');
    } finally { await ctx.close(); }
  });

  test('the OPS console sign-out also clears on a failed logout', async ({ browser }) => {
    /* The second user-pressable sign-out, and #317 did not cover it.
     *
     * Dev swept the codebase after I flagged this and found FOUR callers of
     * sb.auth.signOut(), of which #317 fixed one:
     *
     *   app/ops/layout.tsx:60         ops console, two buttons     bypassed
     *   AuthProvider.tsx:69           >7-day inactivity expiry     bypassed
     *   AuthProvider.tsx:130          BAN ENFORCEMENT              bypassed
     *   AuthProvider.tsx:172          the button in #317           fixed
     *
     * The other two are not reachable from any button, which is exactly why
     * testing the button would never have found them - dev's unit test covers
     * those. This covers the second button, because a UI path deserves a UI
     * assertion. Requires the admin fixture from #280. */
    const adminEmail = process.env.E2E_USER_ADMIN_EMAIL ?? '';
    const adminPw = process.env.E2E_USER_ADMIN_PASSWORD ?? '';
    test.skip(!adminEmail || !adminPw,
      'admin fixture absent - E2E_USER_ADMIN_EMAIL / E2E_USER_ADMIN_PASSWORD, see #280');

    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: SUPABASE_ANON, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: adminEmail, password: adminPw }),
    });
    const s = await res.json();
    test.skip(!s?.access_token, `admin sign-in failed: HTTP ${res.status}`);

    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      await seedSession(page, s as Record<string, unknown>, new URL(SUPABASE_URL).hostname.split('.')[0]);

      let logoutHits = 0;
      await page.route(LOGOUT, route => { logoutHits++; return route.abort('connectionfailed'); });

      await page.goto('/ops', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(8000);

      expect((await state(page)).token, 'not signed in on /ops - this run measured nothing').toBe(true);

      const btn = page.locator('button', { hasText: /sign out/i }).first();
      const found = await btn.isVisible().catch(() => false);
      test.skip(!found, 'no sign-out button rendered on /ops - the admit path may have changed');

      await btn.click();
      await page.waitForTimeout(9000);

      expect(logoutHits, 'the logout request was never attempted from /ops').toBeGreaterThan(0);
      expect((await state(page)).token,
        'the ops console sign-out left the session intact after a failed logout - it bypasses ' +
        'the resilient path that the settings button uses').toBe(false);
    } finally { await ctx.close(); }
  });

  test('CONTROL: a HEALTHY sign-out still works and lands on the sign-in form', async ({ browser }) => {
    /* Stops the fix being "clear the session and never call logout". The
       request must still be made, and the normal path must still end on /login
       with the form rendered - which is the half the owner actually asked for. */
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    try {
      const { session, ref } = await freshSession();
      await seedSession(page, session, ref);

      let logoutHits = 0;
      await page.route(LOGOUT, route => { logoutHits++; return route.continue(); });

      await page.goto('/settings', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(7000);
      await (await signOutBtn(page)).click();
      await page.waitForTimeout(8000);

      const after = await state(page);
      expect(logoutHits, 'no logout request was made - the fix skipped the server entirely')
        .toBeGreaterThan(0);
      expect(after.token, 'session not cleared on the healthy path').toBe(false);
      expect(after.emailField, 'did not land on the sign-in form').toBe(true);
    } finally { await ctx.close(); }
  });
});
