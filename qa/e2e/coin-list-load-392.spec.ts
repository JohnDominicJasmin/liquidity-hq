/* MEASUREMENT, run branch only: how busy the page is while the Arena's coin list (716 coins) is open and prices come once a second, and how long a click on a row takes to change the coin.
 * The same file runs on dev without the batch as the control. It prints numbers; it is red only when the coin did not change. */
import { expect, test } from '@playwright/test';
import { openPage, stablePrice } from './_price392';

test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 400_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const BASE = () => process.env.E2E_BASE_URL || test.info().project.use.baseURL || 'http://localhost:3000';
const moving = (sym: string) => (Number(sym === 'BTCUSDT' ? '64000.10' : stablePrice(sym)) + (Math.floor(Date.now() / 1000) % 5) * (sym === 'BTCUSDT' ? 13 : 0.13)).toFixed(2);

for (const width of [1280, 390]) test(`coin list, ${width}`, async ({ browser }) => {
  const { ctx, page } = await openPage(browser, BASE(), { width, theme: 'dark', url: '/arena?coin=btc&tf=1h', everyMs: 1000, feed: { gen: moving } });
  const load = (ms: number) => page.evaluate((ms) => new Promise<{ fps: number; tasks: number; busyMs: number; longest: number }>((res) => { let n = 0, tasks = 0, busy = 0, longest = 0; const po = new PerformanceObserver((l) => { for (const e of l.getEntries()) { tasks++; busy += e.duration; longest = Math.max(longest, e.duration); } }); po.observe({ type: 'longtask', buffered: false }); const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < ms) requestAnimationFrame(f); else { po.disconnect(); res({ fps: Math.round(n / (ms / 1000)), tasks, busyMs: Math.round(busy), longest: Math.round(longest) }); } }; requestAnimationFrame(f); }), ms);
  const press = (sel: string) => page.locator(sel).first().evaluate((e) => (e as HTMLElement).click(), undefined, { timeout: 30_000 });
  const sym = () => page.evaluate(() => (document.querySelector('.arena-head-sym')?.textContent ?? '').trim());
  try {
    await page.locator('[data-arena-part="coin-picker"]').first().waitFor({ state: 'attached', timeout: 60_000 }); await page.waitForTimeout(12_000);
    const closed = await load(10_000); await press('[data-arena-part="coin-picker"]'); await page.locator('[data-testid="scanner-row-eth"]').first().waitFor({ state: 'attached', timeout: 30_000 }); await page.waitForTimeout(2000);
    const rows = await page.locator('[data-testid^="scanner-row-"]').count(); const open = await load(10_000);
    const t0 = Date.now(); let click = 'ok'; await page.locator('[data-testid="scanner-row-eth"]').first().click({ timeout: 20_000 }).catch((e) => { click = String(e).replace(/\s+/g, ' ').slice(0, 900); });
    const clicked = Date.now() - t0; while (Date.now() - t0 < 25_000 && !/^ETH/.test(await sym())) await page.waitForTimeout(50); const changed = Date.now() - t0;
    console.log(`[COINLIST392] ${width}: rows ${rows}; closed ${JSON.stringify(closed)}; open ${JSON.stringify(open)}; click ${clicked} ms (${click}); coin "${await sym()}" after ${changed} ms`);
    expect(await sym(), 'the coin changed after one click on its row').toMatch(/^ETH/);
  } finally { await ctx.close().catch(() => undefined); }
});
