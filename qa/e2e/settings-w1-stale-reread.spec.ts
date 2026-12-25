import { test, expect, type Page } from '@playwright/test';
import { AUTH_READY, AUTH_SKIP_REASON, signedInContext, gotoSignedIn } from './_auth';

/* W1 (navigation plan; launch gate): A SLOWER RE-READ OF THE ACCOUNT MUST NOT PUT AN OLD VALUE BACK ON SCREEN. components/SettingsProvider.tsx re-reads the account when the tab gets focus; a read that started before an edit answers with the old row,
 * and applied it showed the old value although the new one was saved. Here the re-read is HELD: the tab gets focus (the read starts and is kept), then Account size is edited and saved (200), then the old answer is released. The field must keep the
 * new value, and so must the account after a reload. Free fixture B on a runner build, dispatch-only; the original value is put back at the end. Nothing is read from or written to any other account. */
test.skip(!process.env.E2E_BASE_URL && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL or QA_SWEEP');
test.describe.configure({ retries: 0, timeout: 240_000 });

const field = (page: Page) => page.getByLabel('Account size', { exact: true }).first();
const settled = async (page: Page): Promise<string> => { await expect.poll(async () => field(page).inputValue(), { message: 'the field never received its saved value', timeout: 15_000, intervals: [250, 500, 1000] }).not.toBe(''); return field(page).inputValue(); };

test('W1: an old answer to a re-read that started before an edit does not put the old value back', async ({ browser }) => {
  test.skip(!AUTH_READY, AUTH_SKIP_REASON);
  const ctx = await signedInContext(browser, 'b'); const page = await ctx.newPage();
  let held: (() => void) | null = null; let holdNext = false; let heldSeen = 0; let patches = 0; let patchStatus: number[] = [];
  await page.route(/\/rest\/v1\/[a-z_]*user_settings/, async (route) => {
    if (route.request().method() !== 'GET' || !holdNext) return route.continue();
    holdNext = false; heldSeen++;
    const res = await route.fetch();   // the OLD row: read now, delivered later
    await new Promise<void>((resolve) => { held = resolve; });
    await route.fulfill({ response: res });
  });
  await page.route('**/api/settings', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    patches++; const res = await route.fetch(); patchStatus.push(res.status()); await route.fulfill({ response: res });
  });
  let original = '';
  try {
    await gotoSignedIn(page, '/settings');
    await expect(field(page), 'Account Size never rendered: this run measured nothing').toBeVisible({ timeout: 20_000 });
    original = await settled(page);
    const next = String((Number(original) || 10_000) + 333);
    holdNext = true; await page.evaluate(() => window.dispatchEvent(new Event('focus')));   // the tab gets focus: the re-read starts
    await expect.poll(() => heldSeen, { message: 'the re-read never started: the stale-answer case was not exercised', timeout: 15_000 }).toBe(1);
    await field(page).fill(next); await field(page).blur();   // the edit, while the old read is held
    await expect.poll(() => patchStatus.length, { message: 'the save never left', timeout: 20_000 }).toBeGreaterThanOrEqual(1);
    expect(patchStatus[0], 'the save was refused').toBe(200);
    await page.waitForTimeout(1500);
    const before = await field(page).inputValue();
    expect(held, 'CONTROL: the old read was not being held').not.toBeNull(); held!();   // the OLD answer arrives now
    await page.waitForTimeout(2500);
    const after = await field(page).inputValue();
    console.log(`[W1] original ${original}; edited to ${next}; field while the old read was held ${before}; after the old answer arrived ${after}; saves ${patches}`);
    expect(before, 'CONTROL: the field did not take the edit').toBe(next);
    expect(after, 'the old answer to the re-read put the old value back on screen (W1)').toBe(next);
    await page.reload({ waitUntil: 'domcontentloaded' }); await expect(field(page)).toBeVisible({ timeout: 20_000 });
    expect(await settled(page), 'the account does not keep the new value').toBe(next);
  } finally {
    if (held) (held as () => void)();
    await page.unroute(/\/rest\/v1\/[a-z_]*user_settings/).catch(() => {}); await page.unroute('**/api/settings').catch(() => {});
    try { if (original) { await field(page).fill(original); await field(page).blur(); await page.waitForTimeout(3500); } } catch { /* best effort */ }
    await ctx.close();
  }
});
