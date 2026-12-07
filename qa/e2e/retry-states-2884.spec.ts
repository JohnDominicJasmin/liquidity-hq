/* #2884 and #2885 (QA), branch build (dev plus both), signed out. NEWS: a failed news read shows the line and Try again; pressing it once the read works brings the feed.
 * FEED DOWN: with every price source blocked, Markets, Liq, Scanner and Briefing say so once with a button; with prices arriving they say nothing. Prints [RT] lines. */
import { test, expect, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 200_000, retries: 0 });
const LINE = 'Market data didn’t load';

async function open(browser: Browser, width: number, theme: string) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme as 'dark' | 'light', serviceWorkers: 'block' });
  await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  return { ctx, page };
}

for (const width of [390, 1280] as const) {
  test(`RT news retry ${width}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, 'dark');
    let works = false; let reads = 0;
    const headlines = ['Bitcoin ETF inflows jump to a monthly record', 'Federal Reserve signals a rate cut in March'];
    await page.route(/\/rest\/v1\/lhq_(dev_)?news\b/, async (route) => {
      reads++;
      if (!works) return route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: '{"message":"blocked by the test"}' });
      return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: JSON.stringify(headlines.map((headline, i) => ({ dedup_key: `qa-${i}`, headline, source: 'Reuters', published_at: new Date(Date.now() - (i + 1) * 60_000).toISOString(), severity: 'red', cat: 'crypto', link: 'https://example.test/a', image: null }))) });
    });
    try {
      await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      const retry = page.getByTestId('news-feed-retry').first();
      await retry.waitFor({ state: 'visible', timeout: 60_000 });
      const tabs: Record<string, number> = {};
      for (const tab of ['For you', 'All']) { const b = page.getByRole('button', { name: new RegExp(`^${tab}`, 'i') }).first(); if (await b.isVisible().catch(() => false)) { await b.click(); await page.waitForTimeout(800); tabs[tab] = await page.getByTestId('news-feed-retry').count(); } }
      const before = reads; works = true;
      await page.getByTestId('news-feed-retry').first().click();
      await expect(page.getByText(headlines[0]).first()).toBeVisible({ timeout: 30_000 });
      const left = await page.getByTestId('news-feed-retry').count();
      console.log(`[RT] news ${width}: buttons per tab ${JSON.stringify(tabs)}, reads before press ${before}, after ${reads}, buttons left ${left}`);
      expect.soft(left).toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const path of ['/markets', '/liq', '/scanner', '/briefing'] as const) for (const width of [390, 1280] as const) for (const theme of ['dark', 'light'] as const) {
  test(`RT feed down ${path} ${width} ${theme}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, width, theme);
    try {
      await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
      await page.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        const local = ['localhost', '127.0.0.1'].includes(url.hostname);
        if (local && (!url.pathname.startsWith('/api/') || /^\/api\/(labels|version)/.test(url.pathname))) return route.fallback();
        if (url.hostname.endsWith('supabase.co')) return route.fallback();
        return route.abort();
      });
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      const notice = page.getByTestId('feed-down-notice');
      await notice.first().waitFor({ state: 'visible', timeout: 60_000 }).catch(() => {});
      await page.waitForTimeout(3_000);
      const found = await page.evaluate(() => { const n = Array.from(document.querySelectorAll('[data-testid="feed-down-notice"]')); return { notices: n.length, text: (n[0] as HTMLElement | undefined)?.innerText.replace(/\s+/g, ' ') ?? '', sideways: document.documentElement.scrollWidth - window.innerWidth, main: ((document.querySelector('main') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 200) }; });
      await page.screenshot({ path: `qa/.shots/down${path.replace('/', '-')}-${width}-${theme}.png` });
      console.log(`[RT] down ${path} ${width} ${theme}: ${JSON.stringify(found)}`);
      expect.soft(found.notices).toBe(1);
      expect.soft(found.text).toContain(LINE.slice(0, 11));
      expect.soft(found.sideways).toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}

for (const path of ['/markets', '/liq', '/scanner', '/briefing'] as const) {
  test(`RT CONTROL feed up ${path}`, async ({ browser }) => {
    const { ctx, page } = await open(browser, 1280, 'dark');
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(25_000);
      const n = await page.getByTestId('feed-down-notice').count();
      console.log(`[RT] up ${path}: notices ${n}`);
      expect.soft(n, 'the notice shows although the page can reach its data').toBe(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
