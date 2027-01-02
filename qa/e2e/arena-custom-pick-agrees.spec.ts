/* THE STRATEGY ROW, THE PANEL AND THE TOP STRIP NAME THE SAME PICK (PM, 2 Jan 2027, a fault found on live): with nothing picked, pressing "Custom" in the Arena strategy row underlines Custom, but the panel still says "Let the read choose" and the top strip stays "Auto".
 * Wanted: the row, the Strategy panel (its menu and its note), the top strip's Strategy cell and, on a phone, the same row and the Strategy tab always name ONE pick.
 *   K1 start: nothing picked, "Let the read choose" pressed: row = Auto, strip = "Auto", panel menu = "Let the read choose" (CONTROL: the start is what the test says it is, printed)
 *   K2 press Custom with nothing picked and no indicator ticked (the fault): row = Custom, strip = "Custom", panel menu = "Custom" and its note is the Custom note
 *   K3 press "Let the read choose" again: all three say Auto       K4 pick EMA ribbon, then press Custom: all three say Custom (the strip cannot say Custom unless an indicator is ticked: printed)
 * The words are read from the page (row: the pressed button; strip: the Strategy cell; panel: the selected option of the strategy menu and the note under it) and compared with the label texts of the product. Desktop 1280 and phone 390. Local stack, dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, pickStrategy, openStrategyPanel, activeStrategy, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own window'); });

const AUTO_WORD = 'Let the read choose', CUSTOM_WORD = 'Custom', STRIP_AUTO = 'Auto', STRIP_CUSTOM = 'Custom', NOTE_CUSTOM = /^Custom: only the indicators you tick are used/;
type Read = { row: string | null; strip: string; menu: string; note: string };
async function readPlaces(page: Page, phone: boolean): Promise<Read> {
  const row = await activeStrategy(page);
  const strip = ((await page.locator('[data-verdict="strategy"] .arena-verdict-text').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  await openStrategyPanel(page); await page.waitForTimeout(800);
  const menu = await page.locator('[data-testid="strategy-set-select"]').first().evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.textContent ?? '').catch(() => '(no menu)');
  const note = ((await page.locator('[data-testid="strategy-no-pick-note"]').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
  if (phone) { const tabs = await page.locator('[data-testid="arena-tabs"] [data-arena-tab]').evaluateAll((els) => els.map((e) => e.getAttribute('data-arena-tab'))); const other = tabs.find((t) => t && t !== 'strategy'); if (other) { await page.locator(`[data-testid="arena-tabs"] [data-arena-tab="${other}"]`).first().click(); await page.waitForTimeout(500); } }
  return { row, strip, menu: menu.trim(), note };
}
for (const vp of [{ w: 1280, h: 900, tag: 'desktop 1280', phone: false }, { w: 390, h: 844, tag: 'phone 390', phone: true }]) test(`K. ${vp.tag}: row, panel and top strip name the same pick`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: vp.w, height: vp.h }, theme: 'dark', ...(vp.phone ? { context: { hasTouch: true, isMobile: true } } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); const bad: string[] = [];
  const say = (c: string, r: Read, want: { row: string; strip: string; menu: string; note?: RegExp }) => {
    const ok = r.row === want.row && r.strip === want.strip && r.menu === want.menu && (!want.note || want.note.test(r.note)); console.log(`[K] ${vp.tag} ${c}: ${ok ? 'PASS' : 'FAIL'} row ${JSON.stringify(r.row)}, strip ${JSON.stringify(r.strip)}, panel menu ${JSON.stringify(r.menu)}, panel note ${JSON.stringify(r.note.slice(0, 70))}; wanted row ${want.row}, strip ${want.strip}, menu ${want.menu}${want.note ? ', the Custom note' : ''}`);
    if (!ok) bad.push(`${c}: row ${r.row}, strip ${r.strip}, menu ${r.menu}, note ${r.note.slice(0, 50)}`);
  };
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); await page.waitForTimeout(9000); await pickStrategy(page, 'auto'); await page.waitForTimeout(2500);
    const k1 = await readPlaces(page, vp.phone); say('K1 start (CONTROL)', k1, { row: 'auto', strip: STRIP_AUTO, menu: AUTO_WORD }); expect(k1.row, 'CONTROL: the start is Auto').toBe('auto');
    await pickStrategy(page, 'custom'); await page.waitForTimeout(2500); say('K2 Custom pressed with nothing picked', await readPlaces(page, vp.phone), { row: 'custom', strip: STRIP_CUSTOM, menu: CUSTOM_WORD, note: NOTE_CUSTOM });
    await pickStrategy(page, 'auto'); await page.waitForTimeout(2500); say('K3 back to Let the read choose', await readPlaces(page, vp.phone), { row: 'auto', strip: STRIP_AUTO, menu: AUTO_WORD });
    await pickStrategy(page, 'ema_stack'); await page.waitForTimeout(3500); await pickStrategy(page, 'custom'); await page.waitForTimeout(2500); say('K4 EMA ribbon, then Custom', await readPlaces(page, vp.phone), { row: 'custom', strip: STRIP_CUSTOM, menu: CUSTOM_WORD });
  } finally { await ctx.close().catch(() => undefined); }
  expect(bad, 'the row, the panel and the top strip name different picks:\n' + bad.join('\n')).toEqual([]);
});
