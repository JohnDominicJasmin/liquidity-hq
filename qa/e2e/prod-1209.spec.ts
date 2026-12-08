/* v2026.12.09 on production (QA), the parts of #2985's How to test that need no account: nothing is typed, nothing is signed in, writes are answered by the test. Prints [P9] lines. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 600_000, retries: 0 });

test('changelog, sign-up form, forgot password, reset link refusal', async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest|monitoring)(\/|\?|$)/, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(`${new URL(page.url()).pathname}: ${e.message.slice(0, 100)}`));
  const card = () => page.evaluate(() => ((document.querySelector('.login-card') ?? document.querySelector('main') ?? document.body) as HTMLElement).innerText.replace(/\s+/g, ' '));
  const go = async (path: string) => { const r = await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(8_000); return r?.status(); };

  console.log(`[P9] changelog ${await go('/changelog')}: ${(await card()).slice(0, 220)}`);
  console.log(`[P9] version ${await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text())}`);
  console.log(`[P9] sign-up ${await go('/login?signup=1')}: ${(await card()).slice(0, 260)} | email boxes ${await page.locator('input[type="email"]').count()}, Google button ${await page.getByRole('button', { name: /google/i }).count()}`);
  console.log(`[P9] forgot ${await go('/forgot-password')}: ${(await card()).slice(0, 200)} | email boxes ${await page.locator('input[type="email"]').count()}`);
  await go('/reset-password');
  const text = await card(); const boxes = await page.locator('input[type="password"]').count();
  console.log(`[P9] reset-password with no link: password boxes ${boxes} | ${text.slice(0, 200)}`);
  expect.soft(boxes).toBe(0);
  await go('/auth/callback?next=%2Fdashboard&pw=1');
  console.log(`[P9] confirmation page opened signed out with pw=1: path ${new URL(page.url()).pathname}, password boxes ${await page.locator('input[type="password"]').count()} | ${(await card()).slice(0, 160)}`);
  console.log(`[P9] page errors ${JSON.stringify(errors.slice(0, 4))}`); expect.soft(errors).toEqual([]);
  await ctx.close();
});
