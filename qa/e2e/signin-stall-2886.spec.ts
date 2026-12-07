/* #2886 (QA): a sign-in service that never answers. The branch build, signed out. EVERY request to the sign-in service is held by the test and never sent on (service
 * worker blocked), so no account is made and no mail leaves. For magic link, password sign-in and sign-up: nothing at 10 s, the message and a usable button after 15 s. */
import { test, expect, type Page } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 200_000, retries: 0 });
const MESSAGE = 'Sign-in is taking too long';

const button = (page: Page) => page.locator('button.login-email-btn').first();

for (const method of ['link', 'password', 'signup'] as const) for (const width of [390, 1280] as const) {
  test(`STALL ${method} ${width}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const held: string[] = [];
    await ctx.route(/\/auth\/v1\//, (route) => { if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } }); held.push(new URL(route.request().url()).pathname); return new Promise<void>(() => {}); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.getByTestId('login-email').first().waitFor({ state: 'visible', timeout: 60_000 });
      if (method !== 'link') { await page.getByRole('button', { name: /password/i }).first().click(); await page.waitForTimeout(800); }
      if (method === 'signup') { await page.getByRole('button', { name: /create account|sign up/i }).first().click(); await page.waitForTimeout(800); }
      await page.getByTestId('login-email').first().fill('qa-stall@example.test');
      if (method !== 'link') { const fields = page.locator('input[type="password"]'); for (let i = 0; i < await fields.count(); i++) await fields.nth(i).fill('Qa-stall-9xQ!77'); }
      await expect(button(page)).toBeEnabled({ timeout: 60_000 });
      const start = Date.now(); await button(page).click();
      await page.waitForTimeout(10_000);
      const early = await page.getByText(MESSAGE).count();
      await page.getByText(MESSAGE).first().waitFor({ state: 'visible', timeout: 15_000 }).catch(() => {});
      const shown = await page.getByText(MESSAGE).count(); const after = Math.round((Date.now() - start) / 100) / 10;
      await page.waitForTimeout(8_000);
      const spinner = await page.locator('button.login-email-btn .login-spinner').count();
      const usable = await button(page).isEnabled();
      console.log(`[STALL] ${method} ${width}: held ${JSON.stringify(held)}, at 10s message ${early}, shown ${shown} at ${after}s, spinner ${spinner}, button enabled ${usable} (captcha renews after an attempt)`);
      await page.screenshot({ path: `qa/.shots/stall-${method}-${width}.png` });
      expect.soft(held.length, 'CONTROL: the page sent nothing to the sign-in service').toBeGreaterThan(0);
      expect.soft(early).toBe(0); expect.soft(shown).toBeGreaterThan(0); expect.soft(spinner).toBe(0); expect.soft(usable).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });
}
