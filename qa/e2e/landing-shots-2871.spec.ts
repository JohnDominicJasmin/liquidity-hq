/* #2871 (QA, for Dev): the product pictures on the new landing page, taken from production SIGNED OUT. Dashboard, Arena and Scanner at 1280x800 and 390x844,
 * dark and light. Read-only: every non-GET is answered by the test, no sign-in, no AI. Saves qa/.shots/<page>-<width>-<theme>.png and prints a [SHOT] line saying
 * what was still loading, whether anything covered the page, and any locked or sign-in text a reader would see. */
import { test, expect } from '@playwright/test';
import { statSync } from 'node:fs';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (-f base_url=<site>)');
test.describe.configure({ timeout: 300_000, retries: 0 });

for (const name of ['dashboard', 'arena', 'scanner'] as const) for (const width of [1280, 390] as const) for (const theme of ['dark', 'light'] as const) {
  test(`SHOT ${name} ${width} ${theme}`, async ({ browser }) => {
    const height = width === 390 ? 844 : 800;
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, colorScheme: theme, reducedMotion: 'reduce' });
    await ctx.addInitScript((t) => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } }, theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    try {
      await page.goto(`/${name}`, { waitUntil: 'domcontentloaded', timeout: 150_000 });
      const pending = () => page.evaluate(() => {
        const onScreen = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0; };
        const busy = Array.from(document.querySelectorAll('[aria-busy="true"], [class*="skeleton"], [class*="spinner"]')).filter(onScreen).map((e) => String(e.className).slice(0, 40));
        const words = (document.body.innerText || '').split('\n').filter((l) => /(loading|scanning|connecting|fetching)/i.test(l)).slice(0, 4);
        return { busy: busy.slice(0, 4), words };
      });
      await expect.poll(async () => { const p = await pending(); return p.busy.length + p.words.length; }, { timeout: 60_000 }).toBe(0).catch(() => {});
      await page.waitForTimeout(12_000);
      /* RETAKE (Dev, 2026-12-07): the first-visit intro box is closed by its own button; the data status pill stays. */
      const close = page.locator('[data-page-hint] button[aria-label]').first();
      if (await close.isVisible().catch(() => false)) { await close.click(); await page.waitForTimeout(800); }
      /* Scanner on a phone only: production does not have #2876 yet, so that pull request's class names and rule are applied here. The same release ships both. */
      let patched: unknown = 'not applied';
      if (name === 'scanner' && width === 390) {
        await page.addStyleTag({ content: '@media (max-width: 767px){.trk-row{flex-wrap:wrap;justify-content:flex-end}.trk-main{flex:1 1 100% !important;flex-wrap:wrap;row-gap:4px}.trk-reasons{order:1;flex:1 1 100% !important}}' });
        patched = await page.evaluate(() => {
          let rows = 0;
          for (const reasons of Array.from(document.querySelectorAll<HTMLElement>('button > span'))) {
            if (reasons.style.flexWrap !== 'wrap' || !reasons.style.flex.startsWith('1')) continue;
            const button = reasons.parentElement!; button.classList.add('trk-main'); button.parentElement!.classList.add('trk-row'); reasons.classList.add('trk-reasons'); rows++;
          }
          return rows;
        });
        await page.waitForTimeout(800);
        expect(patched, 'no tracker row was found to apply the fix to').toBeGreaterThan(0);
      }
      /* The data status pill follows the browser's own Binance socket, which is refused from this runner: a visitor whose socket connects sees none (Dev, 2026-12-07). */
      await page.addStyleTag({ content: '.feed-status-region{display:none !important}' });
      await page.waitForTimeout(600);
      const state = await pending();
      const seen = await page.evaluate(() => {
        const overlays = Array.from(document.querySelectorAll('[role="dialog"], [class*="tour"], [class*="consent"], [class*="cookie"], [class*="modal"]')).filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0' && r.top < window.innerHeight && r.bottom > 0 && r.left < window.innerWidth && r.right > 0; }).map((e) => String(e.className).slice(0, 40));
        const locked = (document.body.innerText || '').split('\n').filter((l) => /(sign in|sign up|log in|unlock|upgrade|pro only|locked|unavailable|no data)/i.test(l)).slice(0, 6);
        return { overlays: overlays.slice(0, 4), locked, theme: document.documentElement.getAttribute('data-theme'), sideways: document.documentElement.scrollWidth - window.innerWidth };
      });
      const path = `qa/.shots/${name}-${width}-${theme}.png`;
      await page.screenshot({ path });
      console.log(`[SHOT] ${name}-${width}-${theme}.png ${statSync(path).size} bytes ${JSON.stringify({ ...state, ...seen, trackerRowsPatched: patched, introBoxOpen: await close.isVisible().catch(() => false) })}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
