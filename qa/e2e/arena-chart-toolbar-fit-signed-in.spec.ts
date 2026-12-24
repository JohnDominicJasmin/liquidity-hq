/* PIN: THE SAME CHART-TOOLBAR CHECK AS arena-chart-toolbar-fit.spec.ts, SIGNED IN AS FREE (fixture B) AND PRO (fixture A), 981 TO 1920 PX IN STEPS OF 20, IN FIVE LANGUAGES.
 * Runner build with the local database (the fixtures exist only there). One load per identity and language, the window resized with no reload; the assertion is the same: every child of the toolbar inside the toolbar's box,
 * and each button the topmost thing at five points. A signed-in page has more in its header and a different Arena body, so this is not implied by the signed-out run.
 * Line:   [TOOLBARFIT-IN] <who> <lang>: {...}     (the language comes from localStorage; the printed docLang says whether the account's own setting overrode it) */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket, installLiqRows } from './_fixtures';
import { sweep, widths, ranges } from './_toolbarFit';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });

const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'];
const WS = widths(981, 1920, 20);

for (const who of ['a', 'b'] as const) for (const lang of LANGS) {
  test(`the chart toolbar fits its box and nothing covers it, ${who === 'a' ? 'Pro' : 'Free'}, ${lang}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(180_000);
    const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 800 }, theme: 'dark' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); await installLiqRows(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
      await page.locator('[data-arena-part="chart-controls"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForTimeout(5000);
      const docLang = await page.evaluate(() => document.documentElement.lang);
      const rows = await sweep(page, WS, 800);
      const examples = rows.filter((r) => r.faults.length).slice(0, 3).map((r) => ({ w: r.w, kids: r.kids, f: r.faults.slice(0, 2) }));
      console.log(`[TOOLBARFIT-IN] ${who === 'a' ? 'Pro' : 'Free'} ${lang}: ${JSON.stringify({ docLang, widthsRead: rows.length, faultRanges: ranges(rows, 20), examples })}`);
      expect(rows.filter((r) => r.present).length, 'the toolbar was not on the page').toBeGreaterThan(0);
      expect(rows.find((r) => r.w === 1281 || r.w === 1301)?.hasLiq ?? rows[rows.length - 1].hasLiq, 'the Liq button is not in the toolbar: the check would not cover it').toBe(true);
      expect(rows.filter((r) => r.faults.length).map((r) => `${r.w}: ${r.faults[0].kind} ${r.faults[0].what} ${r.faults[0].box} ${r.faults[0].by}`), `toolbar faults from 981 px up (${who === 'a' ? 'Pro' : 'Free'}, ${lang})`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
