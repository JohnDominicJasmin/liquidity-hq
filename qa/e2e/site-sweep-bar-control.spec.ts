import { test, expect } from '@playwright/test';
import { SWEEP_ON, SWEEP_SKIP_REASON, setOrigin, visitor, measure } from './_sweep';

/* CONTROL FOR THE SWEEP'S "BOTTOM BAR COVERS THE END OF THE PAGE" CHECK (PM, 25 Dec). The check must be able to fail: on phone pages the content reserves room above the bottom bar; with that reserved room taken away the last text, link or button lies under the bar, and the same measure must then report it.
 * Signed out, 390 wide, dark. For every page: the measure as shipped (must be 4 px or less), then with all bottom padding and margin set to 0 (must be MORE than 4 px on at least one page, else the check cannot see the fault). */
test.skip(!SWEEP_ON, SWEEP_SKIP_REASON);
test.describe.configure({ retries: 0 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own windows'); });

test('SWEEP control: with the reserved room above the bottom bar taken away, the bar-cover check fires', async ({ browser, baseURL }) => {
  test.setTimeout(10 * 60_000); setOrigin(baseURL);
  const ctx = await visitor(browser, { w: 390, h: 844, theme: 'dark' }); const page = await ctx.newPage();
  const rows: string[] = []; let fired = 0; let clean = 0;
  try {
    for (const path of ['/about', '/faq', '/help', '/terms', '/learn', '/changelog']) {
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(8_000);
      const normal = (await measure(page, 'en')).coveredBy;
      await page.addStyleTag({ content: '* { padding-bottom: 0 !important; margin-bottom: 0 !important; }' }); await page.waitForTimeout(600);
      const stripped = (await measure(page, 'en')).coveredBy;
      rows.push(`${path}: as shipped ${normal} px, reserved room removed ${stripped} px`); if (normal <= 4) clean++; if (stripped > 4) fired++;
    }
  } finally { await ctx.close().catch(() => {}); }
  console.log(`[SWEEP control] ${rows.join(' ; ')}; as shipped within 4 px on ${clean} of ${rows.length}; fires with the room removed on ${fired}`);
  expect(clean, 'the check reports a cover on pages as shipped: the measure is too wide').toBe(rows.length);
  expect(fired, 'the check did not fire on any page with the reserved room removed: it cannot see the fault').toBeGreaterThan(0);
});
