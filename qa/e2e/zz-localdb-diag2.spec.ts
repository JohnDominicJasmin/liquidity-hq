/* Throwaway diagnostic (QA): /settings as fixture B on the local database: every /api/settings answer and what the Account size field shows. */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext, gotoSignedIn } from './_auth';
test.describe.configure({ timeout: 120_000, retries: 0 });
test('localdb diag2: settings', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no credentials');
  const ctx = await signedInContext(browser, 'b');
  const page = await ctx.newPage();
  page.on('response', async (r) => { if (/\/api\/settings|lhq_dev_user_settings/.test(r.url())) console.log(`[DIAG] ${r.request().method()} ${r.status()} ${r.url().replace(/^https?:\/\/[^/]+/, '').slice(0, 120)} ${(await r.text().catch(() => '')).slice(0, 300)}`); });
  page.on('console', (m) => { if (m.type() === 'error') console.log('[DIAG] console error: ' + m.text().slice(0, 200)); });
  await gotoSignedIn(page, '/settings');
  const f = page.getByLabel('Account size', { exact: true }).first();
  for (const t of [1, 3, 6, 10]) { await page.waitForTimeout(t === 1 ? 1000 : 3000); console.log(`[DIAG] t+${t}s account size field: count=${await f.count()} value="${await f.inputValue().catch(() => '?')}"`); }
  await f.fill('2345'); await f.blur(); await page.waitForTimeout(5000);
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(8000);
  console.log(`[DIAG] after save+reload value="${await f.inputValue().catch(() => '?')}"`);
  await ctx.close();
});
