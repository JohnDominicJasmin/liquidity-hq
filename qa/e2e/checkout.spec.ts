import { test, expect } from '@playwright/test';
import { gotoGuarded } from './_shared';

/* A signed-out visitor must not reach ANY payment page: they are sent to signup (#1259).
 * Any navigation off the app's own host is caught by an allowlist, not a name pattern (a pattern missed a custom domain once, #861), and answered locally, so no payment host is
 * ever contacted. Also asserted: where the visitor did go (/login?signup=1, returning to /upgrade). A build with no plan for sale shows no button; that is skipped with its
 * reason, not passed. The signed-in hand-off to Whop is pinned at unit level (__tests__/cryptoCheckout.test.mts U4, whopEmbedCheckout.test.mts). */
test.describe('checkout hand-off, signed out', () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'a navigation URL is viewport-independent');
  });

  test('a signed-out visitor is sent to signup, not to a payment page', async ({ browser, baseURL }) => {
    const appHost = new URL(baseURL!).host;
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private mode */ }
    });
    const page = await ctx.newPage();

    const leftTheApp: string[] = [];
    await page.route('**/*', (route) => {
      const req = route.request();
      if (req.isNavigationRequest() && req.frame() === page.mainFrame() && new URL(req.url()).host !== appHost) {
        leftTheApp.push(req.url().slice(0, 120));
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stand-in</title>QA stand-in: a payment page was not loaded.' });
      }
      return route.fallback();
    });

    try {
      await gotoGuarded(page, '/upgrade', { waitUntil: 'domcontentloaded' });
      /* The billing buttons appear after "Upgrade to Pro" (#861); it exists only when checkout is configured. */
      const reveal = page.getByTestId('upgrade-reveal-plans');
      if (await reveal.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true).catch(() => false)) await reveal.click();
      const cta = page.getByTestId('checkout-cta-monthly');
      const forSale = await cta.waitFor({ state: 'visible', timeout: 20_000 }).then(() => true).catch(() => false);
      test.skip(!forSale, 'this build offers no plan (no Whop link at build time), so there is no button to click - see checkout-config-agrees.spec.ts for whether that is intended');

      await cta.click();
      await page.waitForURL(/\/login\?/, { timeout: 15_000 }).catch(() => {});

      expect(leftTheApp,
        'a signed-out visitor left the app for another host. A payment without an account id ' +
        'cannot be matched to an account.',
      ).toEqual([]);
      const landed = new URL(page.url());
      expect(landed.pathname, `a signed-out click on the monthly button landed on ${landed.pathname}${landed.search}, not the signup page`).toBe('/login');
      expect(landed.searchParams.get('signup')).toBe('1');
      /* since the payments group the plan the visitor clicked rides along, so signup returns to the same choice */
      expect(landed.searchParams.get('next'), 'signup does not return the visitor to /upgrade with the plan they chose').toBe('/upgrade?plan=monthly');
      await expect(page.getByTestId('checkout-method-panel'), 'the payment-method panel opened for a signed-out visitor').toHaveCount(0);
    } finally { await ctx.close(); }
  });
});
