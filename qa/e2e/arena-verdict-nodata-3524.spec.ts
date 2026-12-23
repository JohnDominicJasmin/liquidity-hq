/* QA: PR #3524, "No data" on the phone verdict row. Signed in as the Pro account (A), the real Arena header at 320 / 360 / 390 / 430 px and at 1280.
 * What the browser can show that the unit pins (verdictNoData3524) cannot: that FIVE failed cells fit on ONE row of the real header, with the last right edge inside the window, and that the desktop still prints the full word.
 * The five cells are forced in the live DOM in one synchronous step (so React cannot re-render between the change and the measurement): text "Unavailable" in full, and `data-short` = the "No data" word, exactly what
 * buildVerdictCells hands the row for five failed reads. The CONTROL is the same five cells with NO data-short (today's phone row): at 320 and 360 it must run past the right edge or wrap, or this measurement could not fail.
 *   V1 per width: one row (all five cells on the same line), the row 54 px, the last cell's right edge inside the window, no text cut, the page not wider than the window
 *   V1c control without data-short at 320 and 360: past the edge or on two rows (proves V1 can go red)
 *   V2 1280: the text is the full word "Unavailable" and is printed (font size above 0, no ::after content): "No data" never replaces it on desktop
 * WHAT THIS CANNOT PROVE: a real failed read (the five reads are not blocked here); the unit pins run the real cell builder for that. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import EN from '../../lib/labelDefaults.en.json';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
const L = EN as Record<string, string>;
const UNAV = L.ARENA_VERDICT_UNAVAILABLE, NODATA = L.ARENA_SCANNER_UNAVAILABLE_NARROW;
const WIDTHS: Array<[number, number]> = [[320, 640], [360, 780], [390, 844], [430, 932]];

type Measure = { rows: number; rowH: number; lastRight: number; W: number; cut: string[]; pageW: number; texts: string[] };
async function measure(page: import('@playwright/test').Page, withShort: boolean): Promise<Measure> {
  return page.evaluate(({ unav, nodata, withShort }) => {
    const IDS = ['ai', 'confluence', 'ema', 'timeframes', 'strategy'];
    const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement;
    const cell = (id: string) => row.querySelector(`[data-verdict="${id}"]`) as HTMLElement;
    const txt = (id: string) => cell(id).querySelector('.arena-verdict-text') as HTMLElement;
    for (const id of IDS) { const e = txt(id); e.textContent = unav; if (withShort) e.setAttribute('data-short', nodata); else e.removeAttribute('data-short'); }
    const rects = IDS.map((id) => cell(id).getBoundingClientRect());
    const tops = [...new Set(rects.map((r) => Math.round(r.top / 3)))];
    const cut = IDS.filter((id) => txt(id).scrollWidth > txt(id).clientWidth + 1);
    return { rows: tops.length, rowH: Math.round(row.getBoundingClientRect().height * 10) / 10, lastRight: Math.round(Math.max(...rects.map((r) => r.right)) * 10) / 10, W: innerWidth, cut, pageW: document.documentElement.scrollWidth, texts: IDS.map((id) => txt(id).textContent ?? '') };
  }, { unav: UNAV, nodata: NODATA, withShort });
}

test.describe('#3524 five failed cells on the phone verdict row', () => {
  test.describe.configure({ timeout: 180_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [w, h] of WIDTHS) test(`V1 ${w} px: five "No data" cells on ONE row, inside the window`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
      await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(4000);
      const withShort = await measure(page, true);
      const without = await measure(page, false);
      console.log(`[NODATA3524] ${w}px with "${NODATA}": ${JSON.stringify(withShort)}`);
      console.log(`[NODATA3524] ${w}px control without data-short: ${JSON.stringify(without)}`);
      const bad: string[] = [];
      if (withShort.rows !== 1) bad.push(`${withShort.rows} rows`);
      if (withShort.rowH > 54.5) bad.push(`row ${withShort.rowH} px high`);
      if (withShort.lastRight > w + 0.5) bad.push(`last cell ends at ${withShort.lastRight} in a ${w} window`);
      if (withShort.cut.length) bad.push(`text cut in ${withShort.cut.join(',')}`);
      if (withShort.pageW > w + 0.5) bad.push(`page ${withShort.pageW} wide in a ${w} window`);
      expect(bad, `five failed cells at ${w} px`).toEqual([]);
      if (w <= 360) expect(without.rows > 1 || without.lastRight > w + 0.5, `V1c control: the old row at ${w} px must run past the edge or wrap (it measured ${JSON.stringify(without)}), else V1 cannot go red`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('V2 1280 px: the desktop prints the full word, never "No data"', async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
      await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(3000);
      await measure(page, true);
      const shown = await page.evaluate(() => [...document.querySelectorAll('[data-arena-part="verdict-row"] .arena-verdict-text')].map((e) => ({ text: e.textContent, size: getComputedStyle(e).fontSize, after: getComputedStyle(e, '::after').content })));
      console.log(`[NODATA3524] 1280px: ${JSON.stringify(shown)}`);
      expect(shown).toHaveLength(5);
      for (const s of shown) { expect(s.text).toBe(UNAV); expect(parseFloat(s.size), 'the full word is hidden on desktop').toBeGreaterThan(0); expect(['none', 'normal', '""'], `a ::after word is printed on desktop: ${s.after}`).toContain(s.after); }
    } finally { await ctx.close().catch(() => {}); }
  });
});
