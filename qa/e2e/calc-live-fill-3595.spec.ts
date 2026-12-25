import { test, expect, type Browser, type Page } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';

/* #3595 R4 (V13, PM's browser cell): THE CALCULATORS TAKE THE COIN'S LIVE PRICE, AND NEVER SHOW ANOTHER COIN'S.
 *   A  BTC filled in PnL, then the Position Sizer tab, then LEAVE the page and come back (the calculators were closed), the coin is changed to ETH, PnL opened again: the entry box shows ETH's price (the price a fresh load for ETH shows, within 2 percent), not BTC's
 *   B  the Position Sizer keeps an entry that came with its address (`/calc?coin=eth&entry=55000`): the live price does not overwrite it
 * Runner build, signed out (the calculators are public), the runner's synthetic ticker for the live prices. Dispatch-only. */
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

async function fresh(browser: Browser, w: number, h: number) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installSyntheticSocket(page);
  return { ctx, page };
}
const tab = (page: Page, name: RegExp) => page.locator('button.ps-preset').filter({ hasText: name }).first();
/** what the page shows, when a control is missing */
const diag = async (page: Page, what: string) => { const btns = await page.locator('button').evaluateAll((els) => els.slice(0, 24).map((e) => (e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 24))).catch(() => []); console.log(`[CALC] DIAG ${what}: url ${page.url()} buttons: ${btns.join(' | ')}`); };
const entryBox = (page: Page) => page.getByLabel(/^entry price$/i).first();
async function filled(page: Page, what: string): Promise<number> {
  const box = entryBox(page); await expect(box, `${what}: no entry box`).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => Number(await box.inputValue()), { message: `${what}: the entry box never got a live price`, timeout: 40_000 }).toBeGreaterThan(0);
  return Number(await box.inputValue());
}
async function pickCoin(page: Page, label: RegExp) { await page.locator('.ps-coin-trigger').first().click(); await page.locator('.ps-coin-opt').filter({ hasText: label }).first().click(); await page.waitForTimeout(800); }

for (const [w, h] of [[1280, 900], [390, 844]] as const) {
  test(`R4 ${w}: BTC filled in PnL, Sizer tab, leave, come back, ETH, PnL: ETH's price`, async ({ browser }) => {
    const ref = await fresh(browser, w, h);
    let ethRef = 0; try { await ref.page.goto('/calc?coin=eth', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await ref.page.waitForTimeout(6000); await diag(ref.page, 'fresh ETH'); await tab(ref.page, /^PnL$/).click({ timeout: 20_000 }); ethRef = await filled(ref.page, 'fresh ETH'); } finally { await ref.ctx.close().catch(() => {}); }
    const { ctx, page } = await fresh(browser, w, h);
    try {
      await page.goto('/calc?coin=btc', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await tab(page, /^PnL$/).click(); const btc = await filled(page, 'BTC in PnL');
      await tab(page, /Position Sizer/i).click(); await page.waitForTimeout(1500);
      await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(1500);   // the calculators are closed
      await page.goBack({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(3000);
      await pickCoin(page, /^ETH$|Ethereum/i);
      await tab(page, /^PnL$/).click(); await page.waitForTimeout(3500);
      const got = Number(await entryBox(page).inputValue());
      const ok = got > 0 && Math.abs(got - ethRef) / ethRef < 0.02 && Math.abs(got - btc) / btc > 0.5;
      console.log(`[CALC] R4 ${w}: BTC filled ${btc}; after leaving, coming back and picking ETH the PnL entry is ${got}; a fresh ETH load shows ${ethRef}: ${ok ? 'PASS' : 'FAIL'}`);
      expect(got, `PnL still holds ${got}: BTC's ${btc} or nothing, ETH's price is about ${ethRef}`).toBeGreaterThan(0);
      expect(Math.abs(got - ethRef) / ethRef, `the PnL entry ${got} is not ETH's price ${ethRef}`).toBeLessThan(0.02);
    } finally { await ctx.close().catch(() => {}); }
  });

  test(`R3 ${w}: the Position Sizer keeps an entry that came with its address`, async ({ browser }) => {
    const { ctx, page } = await fresh(browser, w, h);
    try {
      await page.goto('/calc?coin=eth&entry=55000', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await tab(page, /Position Sizer/i).click(); await page.waitForTimeout(8000);
      const v = await entryBox(page).inputValue();
      console.log(`[CALC] R3 ${w}: the Sizer entry after 8 s with a live ETH price is "${v}"`);
      expect(v, 'the live price overwrote the entry that came with the address').toBe('55000');
    } finally { await ctx.close().catch(() => {}); }
  });
}
