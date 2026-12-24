/* PIN: THE ARENA CHART TOOLBAR FITS ITS BOX AND NOTHING COVERS IT, 981 TO 1440 PX, SIGNED OUT, IN FIVE LANGUAGES (PM 2026-12-24: at 1280 the last icons of the toolbar were drawn over the Quick Research button).
 * One load per language (en, ko, zh, ru, ar), then the window is resized from 900 to 1600 px in steps of 10 with no reload, and at each width every child of the toolbar must be inside the toolbar's box and, for the
 * interactive ones, be what elementFromPoint returns at five points (see _toolbarFit.ts). The assertion covers 981-1440, the range the desktop layout owns; the printed line says at which widths between 900 and 1600
 * a fault was found, so the EXACT range is read from the log:   [TOOLBARFIT] <lang>: {faultRanges, first examples}
 * Signed out, nothing clicked, nothing written, no AI read: it may be dispatched at the live site (base_url=https://liquidity-hq.com), where it is the "is it broken for visitors" check.
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-chart-toolbar-fit -f base_url=https://liquidity-hq.com -f project=desktop
 * Free and Pro: arena-chart-toolbar-fit-signed-in.spec.ts (the fixtures exist only on the dev database). */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket } from './_fixtures';
import { sweep, widths, ranges } from './_toolbarFit';

test.describe.configure({ retries: 0 });

const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'];
const ALL = widths(900, 1600, 10);

for (const lang of LANGS) {
  test(`the chart toolbar fits its box and nothing covers it, 981-1440 px, ${lang}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(180_000);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    const page = await ctx.newPage();
    await installSyntheticSocket(page);
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('[data-arena-part="chart-controls"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      await page.waitForTimeout(5000);
      const docLang = await page.evaluate(() => document.documentElement.lang);
      const rows = await sweep(page, ALL, 800);
      const inRange = rows.filter((r) => r.w >= 981 && r.w <= 1440);
      const examples = rows.filter((r) => r.faults.length).slice(0, 3).map((r) => ({ w: r.w, kids: r.kids, f: r.faults.slice(0, 2) }));
      const DETAIL = [900, 940, 980, 990, 1080, 1170, 1200, 1280];
      for (const r of rows.filter((x) => DETAIL.includes(x.w))) console.log(`[TOOLBARFIT-PAIRS] ${lang} ${r.w}: ${JSON.stringify({ toolbar: r.tb, kids: r.kids, faults: r.faults.map((f) => ({ kind: f.kind, el: f.what, elBox: f.box, over: f.by })) })}`);
      console.log(`[TOOLBARFIT] ${lang}: ${JSON.stringify({ docLang, widthsRead: rows.length, toolbarPresentAt: rows.filter((r) => r.present).length, faultRanges900to1600: ranges(rows, 10), faultRanges981to1440: ranges(inRange, 10), examples })}`);
      expect(rows.filter((r) => r.present).length, 'the toolbar was not on the page').toBeGreaterThan(0);
      expect(inRange.filter((r) => r.faults.length).map((r) => `${r.w}: ${r.faults[0].kind} ${r.faults[0].what} ${r.faults[0].box} ${r.faults[0].by}`), `toolbar faults between 981 and 1440 px (${lang})`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
