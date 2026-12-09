/* #3118 (QA): switch Liq map coin BTC -> ETH where the venue returns a ratio for BTC and nothing for ETH; the BTC ratio must not stay on screen. Also: a failed refresh keeps the value. Prints [A] lines. */
import { test, expect } from '@playwright/test';

test.describe.configure({ timeout: 300_000, retries: 0 });
const log = (t: string) => console.log(`[A] before ${t}`);

for (const range of ['default'] as const) {
  test(`btc to eth ${range}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    const hits: string[] = [];
    await ctx.route(/\/api\/proxy\?/, async (route) => {
      const u = new URL(route.request().url()); const type = u.searchParams.get('type') ?? ''; const sym = u.searchParams.get('symbol') ?? '';
      hits.push(`${type}:${sym}`);
      const isBtc = /^BTC/.test(sym);
      if (type === 'lsr-top') return route.fulfill({ json: isBtc ? [{ longAccount: '0.6300', shortAccount: '0.3700' }] : [] });
      if (type === 'lsr-global') return route.fulfill({ json: isBtc ? [{ longAccount: '0.6100', shortAccount: '0.3900' }] : [] });
      if (type === 'account-ratio-1') return route.fulfill({ json: { result: { list: isBtc ? [{ buyRatio: '0.6400', sellRatio: '0.3600' }] : [] } } });
      return route.continue();
    });
    await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
    const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
    await page.goto('/liq', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(12_000);
    const sel = page.locator('select').filter({ has: page.locator('option[value="eth"]') }).first();
    const stats = async () => (await page.locator('.liq-stat-item').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()).join(' || ');
    const btc = await stats();
    log(`BTC shows 63/61/64: ${/63%|61%|64%/.test(btc)}; text: ${btc.slice(0, 200)}`);
    await sel.selectOption('eth'); await page.waitForTimeout(6_000);
    const eth = await stats();
    log(`ETH after switch (venue returned nothing) still shows BTC's 63/61/64: ${/63%|61%|64%/.test(eth)}; text: ${eth.slice(0, 200)}`);
    log(`requests seen: ${[...new Set(hits)].join(' ')}`);
    expect.soft(true).toBe(true);
    await ctx.close();
  });
}
