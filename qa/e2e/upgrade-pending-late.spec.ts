/* #3445 (142y on #2962): the line a buyer sees on /upgrade when the payment has not unlocked Pro after the wait, and the Settings button under it.
 * The wait is 12 minutes (40 checks), so the page clock is faked and run forward; nothing waits in real time.
 *   L1 signed in as the FREE fixture (B), arriving with ?purchase=whop: first the "checking" line; after the wait the "taking longer than usual" line names Settings (no address, no "support") and a Settings button appears, at least 44 px tall, which opens /settings. Pictures at 1280 and 390, light and dark, attached.
 *   L2 signed in as the PRO fixture (A): the Settings button is never there.
 *   L3 signed out: the sign-in line, no Settings button, however long it waits. */
import { test, expect, type Page, type BrowserContext } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { signedInContext, gotoSignedIn } from './_auth';

const LATE = /Settings/;
const banner = (p: Page) => p.getByTestId('upgrade-purchase-banner');
const button = (p: Page) => p.getByTestId('upgrade-purchase-settings');
async function runWait(page: Page) {
  for (let i = 0; i < 28; i++) { await page.clock.runFor(30_000); await page.waitForTimeout(120); }   // 14 minutes of page time
}
/* THE LABEL ROW. The runner's label table is seeded from production, so it holds the OLD wording of this line, and a database row beats the shipped default. Production gets the new wording
 * from supabase/migrations/20261221a (held by PM). This puts the migration's own English row into the LOCAL table, as applying it would, and waits until the app serves it, so the page is
 * tested with the text the migration will deliver (and that text is pinned equal to the default by __tests__/upgradePendingLateLabel3445.test.mts). */
async function applyMigrationLabel(ctx: BrowserContext) {
  const url = process.env.E2E_SUPABASE_URL ?? '', key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  expect(url && key, 'CONTROL: the local database url and service key must be set').toBeTruthy();
  expect(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url.replace(/\/$/, '')), 'refusing to write anywhere but the local database: ' + url).toBe(true);
  const sql = readFileSync('supabase/migrations/20261221a_labels_upgrade_other_email_steps.sql', 'utf8').replace(/\r\n/g, '\n');
  const dev = sql.slice(sql.indexOf('===================== DEV'));
  const m = /\('UPGRADE_PURCHASE_PENDING_LATE','en','((?:[^']|'')*)'\)/.exec(dev); expect(m, 'CONTROL: the migration has no English row in its DEV block').toBeTruthy();
  const value = m![1].replace(/''/g, "'");
  const r = await fetch(`${url.replace(/\/$/, '')}/rest/v1/lhq_dev_labels?on_conflict=key,locale`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify([{ key: 'UPGRADE_PURCHASE_PENDING_LATE', locale: 'en', value }]) });
  expect(r.ok, `label upsert failed: ${r.status}`).toBe(true);
  await expect.poll(async () => { const j = await (await ctx.request.get('/api/labels?locale=en')).json() as { labels?: Record<string, string> } & Record<string, string>; return (j.labels ?? j).UPGRADE_PURCHASE_PENDING_LATE; }, { timeout: 120_000, intervals: [3000] }).toBe(value);
}
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };

test.describe('Upgrade page: payment pending after the wait (#3445, 142y)', () => {
  test.describe.configure({ timeout: 300_000 });

  for (const theme of ['dark', 'light'] as const) for (const [w, h] of [[1280, 900], [390, 844]] as const) {
    test(`L1 Free account at ${w} ${theme}: the line names Settings and the Settings button opens Settings`, async ({ browser }, testInfo) => {
      const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme });
      await ctx.addInitScript(init);
      const page = await ctx.newPage();
      try {
        await applyMigrationLabel(ctx);
        await page.clock.install();
        await gotoSignedIn(page, '/upgrade?purchase=whop');
        await expect(banner(page)).toBeVisible({ timeout: 60_000 });
        await expect(banner(page)).toHaveAttribute('data-state', 'pending');
        await expect(banner(page)).toContainText(/Checking for your payment/);
        await expect(button(page), 'the button must not show before the wait is over').toHaveCount(0);
        await runWait(page);
        await expect(banner(page)).toContainText(/taking longer than usual/i, { timeout: 30_000 });
        const text = (await banner(page).innerText()).replace(/\s+/g, ' ');
        console.log(`[PENDINGLATE] ${w} ${theme} line: ${text}`);
        expect(text).toMatch(LATE); expect(text, 'the line names an address or support').not.toMatch(/@|support/i);
        await expect(button(page)).toBeVisible();
        const box = (await button(page).boundingBox())!;
        console.log(`[PENDINGLATE] ${w} ${theme} button box ${Math.round(box.width)}x${Math.round(box.height)}`);
        expect(box.height).toBeGreaterThanOrEqual(43.5);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect(sideways, 'sideways scroll').toBeLessThanOrEqual(0);
        await testInfo.attach(`pending-late-${w}-${theme}.png`, { body: await banner(page).screenshot(), contentType: 'image/png' });
        await button(page).click();
        await page.waitForURL(/\/settings/, { timeout: 30_000 });
      } finally { await ctx.close().catch(() => {}); }
    });
  }

  test('L2 Pro account: no Settings button', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
    await ctx.addInitScript(init);
    const page = await ctx.newPage();
    try {
      await page.clock.install();
      await gotoSignedIn(page, '/upgrade?purchase=whop');
      await page.waitForTimeout(3000);
      await runWait(page);
      await expect(button(page)).toHaveCount(0);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('L3 signed out: the sign-in line, no Settings button', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await ctx.addInitScript(init);
    const page = await ctx.newPage();
    try {
      await page.clock.install();
      await page.goto('/upgrade?purchase=whop', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await expect(banner(page)).toBeVisible({ timeout: 60_000 });
      await expect(banner(page)).toHaveAttribute('data-state', 'signed-out');
      await runWait(page);
      await expect(button(page)).toHaveCount(0); await expect(banner(page)).toHaveAttribute('data-state', 'signed-out');
    } finally { await ctx.close().catch(() => {}); }
  });
});
