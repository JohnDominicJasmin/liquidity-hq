/**
 * THE DEVICE-CLOCK RETEST ON THE HOSTED DEV PROJECT (#3530; PM, 2026-12-23: two runs, live code then the fix, one after the other, fixture account A only).
 *
 * WHY NOT THE LOCAL STACK: the local auth server neither rate-limits nor revokes refresh tokens, so live code's storm of refreshes at +2 h (20-29 in ONE load) goes through quietly there. The hosted project
 * rotates the token on every refresh and limits the calls, so live code is signed out there (load 2 out after 10 refreshes then a 429, loads 3 and 4 refresh answered 400: Dev's measurement).
 *
 * Runs ONLY against a hosted Supabase project (it skips on the local stack: dispatch ci.yml with `cloud_db` ticked and `spec` = this file; the app is built on the runner, no deployed site is touched).
 * One browser context per case, sign-in once with the password grant (planted once, so a rotated refresh token is the one the next load uses), then four loads in new pages with the page clock set to
 * the real time plus the offset (page.clock.install, running at normal pace), 14 s per load. THREE cases, in this order: K2 +30 min, K2 +2 h, K3 (+2 h, +2 h, then the clock corrected, corrected).
 * Per load: the timeframe in the address (a Pro account moved 15m -> 30m is the signed-out symptom), the plan badge, the refresh-token calls by status. Asserted after the fix: every load signed in on 15m,
 * no refresh answered 400 or 429, at most 2 refresh calls per load. Live code is expected to fail K2 +2 h and K3 (and K2 +30 min if the token life there is under 30 min).
 */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { MIN, newContext, plantSession, look, signedIn, refreshCalls } from './_clock3530';

test.describe('Device clock on the HOSTED dev project (Pro account)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!/\.supabase\.co\b/.test(SUPABASE_URL), 'hosted-project retest: runs only when the app points at a hosted Supabase project (ci.yml with cloud_db)');
  test.describe.configure({ timeout: 300_000, retries: 0 });   /* no serial mode (a red case must not stop the next two) and no retry (a retry of a refresh storm is another storm on the shared auth limit) */
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport is enough'); });

  for (const [label, off] of [['+30 min', 30 * MIN], ['+2 h', 120 * MIN]] as const) {
    test(`H-K2. clock ${label}: four loads stay signed in on 15m, at most 2 refresh calls each, none answered 400 or 429`, async ({ browser }) => {
      const ctx = await newContext(browser);
      try {
        await plantSession(ctx);
        const bad: string[] = []; let total = 0;
        for (let i = 1; i <= 4; i++) { const r = await look(ctx, off, `H-K2 ${label} load ${i}`); total += refreshCalls(r.look); if (!signedIn(r.look)) bad.push(`load ${i}: ${JSON.stringify(r.look)}`); await r.page.close(); }
        console.log(`[CLOCK3530] H-K2 ${label}: refresh calls over four loads ${total}`);
        expect(bad, `${label}: a paying customer lost the session or the refresh storm is back`).toEqual([]);
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  test('H-K3. the clock corrected between loads (+2 h, +2 h, right, right): signed in on every load', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const bad: string[] = [];
      for (const [label, off] of [['+2 h a', 120 * MIN], ['+2 h b', 120 * MIN]] as const) { const r = await look(ctx, off, `H-K3 ${label}`); if (!signedIn(r.look)) bad.push(`${label}: ${JSON.stringify(r.look)}`); await r.page.close(); }
      /* THE CLOCK IS REALLY CORRECTED: the browser context carries the +2 h, so the person's browser is carried into a NEW context (cookies and local storage, i.e. the rotated session) that has no clock set */
      const ctx2 = await newContext(browser, undefined, await ctx.storageState());
      try { for (const label of ['corrected a', 'corrected b']) { const r = await look(ctx2, null, `H-K3 ${label}`); if (!signedIn(r.look)) bad.push(`${label}: ${JSON.stringify(r.look)}`); await r.page.close(); } } finally { await ctx2.close().catch(() => {}); }
      expect(bad).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
