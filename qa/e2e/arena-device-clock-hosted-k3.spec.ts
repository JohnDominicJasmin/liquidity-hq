/**
 * K3 ON THE HOSTED DEV PROJECT (#3530; PM 2026-12-23): after a customer CORRECTS a wrong device clock, are they signed in again by themselves, or do they have to sign in anew?
 *
 * Fixture account A, one browser context per phase: phase 1 a context whose page clock is real time + 2 h: two loads (the wrong clock); phase 2 a NEW context that carries the same browser's stored session (cookies and localStorage, i.e. the
 * rotated tokens) and has NO clock set: two loads (the clock corrected). Before anything is counted every load asserts that its page clock is the one the phase wants (clockOffsetMin within 1 of 120 / 0): the first version of this case
 * kept the +2 h in the context for the "corrected" loads and measured nothing. Per load: timeframe in the address (15m; 30m is the signed-out symptom), plan badge, refresh-token calls by status.
 * Runs ONLY against a hosted Supabase project (ci.yml with cloud_db, spec = this file); skips on the local stack. Expected on the fix: every load signed in. Expected on live code: out in phase 1 (a storm of refreshes, then a 429 or a 400) and still out in phase 2.
 */
import { test, expect } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, SUPABASE_URL } from './_auth';
import { MIN, newContext, plantSession, look, signedIn, clockOk } from './_clock3530';

test.describe('Device clock K3 on the HOSTED dev project (Pro account)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!/\.supabase\.co\b/.test(SUPABASE_URL), 'hosted-project retest: runs only when the app points at a hosted Supabase project (ci.yml with cloud_db)');
  test.describe.configure({ timeout: 300_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one viewport is enough'); });

  test('H-K3. the clock corrected between loads (+2 h, +2 h, then a new context with the right clock, twice): is the customer signed in again by themselves?', async ({ browser }) => {
    const ctx = await newContext(browser);
    try {
      await plantSession(ctx);
      const bad: string[] = [];
      for (const [label, off] of [['+2 h a', 120 * MIN], ['+2 h b', 120 * MIN]] as const) { const r = await look(ctx, off, `H-K3 ${label}`); expect(clockOk(r.look), `${label}: the page clock is not the wanted one, nothing is counted: ${JSON.stringify(r.look)}`).toBe(true); console.log(`[CLOCK3530] H-K3 ${label}: signed in ${signedIn(r.look)}`); if (!signedIn(r.look)) bad.push(`${label}: ${JSON.stringify(r.look)}`); await r.page.close(); }
      /* THE CLOCK IS REALLY CORRECTED: the browser context carries the +2 h, so the person's browser is carried into a NEW context (cookies and local storage, i.e. the rotated session) that has no clock set */
      const ctx2 = await newContext(browser, undefined, await ctx.storageState());
      try { for (const label of ['corrected a', 'corrected b']) { const r = await look(ctx2, null, `H-K3 ${label}`); expect(clockOk(r.look), `${label}: the page clock is not the wanted one (a corrected clock), nothing is counted: ${JSON.stringify(r.look)}`).toBe(true); console.log(`[CLOCK3530] H-K3 ${label}: signed in ${signedIn(r.look)}`); if (!signedIn(r.look)) bad.push(`${label}: ${JSON.stringify(r.look)}`); await r.page.close(); } } finally { await ctx2.close().catch(() => {}); }
      expect(bad).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
});
