import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';

/* NOTHING REACHES WHOP FROM A RUNNER BUILD. The runner workflows carry a plan-shaped fake yearly link (`.../checkout/plan_CIFAKEannual0001`) so the yearly button and the embed render. PM's condition for keeping it in the release run: "as long as nothing can reach Whop".
 * This spec loads the pages that can mount the embed (/upgrade as Free, /settings as Pro, then /upgrade with the panel opened if the page offers it) with EVERY request to a Whop host aborted and COUNTED, and fails when any was attempted: an attempt means the other specs, which have no such fence, would have sent it.
 * Dispatch-only (runner build, local database). Prints `[WHOP] attempted: ...`. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0, timeout: 180_000 });

const WHOP = /(^|\.)whop\.(com|io)$|(^|\.)whop-?[a-z]*\.(com|io)$/i;

for (const [who, path] of [['b', '/upgrade'], ['a', '/settings'], ['b', '/upgrade?purchase=whop']] as const) {
  test(`${who} ${path}: no request goes to a Whop host`, async ({ browser }) => {
    const ctx = await signedInContext(browser, who, { viewport: { width: 390, height: 844 }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); const attempted: string[] = [];
    await page.route('**/*', (r) => { let host = ''; try { host = new URL(r.request().url()).hostname; } catch { /* data: */ } if (host && WHOP.test(host)) { attempted.push(r.request().method() + ' ' + r.request().url().slice(0, 160)); return r.abort(); } return r.fallback(); });
    try {
      await gotoSignedIn(page, path); await page.waitForTimeout(6000);
      /* open the checkout panel when the page offers it, then wait for any script the embed would pull */
      const open = page.getByRole('button', { name: /upgrade to pro|open checkout|checkout|start|continue/i }).first();
      if (await open.isVisible().catch(() => false)) { await open.click().catch(() => {}); await page.waitForTimeout(6000); }
      console.log(`[WHOP] ${who} ${path}: attempted ${attempted.length}${attempted.length ? ': ' + attempted.join(' | ') : ''}`);
      expect(attempted, `a request went to a Whop host from the runner build on ${path}`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
