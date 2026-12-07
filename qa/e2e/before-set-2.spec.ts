/* THE BEFORE SET for the style polish (QA for PM): production, SIGNED OUT, 1280x800 and 390x844, light and dark, first screen and full page. Cookie choice already
 * answered; the feed status pill is hidden because it only shows when Binance refuses the runner. Read-only: every non-GET is answered by the test.
 * Files: <page>-<width>-<theme>-before.png and ...-before-fullpage.png. */
import { test, expect } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 300_000, retries: 0 });

for (const name of ['landing', 'upgrade', 'briefing', 'markets'] as const) for (const width of [1280, 390] as const) for (const theme of ['light', 'dark'] as const) {
  test(`BEFORE ${name} ${width} ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript((t) => {
      try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
    }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto(name === 'landing' ? '/' : `/${name}`, { waitUntil: 'domcontentloaded', timeout: 150_000 });
      await page.waitForTimeout(18_000);
      await page.screenshot({ path: `qa/.shots/${name}-${width}-${theme}-before.png` });
      await page.screenshot({ path: `qa/.shots/${name}-${width}-${theme}-before-fullpage.png`, fullPage: true });
      const seen = await page.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), chars: ((document.querySelector('main') as HTMLElement | null)?.innerText ?? '').length }));
      const version = await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text());
      console.log(`[BEFORE] ${name}-${width}-${theme} ${version} ${JSON.stringify(seen)}`);
      expect.soft(seen.theme).toBe(theme);
      expect.soft(seen.chars).toBeGreaterThan(200);
    } finally { await ctx.close().catch(() => {}); }
  });
}
