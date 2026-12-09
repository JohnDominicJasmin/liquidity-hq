import { test, expect } from '@playwright/test';

/* DO THE UPGRADE BUTTONS MATCH WHAT THE SERVER SAYS IS FOR SALE? (#243, #1259)
 *
 * `/api/version` cannot answer this on its own, and it is the natural place to look:
 *
 *   /api/version   lib/configured.ts, runs SERVER-side per request, reads live
 *                  process.env
 *
 *   /upgrade       'use client'; its CHECKOUT_* constants are computed at MODULE
 *                  SCOPE from NEXT_PUBLIC_* payment links, so the links are baked
 *                  into the client bundle at BUILD time
 *
 * Set a link after a build and the two disagree: `/api/version` reports the plan
 * configured while the shipped page still has no button for it. #243 named that
 * as the way checkout fails quietly. So this compares the two sources rather than
 * trusting either. It is a config-agreement check, not a UI test.
 *
 *   monthly button      <=>  configured.whopCheckout (the same answer as proBuyable)
 *   annual button       <=>  whopCheckout AND whopCheckoutAnnual
 *   two-weekly button   <=>  whopCheckout AND whopCheckoutFortnightly
 *
 * (annual and two-weekly only render in the states where monthly does, hence the AND.)
 *
 * NO SESSION. `/upgrade` shows pricing to anonymous visitors; login is required at
 * the click, not to see the price. Nothing is clicked here, so nothing leaves the
 * app for a payment host.
 *
 * RUN IT AGAINST A DEPLOYED HOST:
 *
 *   E2E_BASE_URL=https://liquidity-hq-qa.onrender.com \
 *     npx playwright test qa/e2e/checkout-config-agrees.spec.ts --project=desktop
 */

interface VersionPayload {
  commit?: string;
  configured?: { proBuyable?: boolean; whopCheckout?: boolean; whopCheckoutAnnual?: boolean; whopCheckoutFortnightly?: boolean };
}

function expectedButtons(c: NonNullable<VersionPayload['configured']>) {
  expect(typeof c.whopCheckout, '/api/version reports no whopCheckout - re-derive this spec from lib/configured.ts').toBe('boolean');
  /* proBuyable and whopCheckout are the same answer (isProBuyable = the Whop monthly link); asserting it catches the day one of them is pointed elsewhere. */
  expect(c.proBuyable, '/api/version: proBuyable and whopCheckout disagree').toBe(c.whopCheckout);
  const monthly = c.whopCheckout === true;
  return { monthly, annual: monthly && c.whopCheckoutAnnual === true, fortnightly: monthly && c.whopCheckoutFortnightly === true };
}

test.describe('#243 checkout config', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('the server and the shipped bundle agree about which plans are for sale', async ({ page, baseURL }) => {
    const res = await page.request.get('/api/version');
    expect(res.ok(), `/api/version returned ${res.status()}`).toBe(true);
    const version = (await res.json()) as VersionPayload;
    /* #2503: /api/version no longer reports the checkout config, so there is no server value to compare with the bundle: recorded skip (the post-deploy PD3 reads the shipped bundle and the /upgrade HTML instead) */
    if (version.configured == null) { test.info().annotations.push({ type: 'env-skip', description: '#2503: /api/version has no configured block' }); return; }
    const c = version.configured ?? {};
    const expected = expectedButtons(c);

    await page.goto('/upgrade');
    /* Wait for the page to settle into ONE of its states before reading: either a
       plan button, or the coming-soon block. Reading earlier would record "no
       button" for a page that simply had not rendered yet. */
    await page.locator('[data-testid^="checkout-cta"], h1').first().waitFor({ state: 'attached', timeout: 20_000 });
    await page.waitForTimeout(1_500);

    /* Since the plan-choices layout (#861) the billing buttons appear only after "Upgrade to Pro" is pressed, and that
       button is rendered only when checkout is configured. Press it when it is there; when it is not, the page is in
       its coming-soon state and zero buttons is the correct reading. */
    const reveal = page.getByTestId('upgrade-reveal-plans');
    if (await reveal.count() > 0) { await reveal.click(); await page.waitForTimeout(600); }

    /* THE BUTTONS ARE <button>s with test ids, not links: the page navigates in an
       onClick, so there is no href to read. Matched on test ids, not text - the
       labels are DB-driven and differ by locale. */
    const rendered = {
      monthly: await page.getByTestId('checkout-cta-monthly').count() > 0,
      annual: await page.getByTestId('checkout-cta-annual').count() > 0,
      fortnightly: await page.getByTestId('checkout-cta-fortnightly').count() > 0,
    };

    const readings = `/api/version commit=${version.commit ?? 'unknown'} expects=${JSON.stringify({ monthly: expected.monthly, annual: expected.annual, fortnightly: expected.fortnightly })} | buttons rendered: ${JSON.stringify(rendered)} | base=${baseURL}`;

    for (const plan of ['monthly', 'annual', 'fortnightly'] as const) {
      expect(rendered[plan],
        expected[plan]
          ? `THE SERVER AND THE BUNDLE DISAGREE on ${plan}. ${readings}\nThe server says this plan is for sale, but the shipped page has no button for it. Its NEXT_PUBLIC_ payment link was almost certainly set after this build: redeploy so it is inlined, then re-run (#243).`
          : `The page offers ${plan} but the server says it is not for sale. ${readings}\nThe build carries a payment link the current environment does not - buyers could reach a checkout nothing else in the app believes exists.`,
      ).toBe(expected[plan]);
    }

    /* Not an assertion - the run's own record, so a green result still says WHICH
       state was verified. "Agrees" is meaningless without it. */
    console.log(`[#243] ${readings} | verdict=agree`);
  });
});
