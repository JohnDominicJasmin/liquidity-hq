/* #2948 (QA), runner build of the draft: the screen after confirming an address, reached through the confirmation page with an existing test session. Nothing is submitted and
 * every write is answered by the test. Also: the screen refuses without a pass or for another account. Prints [PW] lines; shots in test-results. */
import { test, expect, type Browser } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';

test.describe.configure({ timeout: 600_000, retries: 0 });
const quiet = async (ctx: Awaited<ReturnType<typeof signedInContext>>) => ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });

async function open(browser: Browser, width: number, theme: 'light' | 'dark', lang = 'en') {
  const ctx = await signedInContext(browser, 'b', { viewport: { width, height: width < 500 ? 844 : 900 }, theme });
  await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
  await quiet(ctx);
  return { ctx, page: await ctx.newPage() };
}
const card = (page: import('@playwright/test').Page) => page.evaluate(() => (document.querySelector('.login-card') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ') ?? '(no card)');

test('the step after confirming', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixture');
  for (const width of [390, 1280]) for (const theme of ['dark', 'light'] as const) {
    const { ctx, page } = await open(browser, width, theme);
    await page.goto('/auth/callback?next=%2Fdashboard&pw=1', { waitUntil: 'domcontentloaded', timeout: 150_000 });
    await page.waitForURL('**/reset-password', { timeout: 60_000 }); await page.waitForTimeout(5_000);
    const text = await card(page); const side = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    console.log(`[PW] ${width} ${theme}: ${text} | sideways ${side}`);
    expect.soft(text).toContain('Your email is confirmed. Choose your password.');
    await page.screenshot({ path: `test-results/shots/choose-password-${width}-${theme}.png` });
    await ctx.close();
  }
});

test('refused without a pass, and with a pass for another account', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixture');
  for (const planted of [null, JSON.stringify({ userId: '00000000-0000-0000-0000-000000000000', next: '/dashboard' })]) {
    const { ctx, page } = await open(browser, 1280, 'dark');
    if (planted) await ctx.addInitScript((v) => { try { sessionStorage.setItem('lhq_password_setup_v1', v); } catch { /* private */ } }, planted);
    await page.goto('/reset-password', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(9_000);
    const inputs = await page.locator('.login-card input[type="password"]').count(); const text = await card(page);
    console.log(`[PW] ${planted ? 'pass for another account' : 'no pass'}: password boxes ${inputs} | ${text.slice(0, 160)}`);
    expect.soft(inputs).toBe(0);
    await ctx.close();
  }
});
