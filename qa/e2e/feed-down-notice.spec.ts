/**
 * AUD-15 (#1185, 2125c/d): the store-fed pages when every price source is down.
 *
 * The old sentence on each panel ("Couldn't load prices") was removed by the 2026-11-19 failure-text ruling: panels with nothing
 * to show are left out, and a page that would be empty says so ONCE with Try again (components/FeedDownNotice.tsx). This pins that:
 * blocked, the notice appears; with prices, it never does.
 */
import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext } from './_auth';
import { installMarketFixtures } from './_fixtures';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
/* The blocked case shows the notice within seconds; the with-prices case waits 45 s so that a flag raised late would still be caught. */
test.describe.configure({ timeout: 150_000 });

const PAGES = ['/scanner', '/markets', '/liq'] as const;

/** Every way a price can reach the page, closed: the direct sockets and hosts, and the app's own market routes. */
async function blockPrices(page: Page): Promise<void> {
  await page.routeWebSocket(/binance\.com|bybit\.com|okx\.com|hyperliquid/, (ws) => { void ws.close(); });
  await page.route(/https:\/\/[^/]*(binance|bybit|okx|hyperliquid|coinbase)\.[a-z]+\//, (r) => r.abort());
  await page.route(/\/api\/(market\/|proxy)/, (r) => r.fulfill({ status: 502, contentType: 'application/json', body: '{"error":"blocked by test"}' }));
}

for (const path of PAGES) {
  test(`${path}: every price source down shows the one notice with Try again`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await installPaidAiFence(page);
    await blockPrices(page);
    await page.goto(path);
    const notice = page.getByTestId('feed-down-notice');
    await expect(notice).toBeVisible({ timeout: 100_000 });
    await expect(notice.getByRole('button')).toBeVisible();
    await expect(page.getByTestId('feed-down-notice')).toHaveCount(1);
    await ctx.close();
  });

  test(`${path}: with prices there is no notice`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await installPaidAiFence(page);
    await installMarketFixtures(page, 'as-recorded', { socket: 'synthetic' });
    await page.goto(path);
    /* Long enough for a later backup poll to have run, so "absent" is not just "not yet". */
    await page.waitForTimeout(45_000);
    await expect(page.getByTestId('feed-down-notice')).toHaveCount(0);
    await ctx.close();
  });
}
