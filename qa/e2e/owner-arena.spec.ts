/* OWNER'S ARENA BEFORE AND AFTER (QA for PM). BEFORE = production; AFTER = a build of dev b10afee3 on the runner (not deployed anywhere). Signed out, light, 1280x800 and
 * 390x844, feed pill hidden. The runner build's prices are made up: compare the layout, not the numbers. Every write is answered by the test. */
import { test, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

test.describe.configure({ timeout: 300_000, retries: 0 });

async function shot(browser: Browser, width: number, side: 'before' | 'after') {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: 'light', serviceWorkers: 'block', ...(side === 'before' ? { baseURL: 'https://liquidity-hq.com' } : {}) });
  await ctx.addInitScript(() => {
    try { localStorage.setItem('theme', 'light'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ }
    const add = () => { const s = document.createElement('style'); s.textContent = '.feed-status-region{display:none !important}'; (document.head ?? document.documentElement).appendChild(s); };
    if (document.head) add(); else document.addEventListener('DOMContentLoaded', add, { once: true });
  });
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  try {
    await page.goto('/arena', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(18_000);
    await page.screenshot({ path: `qa/.shots/arena-${width}-${side}.png` });
    await page.screenshot({ path: `qa/.shots/arena-${width}-${side}-fullpage.png`, fullPage: true });
    console.log(`[BA] arena-${width}-${side}.png ${new URL(page.url()).host}`);
  } finally { await ctx.close().catch(() => {}); }
}

for (const width of [1280, 390] as const) test(`BA arena ${width}`, async ({ browser }) => { await shot(browser, width, 'before'); await shot(browser, width, 'after'); });
