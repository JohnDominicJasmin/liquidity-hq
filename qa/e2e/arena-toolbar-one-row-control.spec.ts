/* CONTROL for the one-row rule of arena-phone-layout P4 and P12 (_oneRow.ts): on the real phone toolbar at 390 the rule holds, and when the toolbar is made to wrap (flex-wrap and a narrow width injected on the page) the same rule goes RED.
 * A rule that cannot fail proves nothing. Pro fixture A, dark. Dispatch-only (QA_SWEEP), project desktop. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { expectOneRow } from './_oneRow';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!process.env.QA_SWEEP, 'dispatch-only: set a matrix_* input on local-db-e2e.yml');
test('one-row rule: green on the real toolbar at 390, red when the toolbar wraps', async ({ browser }, ti) => {
  test.skip(ti.project.name !== 'desktop', 'sets its own viewport');
  test.setTimeout(180_000);
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 900 }, theme: 'dark' });
  try {
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
    const bar = page.locator('[data-arena-part="chart-controls"]').first(); await expect(bar).toBeVisible({ timeout: 60_000 });
    await expectOneRow(bar, 'control, real toolbar');
    await bar.evaluate((e) => { const h = e as HTMLElement; h.style.flexWrap = 'wrap'; h.style.width = '150px'; h.style.height = 'auto'; });
    await page.waitForTimeout(300);
    const h = await bar.evaluate((e) => Math.round(e.getBoundingClientRect().height)); console.log(`[ONEROW] wrapped toolbar is ${h} px high`);
    let red = false; try { await expectOneRow(bar, 'control, wrapped toolbar'); } catch (e) { red = true; console.log(`[ONEROW] rule went red: ${String(e).split('\n').find((l) => /band|px high/.test(l))?.slice(0, 160)}`); }
    expect(red, 'the one-row rule stayed GREEN on a toolbar made to wrap: it cannot fail').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
