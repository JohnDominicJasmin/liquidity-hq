/* v2026.12.08 follow-up (QA): the cookie bar measured by what is SEEN (it is in the page and hidden by the page's own style), and what moves on Liq and News at desktop width.
 * Production, signed out, nothing typed; writes are answered by the test. */
import { test, expect } from '@playwright/test';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 900_000, retries: 0 });
const quiet = async (ctx: import('@playwright/test').BrowserContext) => {
  await ctx.route(/\/(rest\/v1|auth\/v1|api|ingest)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
};

test('cookie bar: seen on a first visit, never seen again after a choice', async ({ browser }) => {
  for (const path of ['/', '/ru', '/ko', '/zh', '/about']) for (const choice of ['accept', 'decline'] as const) {
    const ctx = await browser.newContext({ baseURL: PROD, serviceWorkers: 'block' }); await quiet(ctx);
    await ctx.addInitScript(() => {
      const w = window as unknown as { __seen: number | null }; w.__seen = null;
      const look = () => { const el = document.querySelector('.consent-accept'); if (w.__seen === null && el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden') w.__seen = performance.now(); if (performance.now() < 8_000) requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    const page = await ctx.newPage();
    await page.goto(path, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(4_000);
    const first = await page.evaluate(() => ({ seen: (window as unknown as { __seen: number | null }).__seen, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null }));
    await page.locator(choice === 'accept' ? '.consent-accept' : '.consent-btn:not(.consent-accept)').first().click({ timeout: 20_000 });
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(5_000);
    const again = await page.evaluate(() => (window as unknown as { __seen: number | null }).__seen);
    console.log(`[PR] bar ${path} ${choice}: first visit seen at ${first.seen === null ? 'never' : Math.round(first.seen)} ms (first paint ${first.paint === null ? '?' : Math.round(first.paint)} ms), after reload ${again === null ? 'never seen' : 'SEEN at ' + Math.round(again) + ' ms'}`);
    expect.soft(first.seen, `${path}: no bar on a first visit`).not.toBeNull();
    expect.soft(again, `${path} ${choice}: the bar showed again`).toBeNull();
    await ctx.close();
  }
});

for (const path of ['/liq', '/news']) {
  test(`what moves on ${path} at 1350`, async ({ browser }) => {
    for (let load = 1; load <= 8; load++) {
      const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1350, height: 900 }, serviceWorkers: 'block' }); await quiet(ctx);
      await ctx.addInitScript(() => {
        try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
        type Shift = PerformanceEntry & { value: number; hadRecentInput: boolean; sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[] };
        const w = window as unknown as { __cls: number; __big: string[] }; w.__cls = 0; w.__big = [];
        new PerformanceObserver((l) => { for (const e of l.getEntries() as Shift[]) { if (e.hadRecentInput) continue; w.__cls += e.value; if (e.value > 0.02) w.__big.push(`${e.value.toFixed(3)} at ${Math.round(e.startTime)}ms: ` + e.sources.slice(0, 3).map((s) => { const n = s.node as Element | null; const name = n ? n.tagName.toLowerCase() + (typeof n.className === 'string' && n.className ? '.' + n.className.split(/\s+/)[0] : '') : '?'; return `${name} y ${Math.round(s.previousRect.y)}>${Math.round(s.currentRect.y)} h ${Math.round(s.previousRect.height)}>${Math.round(s.currentRect.height)}`; }).join(' ; ')); } }).observe({ type: 'layout-shift', buffered: true });
      });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 95_000 });
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(20_000);
      const m = await page.evaluate(() => { const w = window as unknown as { __cls: number; __big: string[] }; return { cls: w.__cls, big: w.__big }; });
      console.log(`[PR] ${path} load ${load}: ${m.cls.toFixed(3)} | ${m.big.join(' || ')}`);
      await ctx.close();
    }
  });
}
