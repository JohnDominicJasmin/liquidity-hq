/* #2886 on the qa site (QA): the sign-in service never answers. After about 15 s a message shows and the form can be used again. A made-up address; the request is held in the
 * browser and never sent. The qa site carries the captcha provider's own always-pass test key; the test does not touch the widget, and if no token arrives it says so. */
import { test, expect } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed test site');
test.describe.configure({ timeout: 300_000, retries: 0 });

test('stalled sign-in: a message after about 15 s, and trying again works', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const held: string[] = [];
  await ctx.route(/\/auth\/v1\//, async (route) => { held.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`); /* never answered, never sent */ });
  const page = await ctx.newPage();
  await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(3_000);
  await page.locator('#magic-email').fill('qa-nobody@example.test');
  const button = page.locator('button.login-email-btn').first();
  const ready = await button.isEnabled() || await expect(button).toBeEnabled({ timeout: 45_000 }).then(() => true, () => false);
  console.log(`[SI] send button enabled: ${ready}`);
  await page.screenshot({ path: 'qa/.shots/signin-before.png' });
  expect(ready, 'the captcha gave no token on this site, so the stalled case cannot be reached').toBe(true);

  const attempt = async (n: number) => {
    const before = held.length; const start = Date.now(); await button.click({ timeout: 20_000 });
    await page.getByTestId('login-error').first().waitFor({ state: 'visible', timeout: 40_000 });
    const took = (Date.now() - start) / 1000; const text = (await page.getByTestId('login-error').first().innerText()).trim();
    console.log(`[SI] attempt ${n}: ${held.length - before} request(s) held [${held.slice(before).join(', ')}], message after ${took.toFixed(1)} s: "${text}"`);
    await page.screenshot({ path: `qa/.shots/signin-message-${n}.png` });
    expect.soft(held.length - before, 'no sign-in request was made').toBeGreaterThan(0);
    expect.soft(took).toBeGreaterThan(12); expect.soft(took).toBeLessThan(25);
    expect.soft(text.length).toBeGreaterThan(5);
  };
  await attempt(1);
  const again = await expect(button).toBeEnabled({ timeout: 45_000 }).then(() => true, () => false);
  console.log(`[SI] button enabled again for another try: ${again}`);
  expect.soft(again, 'the form cannot be used again').toBe(true);
  if (again) await attempt(2);
  await ctx.close();
});
