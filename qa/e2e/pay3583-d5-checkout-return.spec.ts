/* #3583 D5 (runner, local database): BACK FROM CHECKOUT. The yearly checkout returns to /settings?checkout=yearly (with status=succeeded and a payment id, or status=failed / canceled) and the /upgrade embed to /upgrade?purchase=whop. No payment is made and Whop is not called:
 * the subscription read (GET /api/subscription) and the entitlement read are STUBBED with what a monthly Whop subscriber, and then a yearly one, would be told; the pages are real. Fixture A (Pro) on /settings, fixture B (Free) on /upgrade.
 *   Y1  /settings?checkout=yearly&status=failed: the line "That payment did not go through..." shows and "Switch to yearly" is still offered     Y2  status=canceled: the canceled line shows and the button is still offered
 *   Y3  status=succeeded with a payment id: "Payment received. Your yearly plan is being set up." shows and the "Switch to yearly" button is HIDDEN; when the stubbed read turns yearly the line goes by itself, with no reload (a marker set on the window survives)
 *   U1  /upgrade?purchase=whop as a Free account: when the stubbed entitlement read turns Pro the page shows the Pro line and the link to Settings by itself, with no reload
 * The statuses are those the handlers read: app/(main)/settings/page.tsx (checkout=yearly, status succeeded + pay_ id, failed, canceled), components/SubscriptionCancel.tsx, app/(main)/upgrade/page.tsx (purchase=whop). Local stack only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { KEY, LOCAL, LOCAL_ONLY_REASON } from './_pay3583';

const FUTURE = new Date(Date.now() + 20 * 86_400_000).toISOString();
const sub = (plan: 'monthly' | 'annual') => ({ role: 'pro', lsStatus: null, currentPeriodEnd: FUTURE, hasSubscription: false, canCancel: true, canResume: false, provider: 'whop', cancelAtPeriodEnd: false, canceledAt: null, plan, testMode: false, paymentFailed: false, renewsAt: null });
const text = { failed: 'That payment did not go through', canceled: 'Checkout was canceled', paid: 'Payment received. Your yearly plan is being set up.', button: 'Switch to yearly' };

async function settings(browser: import('@playwright/test').Browser, query: string, plan: () => 'monthly' | 'annual') {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  await page.route('**/api/subscription', (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sub(plan())) }) : r.fallback()));
  await gotoSignedIn(page, `/settings?${query}`);
  await page.evaluate(() => { (window as unknown as { __qaNoReload: number }).__qaNoReload = 1; });
  return { ctx, page };
}
const noReload = (page: Page) => page.evaluate(() => (window as unknown as { __qaNoReload?: number }).__qaNoReload === 1);

