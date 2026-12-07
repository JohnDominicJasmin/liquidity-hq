/* #2930 pictures for the owner (QA): before = production, after = this pull request's runner build. Dashboard, News, Markets at 1280 dark and 390 light; Arena at 1280 dark
 * (shared button and navigation rules reach it); sign-in for the disabled button; the chat window opened. Signed out, nothing typed, writes answered by the test. */
import { test } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 300_000, retries: 0 });
const VIEWS = [{ width: 1280, height: 800, theme: 'dark' }, { width: 390, height: 844, theme: 'light' }] as const;
const PAGES = ['/dashboard', '/news', '/markets', '/login', '/arena'];

for (const path of PAGES) for (const view of VIEWS) for (const side of ['before', 'after'] as const) {
  if (path === '/arena' && view.width !== 1280) continue;
  test(`P ${path} ${view.width} ${view.theme} ${side}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: view.width, height: view.height }, colorScheme: view.theme, serviceWorkers: 'block', ...(side === 'before' ? { baseURL: PROD } : {}) });
    await ctx.addInitScript((theme) => {
      try { localStorage.setItem('theme', theme); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
      const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
      if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
    }, view.theme);
    await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
    const page = await ctx.newPage(); await installPaidAiFence(page);
    const name = `${path.slice(1)}-${view.width}-${view.theme}`;
    try {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(12_000);
      await page.screenshot({ path: `qa/.shots/${name}-${side}.png` });
      const m = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        disabled: Array.from(document.querySelectorAll('button:disabled, [aria-disabled="true"]')).filter((e) => e.getClientRects().length).map((e) => { const s = getComputedStyle(e); return `${((e as HTMLElement).innerText || e.getAttribute('aria-label') || '?').replace(/\s+/g, ' ').slice(0, 24)} opacity ${s.opacity} cursor ${s.cursor}`; }).slice(0, 5),
        height: document.documentElement.scrollHeight,
      }));
      console.log(`[A] ${name} ${side}: sideways ${m.sideways}px, page height ${m.height}, disabled ${JSON.stringify(m.disabled)}`);
      const chat = page.locator('.gchat-fab').first();
      if (path === '/dashboard' && await chat.isVisible().catch(() => false)) {
        await chat.click({ timeout: 10_000 }).catch(() => {}); await page.waitForTimeout(2_000);
        await page.screenshot({ path: `qa/.shots/chat-${view.width}-${view.theme}-${side}.png` });
        console.log(`[A] chat opened ${view.width} ${side}: sideways ${await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)}px`);
      }
    } finally { await ctx.close().catch(() => {}); }
  });
}
