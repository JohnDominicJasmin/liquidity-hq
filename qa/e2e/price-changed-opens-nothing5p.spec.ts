/* OPEN CHECK 5 (box c8065303561 N1): a price that differs at the checkout opens nothing. Runner build, Free fixture account B signed in, /upgrade, nothing paid, no payment page is opened. The checkout answer (/api/checkout/plan) is the real one, with the price raised by one dollar while the switch is on.
 *   C1 CONTROL: with the answer unchanged, pressing the buy button opens the checkout panel (so a closed panel later means the refusal, not a broken page); the panel is closed again
 *   N1 switch on (price +1): press: NO panel opens; the alert UPGRADE_OFFER_PRICE_CHANGED shows the new price; the price list is read again (/api/pricing asked at least once more); the page is not stuck (button enabled)
 *   N2 switch off, press again: the panel opens
 * Prints "[PRICE5] ..." lines. Visible text only. Dispatch-only. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 240_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[PRICE5] ${s}`);

for (const [w, h, theme] of [[1280, 900, 'dark'], [390, 844, 'light']] as const) test(`P5 ${w} ${theme}: a changed price at the checkout opens nothing, then opens after the second press`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: h }, theme });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  let bump = false; const answers: string[] = []; let pricingReads = 0;
  page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/pricing') pricingReads++; });
  await page.route((u) => u.pathname === '/api/checkout/plan', async (r) => {
    const resp = await r.fetch(); const status = resp.status(); const txt = await resp.text();
    if (!bump || status !== 200) { answers.push(`${status} as it is: ${txt.slice(0, 120)}`); return r.fulfill({ response: resp, body: txt }); }
    const j = JSON.parse(txt) as { usd: number }; const changed = { ...j, usd: j.usd + 1 }; answers.push(`200 raised to ${changed.usd}`);
    return r.fulfill({ response: resp, contentType: 'application/json', body: JSON.stringify(changed) });
  });
  try {
    await gotoSignedIn(page, '/upgrade'); const buy = page.getByTestId('upgrade-buy'); await expect(buy).toBeVisible({ timeout: 40_000 }); await page.waitForTimeout(4000);
    const label = (await buy.innerText()).replace(/\s+/g, ' ').trim(); say(`${w} ${theme}: button "${label}"`);
    const panel = page.getByTestId('checkout-method-panel');
    /* C1 */
    await buy.click(); await page.waitForTimeout(4000);
    const c1 = await panel.isVisible().catch(() => false); say(`C1 control, answer unchanged: panel visible ${c1}; answers: ${answers.join(' | ')}`);
    if (c1) { await page.getByTestId('checkout-method-close').click(); await page.waitForTimeout(800); }
    test.skip(!c1, 'the checkout cannot open on this build even with the answer unchanged (no plan link set here): the cell has no premise');
    /* N1 */
    bump = true; const before = pricingReads; await buy.click(); await page.waitForTimeout(5000);
    const alertTexts = await page.locator('[role="alert"], [role="status"], .uo-alert').allInnerTexts(); const shownAlert = alertTexts.map((t) => t.replace(/\s+/g, ' ').trim()).filter((t) => /price is now/i.test(t));
    const n1Panel = await panel.isVisible().catch(() => false); const enabled = await buy.isEnabled();
    say(`N1 price +1: panel visible ${n1Panel}; alert: ${JSON.stringify(shownAlert)}; /api/pricing reads since the press: ${pricingReads - before}; button enabled ${enabled}; answers: ${answers.slice(-1)[0]}`);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: h } }).catch(() => null); if (shot) await test.info().attach(`price5-${w}-${theme}`, { body: shot, contentType: 'image/png' });
    expect(n1Panel, 'no panel opens on a changed price').toBe(false);
    expect(shownAlert.length, 'the price-changed alert shows').toBeGreaterThan(0);
    expect(shownAlert[0], 'it names the new price').toMatch(/\$\s?\d/);
    expect(pricingReads - before, 'the price list is read again').toBeGreaterThanOrEqual(1);
    expect(enabled, 'the button is usable again').toBe(true);
    /* N2 */
    bump = false; await buy.click(); await page.waitForTimeout(4000);
    const n2 = await panel.isVisible().catch(() => false); say(`N2 price as it is, second press: panel visible ${n2}`);
    expect(n2, 'the second press opens the checkout').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
