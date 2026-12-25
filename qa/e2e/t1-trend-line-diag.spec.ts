import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

/* ROW 145 (T1) TREND LINE: WHY DID chart-batch9 T1 straightLine END WITH 0 LINES ON a7d3a6c11? Draws the Trend line in three ways and prints, after each step, the overlay's points and the draw button's state; then picks the tool again and counts. Reads only; the first way is chart-batch9's own. */
test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
type Ov = { id: string; name: string; groupId: string | null; points: Array<{ timestamp?: number; value?: number }> };
const snap = (page: Page) => page.evaluate(() => ((window as unknown as { __LHQ_QA_CHART__?: { get: () => { overlays: unknown[] } } }).__LHQ_QA_CHART__?.get().overlays ?? [])) as Promise<Ov[]>;
const lines = async (page: Page) => (await snap(page)).filter((o) => o.groupId === 'user_drawing' && o.name === 'straightLine');
const btnState = (page: Page) => page.locator('.klc-draw-btn').first().evaluate((e) => `class="${(e as HTMLElement).className}" aria-expanded=${e.getAttribute('aria-expanded')}`);
async function pick(page: Page) { await page.locator('.klc-draw-btn').first().click(); await page.locator('.klc-draw-item', { hasText: /Trend/i }).first().click(); await page.waitForTimeout(300); }

for (const way of ['A two clicks (chart-batch9)', 'B click, move in steps, click, move away', 'C press-drag-release']) test(`T1 diag trend line ${way}`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 1000 }, theme: 'dark' }); await ctx.addInitScript(init); const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9000); const b = (await page.locator('.klc-canvas').first().boundingBox())!; const P = (fx: number, fy: number) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });
    await pick(page); const a = P(0.35, 0.30), c = P(0.50, 0.36);
    if (way.startsWith('A')) { await page.mouse.move(a.x, a.y); await page.mouse.click(a.x, a.y); await page.mouse.move(c.x, c.y); await page.mouse.click(c.x, c.y); }
    else if (way.startsWith('B')) { await page.mouse.move(a.x, a.y); await page.mouse.click(a.x, a.y); await page.mouse.move(a.x + 20, a.y + 5, { steps: 6 }); await page.mouse.move(c.x, c.y, { steps: 10 }); await page.mouse.click(c.x, c.y); await page.mouse.move(b.x + 40, b.y + 40, { steps: 5 }); }
    else { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(c.x, c.y, { steps: 10 }); await page.mouse.up(); await page.mouse.move(b.x + 40, b.y + 40, { steps: 5 }); }
    await page.waitForTimeout(600); const first = await lines(page);
    console.log(`[T1D] ${way}: after drawing: ${first.length} line(s), points ${JSON.stringify(first.map((o) => o.points.length))}, draw button ${await btnState(page)}`);
    await pick(page); const afterPick = await lines(page);
    console.log(`[T1D] ${way}: right after picking the tool again: ${afterPick.length} line(s), draw button ${await btnState(page)}`);
    expect(first.length, 'CONTROL: the first line was not drawn').toBe(1);
  } finally { await ctx.close().catch(() => {}); }
});
