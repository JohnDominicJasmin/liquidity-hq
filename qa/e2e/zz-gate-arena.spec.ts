/* GATE: the Arena runs the full width; the Liq layer's Hyperliquid bands: "not available" while there is no data, nothing when Liq is off (no request), see-through bands with no text and the amount only on hover when there is data. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext } from './_auth';

test.describe.configure({ timeout: 300_000 });
const liqBtn = (page: Page) => page.locator('button.klc-tool-btn[aria-pressed]').filter({ hasText: /^Liq/ }).first();
const NA = 'Hyperliquid levels are not available right now';

test('A1 full width at 1600: the page and the bar are not capped at 1340', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1600, height: 900 } }); const page = await ctx.newPage();
  try {
    await page.goto('/arena', { waitUntil: 'load', timeout: 90_000 }); await page.waitForSelector('.arena-ws', { timeout: 60_000 });
    const m = await page.evaluate(() => ({ ws: document.querySelector('.arena-ws')!.getBoundingClientRect().width, bar: (document.querySelector('.app-bar-inner') as HTMLElement | null)?.getBoundingClientRect().width ?? -1, side: document.documentElement.scrollWidth - innerWidth }));
    expect(m.ws, 'workspace width').toBeGreaterThan(1500); expect(m.bar === -1 || m.bar > 1500, 'bar width ' + m.bar).toBe(true); expect(m.side).toBeLessThanOrEqual(0);
    expect(await page.getByText('N short-heavy').count() + await page.locator('text=/\\d+ (short|long)-heavy/i').count(), 'the coin-bar counts are gone').toBe(0);
  } finally { await ctx.close(); }
});

test('A2 Liq on and no tracked data: the not-available line; Liq off: no line and no request to /api/hl-levels', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  const reqs: string[] = []; page.on('request', (r) => { if (r.url().includes('/api/hl-levels')) reqs.push(r.url()); });
  try {
    await page.goto('/arena', { waitUntil: 'load', timeout: 90_000 });
    await expect(liqBtn(page)).toBeVisible({ timeout: 90_000 });
    if ((await liqBtn(page).getAttribute('aria-pressed')) !== 'true') await liqBtn(page).click();
    await expect(page.getByText(NA)).toBeVisible({ timeout: 60_000 });
    expect(reqs.length, 'the layer asked for levels while on').toBeGreaterThan(0);
    await liqBtn(page).click(); await expect(liqBtn(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(page.getByText(NA)).toHaveCount(0); const n = reqs.length; await page.waitForTimeout(4000);
    expect(reqs.length, 'no new request while Liq is off').toBe(n);
  } finally { await ctx.close(); }
});

test('A3 with data: see-through bands carry no text, the amount shows only on hover and on focus', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  await page.route('**/api/hl-levels*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ready: true, at: Date.now(), mark: 69000, bands: [
    { lo: 69500, hi: 69850, usd: 2_100_000, n: 3, side: 'short' }, { lo: 70200, hi: 70550, usd: 850_000, n: 2, side: 'short' }, { lo: 68100, hi: 68450, usd: 1_300_000, n: 4, side: 'long' }, { lo: 67400, hi: 67750, usd: 400_000, n: 1, side: 'long' },
    { lo: 69000.5, hi: 69300, usd: 600_000, n: 1, side: 'short' }, { lo: 68600, hi: 68900, usd: 900_000, n: 2, side: 'long' }] }) }));
  try {
    await page.goto('/arena', { waitUntil: 'load', timeout: 90_000 });
    await expect(liqBtn(page)).toBeVisible({ timeout: 90_000 });
    if ((await liqBtn(page).getAttribute('aria-pressed')) !== 'true') await liqBtn(page).click();
    const bands = page.locator('button[aria-label^="$"]');
    await expect(bands.first()).toBeVisible({ timeout: 60_000 });
    const n = await bands.count(); expect(n, 'at least one band in view').toBeGreaterThanOrEqual(1);
    for (let i = 0; i < n; i++) expect((await bands.nth(i).innerText()).trim(), 'no text on a band at rest').toBe('');
    await expect(page.getByText(NA)).toHaveCount(0);
    const first = bands.first(); const label = await first.getAttribute('aria-label');
    await first.hover(); await expect(first).toContainText(label!);
    await page.mouse.move(5, 5); await expect(first).toHaveText('');
    await first.focus(); await expect(first).toContainText(label!);
  } finally { await ctx.close(); }
});