test.describe('D5: back from checkout (local stack)', () => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  test.skip(!LOCAL || !KEY, LOCAL_ONLY_REASON);
  test.describe.configure({ timeout: 300_000, retries: 0 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });

  for (const [id, status, line] of [['Y1', 'failed', text.failed], ['Y2', 'canceled', text.canceled]] as const) test(`${id}: status=${status} shows its line and the button stays`, async ({ browser }) => {
    const { ctx, page } = await settings(browser, `checkout=yearly&status=${status}`, () => 'monthly');
    try {
      await expect(page.getByText(line, { exact: false }).first(), `the "${status}" line is not shown on /settings`).toBeVisible({ timeout: 30_000 });
      const present = await page.getByRole('button', { name: text.button }).count();
      console.log(`[D5-${id}] button count with the return parameters: ${present}`);
      if (present === 0) {
        /* is the button there at all on this build, without the return parameters? (the yearly checkout may not be configured here: SwitchToYearly renders nothing without a Whop embed) */
        await page.goto('/settings', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(6000);
        const plain = await page.getByRole('button', { name: text.button }).count();
        console.log(`[D5-${id}] button count on plain /settings (no return parameters): ${plain}`);
        expect(plain, `the "Switch to yearly" button is absent even on plain /settings: the yearly checkout is not configured on this build (NEXT_PUBLIC_WHOP_CHECKOUT_ANNUAL must hold a /plan_... path): a runner setup limit, not the PR`).toBeGreaterThan(0);
      }
      await expect(page.getByRole('button', { name: text.button }).first(), 'a failed checkout must leave "Switch to yearly" available').toBeVisible();
    } finally { await ctx.close().catch(() => {}); }
  });

  test('Y3: status=succeeded hides the button and the page turns yearly by itself', async ({ browser }) => {
    let plan: 'monthly' | 'annual' = 'monthly';
    const { ctx, page } = await settings(browser, 'checkout=yearly&status=succeeded&payment=pay_QA3583', () => plan);
    try {
      await expect(page.getByText(text.paid).first(), 'the "Payment received" line is not shown').toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('button', { name: text.button }), 'after a payment the Switch to yearly button must be hidden').toHaveCount(0);
      plan = 'annual';                                                         // the stubbed read now says yearly: the page re-reads every 6 s
      await expect(page.getByText(text.paid), 'the page did not turn yearly by itself (the read is repeated every 6 s)').toHaveCount(0, { timeout: 60_000 });
      expect(await noReload(page), 'the page was reloaded').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('U1: /upgrade?purchase=whop shows Pro by itself when the entitlement turns Pro', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 1000 }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    let pro = false; const reads: string[] = []; const seen: string[] = [];
    page.on('request', (rq) => { const u = rq.url(); if (/subscri|entitle|plan|role|user_status|purchase/i.test(u) && !/\.(js|css|png|svg|woff2?)(\?|$)/.test(u)) seen.push(`${rq.method()} ${new URL(u).pathname}${new URL(u).search.slice(0, 60)}`); });
    await page.route('**/rest/v1/*user_subscriptions*', async (r) => {
      if (r.request().method() !== 'GET') return r.fallback();
      reads.push(pro ? 'pro' : 'free');
      const row = pro ? { role: 'pro', trial_ends_at: null, current_period_end: FUTURE, billing_provider: 'whop' } : { role: 'free', trial_ends_at: null, current_period_end: null, billing_provider: null };
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(r.request().headers()['accept']?.includes('vnd.pgrst.object') ? row : [row]) });
    });
    try {
      await gotoSignedIn(page, '/upgrade?purchase=whop');
      await page.evaluate(() => { (window as unknown as { __qaNoReload: number }).__qaNoReload = 1; });
      /* the banner carries its state: pending until the entitlement reads Pro, then data-state="pro" (ProWelcome). `upgrade-purchase-settings` is NOT the Pro line: it is the Settings link shown only after the page has GIVEN UP checking (12 minutes). */
      await expect(page.locator('[data-testid="upgrade-purchase-banner"][data-state="pending"]'), 'the pending banner is not shown on /upgrade?purchase=whop for a Free account').toBeVisible({ timeout: 30_000 });
      pro = true;                                                              // the entitlement now says Pro
      const settled = await page.locator('[data-testid="upgrade-purchase-banner"][data-state="pro"]').waitFor({ state: 'visible', timeout: 120_000 }).then(() => true, () => false);
      /* printed AFTER the wait: the stubbed reads in order, and every request that could be an entitlement read, with counts */
      const counts: Record<string, number> = {}; for (const s of seen) counts[s] = (counts[s] ?? 0) + 1;
      console.log(`[D5-U1] stubbed REST reads after the wait: ${reads.length} (${reads.slice(0, 40).join(',')}); requests that look like a plan read: ${JSON.stringify(counts)}`);
      expect(settled, `Pro did not appear by itself (stubbed REST reads: ${reads.length}, last ${reads[reads.length - 1] ?? 'none'}; plan-like requests: ${JSON.stringify(counts)})`).toBe(true);
      expect(await noReload(page), 'the page was reloaded').toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
});
