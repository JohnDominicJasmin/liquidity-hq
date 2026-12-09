/* #3125 skip link (QA): first Tab on each page lands on a visible "skip" link; Enter moves focus to the main content. Prints [A] lines. */
import { test } from '@playwright/test';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[A] ${t}`);
const PAGES = ['/', '/login', '/dashboard', '/markets', '/arena', '/news', '/terms', '/refund', '/privacy', '/about', '/upgrade', '/changelog', '/disclaimer', '/accessibility'];
for (const width of [390, 1280]) {
  test(`skip link ${width}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, serviceWorkers: 'block' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
    await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
    const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
    for (const p of PAGES) {
      try {
        await page.goto(p, { waitUntil: 'domcontentloaded', timeout: 60_000 }); await page.waitForTimeout(5_000);
        await page.keyboard.press('Tab'); await page.waitForTimeout(400);
        const first = await page.evaluate(() => { const a = document.activeElement as HTMLElement | null; if (!a) return null; const r = a.getBoundingClientRect(); return { tag: a.tagName, cls: a.className?.toString().slice(0, 30), text: (a.textContent ?? '').trim().slice(0, 30), top: Math.round(r.top), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height) }; });
        let after: unknown = null;
        if (first && /skip/i.test(`${first.cls} ${first.text}`)) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); after = await page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a ? { tag: a.tagName, id: a.id, hash: location.hash } : null; }); }
        log(`${width} ${p}: first Tab ${JSON.stringify(first)}; after Enter ${JSON.stringify(after)}`);
      } catch (e) { log(`${width} ${p}: ERROR ${(e as Error).message.slice(0, 80)}`); }
    }
    await page.screenshot({ path: `qa/.shots/a3125-${width}.png`, timeout: 15_000 }).catch(() => {});
    await ctx.close();
  });
}
