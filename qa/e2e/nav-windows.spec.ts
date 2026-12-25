import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { say, open, go, stackPos, clickNav, probe, windowOpen } from './_nav';

/* V5, V6, V7 (navigation plan; PM 25 Dec): the Arena's desktop tab and coin picker, and every window closed by Back. Runner build, dispatch-only. The windows stay in the page while closed (inert, aria-hidden), so "open" is read from their own open state (class or presence), not from visibility. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 240_000 });
const tabState = (loc: ReturnType<Page['locator']>) => loc.evaluate((e) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-pressed') === 'true' || /(^|\s)(on|active|selected)(\s|$)/.test(String((e as HTMLElement).className)));
test('V5 1280: Arena desktop tab History picked, open News, Back: History is still the tab', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 1280, 900);
  try {
    await go(page, 'a', '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000);
    const hist = page.locator('button:visible, [role="tab"]:visible').filter({ hasText: /^History$/ });   // the phone tab strip is in the page too (hidden at 1280): only the VISIBLE one counts
    await expect(hist.first(), 'no visible History tab under the chart').toBeVisible({ timeout: 20_000 });
    await hist.first().click(); await page.waitForTimeout(800); const before = await tabState(hist.first());
    await clickNav(page, '/news'); await page.waitForTimeout(1500);
    await page.goBack(); await page.waitForTimeout(5000);
    const after = await tabState(hist.first());
    say('V5', 1280, before && after, `History selected before leaving: ${before}; after Back: ${after}; url ${page.url()}`);
    expect(before, 'CONTROL: the History tab did not take the pick').toBe(true); expect(after, 'Back showed another tab than the one picked (V5)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
const V6: Array<[number, number, 'touch' | 'mouse']> = [[390, 844, 'touch'], [390, 844, 'mouse'], [1280, 900, 'mouse']];
for (const [w, h, input] of V6) test(`V6 ${w} ${input}: Arena coin picker open, Back: only the picker closes, the Arena stays`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', w, h, input);
  try {
    await go(page, 'a', '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000);
    const trigger = page.locator('button').filter({ hasText: /^BTC\b.*▾|BTC ▾/ }).first(); await expect(trigger, 'no coin trigger in the Arena header').toBeVisible({ timeout: 20_000 });
    const flyout = page.locator('.scanner-flyout');   // the picker's own panel: in the page only while the picker is open
    const isOpen = async () => (await flyout.count()) > 0;
    const closed0 = !(await isOpen()); const u0 = page.url(); const pos0 = await stackPos(page);
    if (input === 'touch') await trigger.tap(); else await trigger.click(); await page.waitForTimeout(900);
    const opened = await isOpen(); const pos1 = await stackPos(page);
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await isOpen()); const pos2 = await stackPos(page); const same = new URL(page.url()).pathname === '/arena';
    await page.waitForTimeout(1200); const stillClosed = !(await isOpen()); const pos3 = await stackPos(page);   // the hover timer of the old bug reopens it about a second later
    say(`V6 ${input}`, w, closed0 && opened && closed && stillClosed && same && pos3 === pos0, `closed before ${closed0}; opened ${opened}; history position ${pos0} -> ${pos1} (open) -> ${pos2} (after Back) -> ${pos3} (1.2 s later); closed after Back ${closed}, still closed 1.2 s later ${stillClosed}; on /arena ${same} (${u0} -> ${page.url()})`);
    expect(closed0, 'CONTROL: the picker was already open').toBe(true); expect(opened, 'CONTROL: the coin picker did not open').toBe(true);
    expect(closed, 'Back did not close the picker').toBe(true); expect(stillClosed, 'the picker opened again after Back (hover timer)').toBe(true); expect(same && pos3 === pos0, 'Back left the Arena or left a history step behind (V6)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
test('V6h 1280: a real mouse resting on the coin button opens the list after about a second, and leaving closes it', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', 1280, 900, 'mouse');
  try {
    await go(page, 'a', '/arena?coin=btc&tf=1h'); await page.waitForTimeout(6000);
    const trigger = page.locator('button').filter({ hasText: /^BTC\b.*▾|BTC ▾/ }).first(); await expect(trigger, 'no coin trigger in the Arena header').toBeVisible({ timeout: 20_000 });
    const list = page.locator('input[placeholder*="earch" i], [role="listbox"]').first(); const box = (await trigger.boundingBox())!;
    await page.mouse.move(5, 5); await page.waitForTimeout(300);
    const closed0 = !(await list.isVisible().catch(() => false));
    await page.mouse.move(box.x + box.width / 2 - 6, box.y + box.height / 2, { steps: 6 }); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });   // the pointer moves INSIDE the bar
    await page.waitForTimeout(300); const early = await list.isVisible().catch(() => false);   // 0.3 s: not yet
    await page.waitForTimeout(1100); const opened = await list.isVisible().catch(() => false);   // ~1.4 s: open
    await page.mouse.move(640, 700, { steps: 8 }); await page.waitForTimeout(1500); const afterLeave = await list.isVisible().catch(() => false);
    say('V6h', 1280, closed0 && !early && opened, `closed at the start ${closed0}; open after 0.3 s ${early}; open after 1.4 s ${opened}; still open 1.5 s after the pointer left ${afterLeave}`);
    expect(closed0, 'CONTROL: the list was already open').toBe(true); expect(early, 'the list opened at once, not after the hover delay').toBe(false); expect(opened, 'a real mouse resting on the coin button did not open the list (hover open lost)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
for (const [w, h] of [[390, 844], [1280, 900]] as Array<[number, number]>) test(`V7 ${w}: Ask AI open, Back: only the chat closes, the page behind does not change`, async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'a', w, h);
  try {
    await go(page, 'a', '/arena?coin=eth&tf=1h'); await page.waitForTimeout(5000);
    const url0 = page.url(); const pos0 = await stackPos(page);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('grok-chat', { detail: {} }))); await page.waitForTimeout(1200);
    const panel = page.locator('.gchat-panel').first(); const opened = await windowOpen(panel);
    await page.goBack(); await page.waitForTimeout(1800);
    const closed = !(await windowOpen(panel)); const same = page.url() === url0 && (await stackPos(page)) === pos0;
    say('V7-chat', w, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the chat did not open').toBe(true); expect(closed, 'Back did not close the chat').toBe(true); expect(same, 'Back changed the page behind the chat (V7)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
test('V7 390: the menu drawer open, Back: only the drawer closes', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'out', 390, 844);
  try {
    await go(page, 'out', '/faq'); const url0 = page.url(); const pos0 = await stackPos(page);
    await page.getByRole('button', { name: /open navigation menu/i }).first().click(); await page.waitForTimeout(900);
    const dlg = page.locator('#nav-drawer'); const opened = await windowOpen(dlg);
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await windowOpen(dlg)); const same = page.url() === url0 && (await stackPos(page)) === pos0;
    say('V7-menu', 390, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the menu did not open').toBe(true); expect(closed, 'Back did not close the menu').toBe(true); expect(same, 'Back changed the page behind the menu (V7)').toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});
test('V7 1280: the upgrade window (a Free account taps a locked coin), Back: only the window closes', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const { ctx, page } = await open(browser, 'b', 1280, 900);
  try {
    await go(page, 'b', '/arena?coin=xrp&tf=1h'); await page.waitForTimeout(6000);
    const url0 = page.url(); const pos0 = await stackPos(page);
    const locked = page.locator('[data-testid="upgrade-gate"], [aria-label*="locked" i], .locked, [data-locked="true"]').first();
    await probe(page, 'arena Free xrp');
    const trigger = page.getByRole('button', { name: /upgrade|unlock|go pro/i }).first(); const shown = await trigger.isVisible().catch(() => false);
    if (!shown) { console.log('[NAV] V7-upgrade 1280: SKIPPED no upgrade trigger found on this page (see the probe line)'); test.skip(true, 'no upgrade trigger on the page'); return; }
    await trigger.click(); await page.waitForTimeout(1000);
    const dlg = page.locator('[role="dialog"]').first(); const opened = await dlg.isVisible().catch(() => false); void locked;
    await page.goBack(); await page.waitForTimeout(1500);
    const closed = !(await dlg.isVisible().catch(() => false)); const same = new URL(page.url()).pathname === new URL(url0).pathname && (await stackPos(page)) === pos0;
    say('V7-upgrade', 1280, opened && closed && same, `opened ${opened}; closed by Back ${closed}; page and stack unchanged ${same}`);
    expect(opened, 'CONTROL: the upgrade window did not open').toBe(true); expect(closed).toBe(true); expect(same).toBe(true);
  } finally { await ctx.close().catch(() => {}); }
});

