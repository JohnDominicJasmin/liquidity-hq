/* #2908 pictures (QA): the page itself fails while drawing. In the test's browser only, one class name in the page's own script is replaced by an expression that throws, on
 * production (before) and on this pull request's runner build (after). Nothing in the repository or on any server changes. Dashboard, Arena, News; 1280 and 390; light.
 * Signed out; every write is answered by the test. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 300_000, retries: 0 });

const PAGES = [
  { name: 'dashboard', path: '/dashboard', marker: /className:"(mr-factors?|mr-head|mr-verdict|mr-score)"/ },
  { name: 'arena', path: '/arena', marker: /className:"(arena-ws-chart|arena-ws|arena-run-row)"/ },
  { name: 'news', path: '/news', marker: /className:"(nfeed|ntab-btn|nfeed[^"]*)"/ },
] as const;

for (const p of PAGES) for (const width of [1280, 390] as const) for (const side of ['before', 'after'] as const) {
  test(`ERR ${p.name} ${width} ${side}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: 'light', serviceWorkers: 'block', ...(side === 'before' ? { baseURL: PROD } : {}) });
    await ctx.addInitScript(() => {
      try { localStorage.setItem('theme', 'light'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
    });
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    let broken = 0;
    await ctx.route(/\/_next\/static\/.*\.js(\?|$)/, async (route) => {
      const res = await route.fetch(); const text = await res.text();
      if (!p.marker.test(text)) return route.fulfill({ response: res, body: text });
      broken++;
      return route.fulfill({ response: res, body: text.replace(new RegExp(p.marker.source, 'g'), 'className:(()=>{throw new Error("qa forced failure")})()') });
    });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto(p.path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(15_000);
      await page.screenshot({ path: `qa/.shots/error-${p.name}-${width}-${side}.png` });
      const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 220));
      const screen = await page.getByRole('alert').filter({ hasText: /didn.t load/i }).count();
      console.log(`[ERR] ${p.name}-${width}-${side}: scripts altered ${broken}, new error screen ${screen}, shows: ${text}`);
      expect.soft(broken, 'CONTROL: no script carried the marker, so nothing was made to fail').toBeGreaterThan(0);
      if (side === 'after') expect.soft(screen, 'the new error screen did not appear').toBeGreaterThan(0);
    } finally { await ctx.close().catch(() => {}); }
  });
}
