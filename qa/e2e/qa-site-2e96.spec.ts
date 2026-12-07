/* QA SITE at 2e9608b, signed out, read-only: the analytics pass-through serves the public script (#2882, no event is sent), a trailing slash still redirects to the site's
 * own address, and Scanner (#2876) and News (#2878) draw without errors. Prints [QAS] lines. */
import { test, expect } from '@playwright/test';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 300_000, retries: 0 });

test('QAS pass-through, redirects, scanner and news', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage();
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  try {
    await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 180_000 });
    const version = await page.evaluate(async () => (await fetch('/api/version', { cache: 'no-store' })).text());
    const script = await page.evaluate(async () => { const r = await fetch('/ingest/static/array.js', { cache: 'no-store' }); const t = await r.text(); return { status: r.status, type: r.headers.get('content-type'), bytes: t.length, looksLikeScript: t.includes('posthog') }; });
    console.log(`[QAS] version ${version}; /ingest/static/array.js ${JSON.stringify(script)}`);
    expect.soft(script.status).toBe(200); expect.soft(script.looksLikeScript).toBe(true);
    for (const [from, to] of [['/about/', '/about'], ['/arena/?coin=eth', '/arena?coin=eth']] as const) {
      const res = await page.goto(from, { waitUntil: 'domcontentloaded', timeout: 90_000 });
      const hop = await res!.request().redirectedFrom()?.response();
      const landed = new URL(page.url());
      console.log(`[QAS] ${from}: first ${hop?.status()} location ${hop?.headers().location}; landed ${landed.host}${landed.pathname}${landed.search}`);
      expect.soft(landed.host).toBe(new URL(process.env.E2E_BASE_URL!).host);
      expect.soft(landed.pathname + landed.search).toBe(to);
    }
    for (const path of ['/scanner', '/news']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(15_000);
      const found = await page.evaluate(() => ({ trackerRows: document.querySelectorAll('.trk-row').length, cards: document.querySelectorAll('article.ncard-grid').length, sideways: document.documentElement.scrollWidth - window.innerWidth, chars: ((document.querySelector('main') as HTMLElement | null)?.innerText ?? '').length }));
      console.log(`[QAS] ${path}: ${JSON.stringify(found)} errors ${JSON.stringify(errors.slice(0, 3))}`);
      expect.soft(found.sideways).toBe(0);
    }
    expect.soft(errors).toEqual([]);
  } finally { await ctx.close().catch(() => {}); }
});
