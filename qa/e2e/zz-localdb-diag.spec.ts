/* Throwaway diagnostic for the local-database proof (QA): open /journal signed in as A and print every request to the local Supabase with its status, plus console errors.
   Remove when the proof is done. */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
test.describe.configure({ timeout: 120_000, retries: 0 });
test('localdb diag: journal reads', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no credentials');
  const ctx = await signedInContext(browser, 'a');
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('[DIAG] console error: ' + m.text().slice(0, 240)); });
  page.on('requestfailed', (r) => console.log(`[DIAG] request failed: ${r.method()} ${r.url().slice(0, 140)} ${r.failure()?.errorText}`));
  page.on('response', async (r) => { const u = r.url(); if (/127\.0\.0\.1:54321|localhost:54321/.test(u)) console.log(`[DIAG] ${r.request().method()} ${r.status()} ${u.replace(/^https?:\/\/[^/]+/, '').slice(0, 150)}`); });
  await page.goto('/journal', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(15_000);
  console.log('[DIAG] body: ' + (await page.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 300));
  await ctx.close();
});
