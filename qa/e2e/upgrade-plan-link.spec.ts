/* #3422 (and #3033/#2962 bug 1): a plan picked before signing in comes back as /upgrade?plan=X and the checkout for THAT plan is open without another click.
 *   U1 signed in, not Pro: /upgrade?plan=annual shows the checkout panel with data-plan="annual" and the plan list, without pressing Get Pro; monthly likewise
 *   U2 no ?plan=: the Get Pro button first, nothing open
 *   U3 ?plan=x (not one of the three): nothing opens, Get Pro first
 *   U4 Pro account: /upgrade?plan=annual goes on to /arena (nothing to buy)
 *   U5 the whole leg through the real sign-in form (password), phone and desktop: signed out, pick annual, sign in, land on /upgrade?plan=annual with the annual checkout open; never /dashboard
 * Runs on the local-database runner build (the fixtures A = Pro, B = Free). Not a production spec. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext } from './_auth';
import { holdPlacesLock } from './_placesLock';
holdPlacesLock();   /* these cells read free account B; whop-2962-proof and settings-real-pro-3654 make B Pro for a few seconds: one at a time (see _placesLock.ts) */

test.describe('plan link opens the checkout (#3422)', () => {
  test.describe.configure({ timeout: 240_000 });

  const panel = (page: Page) => page.getByTestId('checkout-method-panel');
  /* 27 Dec (#3654): the reveal ("Get Pro", then the plan list) is gone; /upgrade shows the two plan rows and one buy button (disabled until the account and the prices are known). `reveal` now names that button. */
  const reveal = (page: Page) => page.getByTestId('upgrade-buy');

  for (const plan of ['annual', 'monthly'] as const) {  // fortnightly has no link on the runner build
    test(`U1 signed in (Free): /upgrade?plan=${plan} opens that plan's checkout without a click`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      try {
        await page.goto(`/upgrade?plan=${plan}`, { waitUntil: 'load', timeout: 90_000 });
        await expect(panel(page)).toBeVisible({ timeout: 60_000 });
        await expect(panel(page)).toHaveAttribute('data-plan', plan);
        await expect(page.locator(`input[name="upgrade-period"][value="${plan}"]`), 'the plan of the link is the one picked on the page').toBeChecked();
        expect(page.url(), 'stays on /upgrade').toMatch(/\/upgrade\?plan=/);
      } finally { await ctx.close(); }
    });
  }

  test('U2 signed in (Free), no ?plan=: the buy button first, nothing open', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto('/upgrade', { waitUntil: 'load', timeout: 90_000 });
      await expect(reveal(page)).toBeEnabled({ timeout: 60_000 });
      await page.waitForTimeout(3000);
      expect(await panel(page).count(), 'no checkout panel before a pick').toBe(0);
    } finally { await ctx.close(); }
  });

  for (const junk of ['x', 'ANNUAL', 'annual%20', '__proto__', '']) {
    test(`U3 signed in (Free): /upgrade?plan=${junk || '(empty)'} opens nothing`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'b', { viewport: { width: 1280, height: 900 } });
      const page = await ctx.newPage();
      try {
        await page.goto(`/upgrade?plan=${junk}`, { waitUntil: 'load', timeout: 90_000 });
        await expect(reveal(page)).toBeEnabled({ timeout: 60_000 });
        await page.waitForTimeout(3000);
        expect(await panel(page).count(), 'a plan that is not one of the three opens nothing').toBe(0);
      } finally { await ctx.close(); }
    });
  }

  test('U4 Pro account: /upgrade?plan=annual goes on to /arena', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    try {
      await page.goto('/upgrade?plan=annual', { waitUntil: 'load', timeout: 90_000 });
      await page.waitForURL(/\/arena/, { timeout: 60_000 });
      expect(await panel(page).count()).toBe(0);
    } finally { await ctx.close(); }
  });

  for (const [vname, vp] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
    test(`U5 ${vname}: signed out, pick annual, sign in with a password, land on /upgrade?plan=annual with the annual checkout open`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: vp, hasTouch: vname === 'phone', isMobile: vname === 'phone' });
      const page = await ctx.newPage();
      const urls: string[] = [];
      page.on('framenavigated', (f) => { if (f === page.mainFrame()) urls.push(new URL(f.url()).pathname + new URL(f.url()).search); });
      try {
        await page.goto('/upgrade', { waitUntil: 'load', timeout: 90_000 });
        await expect(reveal(page)).toBeEnabled({ timeout: 60_000 });
        await page.getByTestId('upgrade-plan-annual').click();   /* the Yearly row, then the one buy button: signed out it goes to sign-in with the plan kept in the address */
        await reveal(page).click();
        await page.waitForURL(/\/login/, { timeout: 30_000 });
        expect(page.url()).toContain('next=%2Fupgrade%3Fplan%3Dannual');
        const toPassword = page.getByRole('button', { name: /use password instead/i });
        if (await toPassword.count()) await toPassword.first().click();
        await page.locator('#pw-email').waitFor({ state: 'visible', timeout: 30_000 });
        await page.locator('.login-pw-tab').first().click();
        await page.locator('#pw-email').fill(process.env.E2E_USER_B_EMAIL ?? '');
        await page.locator('input[autocomplete="current-password"]').fill(process.env.E2E_USER_B_PASSWORD ?? '');
        await page.getByRole('button', { name: /^sign in$/i }).last().click();
        await page.waitForURL(/\/upgrade\?plan=annual/, { timeout: 60_000 });
        await expect(panel(page)).toBeVisible({ timeout: 60_000 });
        await expect(panel(page)).toHaveAttribute('data-plan', 'annual');
        expect(urls.some((u) => u.startsWith('/dashboard')), 'it must never pass through /dashboard: ' + urls.join(' > ')).toBe(false);
      } finally { await ctx.close(); }
    });
  }
});
