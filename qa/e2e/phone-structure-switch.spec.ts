/* PM, 26 Dec: on the phone matrix (390 px) about 68 cells report "layer structure reads false on the chart, set to true". Is it the harness (setLayer pressing something that is not the phone's Structure switch) or does the phone's Structure switch really not work? Signed in as the Pro fixture, /arena at 390 x 844.
 *   M1 the harness's own way (setLayer 'structure'): where it pressed (toolbar or panel), the chart's layer flag and the structure marks afterwards
 *   M2 by hand: open the Layers list (.klc-layers-btn), press the item "Market structure", read the chart's layer flag and the structure marks; press it again (off)
 * The chart's own seam (window.__LHQ_QA_CHART__.get()) gives layers.structure and the overlays. Prints "[PHONESTR] ..." lines and attaches a picture per step. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, setLayer, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[PHONESTR] ${s}`);
type Snap = { layers: Record<string, boolean>; overlays: Array<{ name: string; groupId?: string | null }> };
const snap = (page: Page) => page.evaluate(() => (window as unknown as { __LHQ_QA_CHART__?: { get: () => unknown } }).__LHQ_QA_CHART__?.get() ?? null) as Promise<Snap | null>;
const names = (s: Snap | null) => { const c: Record<string, number> = {}; for (const o of s?.overlays ?? []) c[o.name] = (c[o.name] ?? 0) + 1; return c; };

test('phone Structure switch at 390: the harness way against pressing it by hand', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9_000);
    const s0 = await snap(page); say(`start: layers ${JSON.stringify(s0?.layers)}; overlays ${JSON.stringify(names(s0))}`);
    /* M1: the harness's way */
    const where = await setLayer(page, 'structure', true).catch((e) => `error: ${String(e).slice(0, 120)}`); await page.waitForTimeout(1_500); const s1 = await snap(page);
    say(`M1 setLayer('structure', true) pressed: ${where}; chart layers.structure = ${s1?.layers?.structure}; overlays ${JSON.stringify(names(s1))}`);
    const shot1 = await page.screenshot().catch(() => null); if (shot1) await test.info().attach('M1-harness', { body: shot1, contentType: 'image/png' });
    /* M2: by hand on a fresh load */
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await page.waitForTimeout(9_000);
    const layersBtn = page.locator('.klc-layers-btn').first(); await expect(layersBtn, 'the phone Layers button is there').toBeVisible({ timeout: 30_000 }); await layersBtn.click(); await page.waitForTimeout(800);
    const items = await page.evaluate(() => [...document.querySelectorAll('[role="menu"] *, .klc-phone-menu *, .klc-layers-menu *')].filter((e) => e.children.length === 0 && (e.textContent ?? '').trim()).map((e) => `${e.tagName.toLowerCase()}[${e.getAttribute('role') ?? ''}${e.getAttribute('aria-checked') != null ? ' checked=' + e.getAttribute('aria-checked') : ''}${e.getAttribute('aria-pressed') != null ? ' pressed=' + e.getAttribute('aria-pressed') : ''}] "${(e.textContent ?? '').trim().slice(0, 30)}"`).slice(0, 30));
    say(`M2 the open Layers list holds: ${items.join(' | ')}`);
    const item = page.getByText(/^\s*Market structure\s*$/i).first(); const itemCount = await page.getByText(/Market structure/i).count(); say(`M2 "Market structure" items found: ${itemCount}`);
    const row = item.locator('xpath=ancestor-or-self::*[self::button or @role="switch" or @role="menuitemcheckbox" or @role="menuitem" or self::label][1]'); const before = await row.getAttribute('aria-checked') ?? await row.getAttribute('aria-pressed');
    await item.click(); await page.waitForTimeout(1_500); const s2 = await snap(page); const after = await row.getAttribute('aria-checked').catch(() => null) ?? await row.getAttribute('aria-pressed').catch(() => null);
    say(`M2 pressed "Market structure": switch before ${before}, after ${after}; chart layers.structure = ${s2?.layers?.structure}; overlays ${JSON.stringify(names(s2))}`);
    const shot2 = await page.screenshot().catch(() => null); if (shot2) await test.info().attach('M2-by-hand-on', { body: shot2, contentType: 'image/png' });
    await page.waitForTimeout(500); if (!(await row.isVisible().catch(() => false))) { await layersBtn.click(); await page.waitForTimeout(600); }
    await item.click().catch(() => undefined); await page.waitForTimeout(1_500); const s3 = await snap(page); say(`M2 pressed again: chart layers.structure = ${s3?.layers?.structure}`);
    expect(s2?.layers?.structure, 'pressing "Market structure" in the phone Layers list did not turn the chart layer on').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
