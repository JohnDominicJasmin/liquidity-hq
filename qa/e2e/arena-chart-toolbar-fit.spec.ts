/* PIN: THE ARENA CHART TOOLBAR FITS ITS BOX, NO TWO BUTTONS OVERLAP, NOTHING COVERS IT, NO BUTTON PAST THE CHART'S RIGHT EDGE: 981 TO 1920 PX, SIGNED OUT, IN FIVE LANGUAGES, WITH THE RUNNER'S FONT AND WITH A WIDER ONE
 * (PM 2026-12-24: on the live site the toolbar's own buttons were drawn over each other, 990-1170 px in English, up to 1300 in Russian; Dev's Windows pictures show the last icons over Quick Research at 1280 in English).
 * One load per language (en, ko, zh, ru, ar) and font mode, then the window is resized from 900 to 1920 px in steps of 10 with no reload, and at each width every child of the toolbar is read (see _toolbarFit.ts):
 *   outside        a child's box is not inside the toolbar's box
 *   covered        a button is not the topmost thing at its middle and its four inner corners, where the covering element's OWN box holds the point (its invisible 44 px tap zone reaching into the row above is counted as a note: tapZone)
 *   overlap        two buttons overlap by more than 2 px each way
 *   beyond-chart   a button's right edge is past the chart's box
 *   tf-missing, tf-clipped, tf-scrolls   a timeframe from 1m to 1M is missing, lies outside the box the visitor can see, or sits in a box that scrolls (a button scrolled out of sight)
 * "wide" mode adds a wider font (DejaVu Sans, Verdana) and letter spacing, as a stand-in for Windows text being about one step wider than the runner's; the printed font and the first toolbar button's width (at 1280)
 * show whether it applied: compare the two modes of the same language.
 * The assertion covers 981 and up, where the desktop layout owns the toolbar; widths 900-980 (phone layout) are printed, not asserted.
 *   [TOOLBARFIT] <lang> <mode>: {faultRanges900to1920, faultRanges981up, examples}     and per width [TOOLBARFIT-PAIRS] lines for 900, 940, 980, 990, 1080, 1170, 1200, 1280
 * Signed out, nothing clicked, nothing written, no AI read: it may be dispatched at the live site (base_url=https://liquidity-hq.com).
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=arena-chart-toolbar-fit -f base_url=https://liquidity-hq.com -f project=desktop
 * Free and Pro: arena-chart-toolbar-fit-signed-in.spec.ts (the fixtures exist only on the dev database). */
import { test, expect } from '@playwright/test';
import { installSyntheticSocket, installLiqRows } from './_fixtures';
import { sweep, widths, ranges, WIDE_FONT_CSS } from './_toolbarFit';

test.describe.configure({ retries: 0 });

const LANGS = ['en', 'ko', 'zh', 'ru', 'ar'];
const ALL = widths(900, 1920, 10);
const DETAIL = [900, 940, 980, 990, 1080, 1170, 1200, 1280];

for (const mode of ['runner-font', 'wide-font'] as const) for (const lang of LANGS) {
  test(`the chart toolbar has no overlap and fits, 981-1920 px, ${lang}, ${mode}`, async ({ browser }, ti) => {
    test.skip(ti.project.name === 'mobile', 'sets its own viewports');
    test.setTimeout(240_000);
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'dark' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', l as string); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, lang);
    const page = await ctx.newPage();
    await installSyntheticSocket(page);
    /* the Liq button is one of the toolbar's widest and the local database has no liquidation rows: stand in for them on a runner build (the live site has its own) */
    if (!process.env.E2E_BASE_URL) await installLiqRows(page);
    try {
      await page.goto('/arena?coin=btc&tf=15m', { waitUntil: 'domcontentloaded', timeout: 90_000 });
      await page.locator('[data-arena-part="chart-controls"]').first().waitFor({ state: 'visible', timeout: 60_000 });
      if (mode === 'wide-font') await page.addStyleTag({ content: WIDE_FONT_CSS });
      await page.waitForTimeout(5000);
      await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(300);
      const font = await page.evaluate(() => { const b = document.querySelector('[data-arena-part="chart-controls"] button'); return b ? { family: getComputedStyle(b).fontFamily.slice(0, 50), firstButtonW: Math.round(b.getBoundingClientRect().width) } : null; });
      const docLang = await page.evaluate(() => document.documentElement.lang);
      const rows = await sweep(page, ALL, 800);
      const up = rows.filter((r) => r.w >= 981);
      const examples = rows.filter((r) => r.faults.length).slice(0, 3).map((r) => ({ w: r.w, kids: r.kids, f: r.faults.slice(0, 2) }));
      console.log(`[TOOLBARFIT] ${lang} ${mode}: ${JSON.stringify({ docLang, font, liqButtonAt1280: (rows.find((r) => r.w === 1280) ?? { hasLiq: null }).hasLiq, widthsRead: rows.length, toolbarPresentAt: rows.filter((r) => r.present).length, faultRanges900to1920: ranges(rows, 10), faultRanges981up: ranges(up, 10), examples })}`);
      for (const r of rows.filter((x) => DETAIL.includes(x.w))) console.log(`[TOOLBARFIT-PAIRS] ${lang} ${mode} ${r.w}: ${JSON.stringify({ toolbar: r.tb, kids: r.kids, faults: r.faults.map((f) => ({ kind: f.kind, el: f.what, elBox: f.box, over: f.by })) })}`);
      expect(rows.filter((r) => r.present).length, 'the toolbar was not on the page').toBeGreaterThan(0);
      /* the Liq button's label differs by language (zh is not matched by name), so the presence is asserted for the other four and printed for all */
      if (lang !== 'zh') expect(rows.find((r) => r.w === 1280)?.hasLiq, 'the Liq button is not in the toolbar: the check would not cover it').toBe(true);
      expect(up.filter((r) => r.faults.length).map((r) => `${r.w}: ${r.faults[0].kind} ${r.faults[0].what} ${r.faults[0].box} ${r.faults[0].by}`), `toolbar faults from 981 px up (${lang}, ${mode})`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
