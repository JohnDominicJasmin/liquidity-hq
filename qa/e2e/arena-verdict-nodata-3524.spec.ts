/* QA: PR #3524, "N/A" on the phone verdict row (owner 2026-12-24: every cell that says Unavailable shows N/A on the phone; it was "No data" for a failed read only). Signed in as the Pro account (A), the real Arena header at 320 / 360 / 390 / 430 px and at 1280.
 * What the browser can show that the unit pins (verdictNoData3524) cannot: that FIVE unavailable cells fit on ONE row of the real header, with the last right edge inside the window, and that the desktop still prints the full word.
 * The five cells are forced in the live DOM in one synchronous step (so React cannot re-render between the change and the measurement): text "Unavailable" in full, and `data-short` = the "N/A" word (ARENA_VERDICT_UNAVAILABLE_SHORT), exactly what
 * buildVerdictCells hands the row for five unavailable cells (failed or by design). The CONTROL is the same five cells with NO data-short (today's phone row): at 320 and 360 it must run past the right edge or wrap, or this measurement could not fail.
 *   V1 per width: one row (all five cells on the same line), the row 54 px, the last cell's right edge inside the window, no text cut, the page not wider than the window
 *   V1c control without data-short at 320 and 360: past the edge or on two rows (proves V1 can go red)
 *   V2 1280: the text is the full word "Unavailable" and is printed (font size above 0, no ::after content): "N/A" never replaces it on desktop
 * WHAT THIS CANNOT PROVE: a real failed read (the five reads are not blocked here); the unit pins run the real cell builder for that. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import EN from '../../lib/labelDefaults.en.json';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
const L = EN as Record<string, string>;
const UNAV = L.ARENA_VERDICT_UNAVAILABLE, NODATA = L.ARENA_VERDICT_UNAVAILABLE_SHORT;   /* "N/A" */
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

/* NO STRATEGY, MEASURED ON THE SECOND LOAD (PM, 2 Jan 2027, run 53301752011). With a strategy picked, or on the first visit of a browser with a stored session and
   no cached settings, the phone row keeps room for "Wait, last Buy <time>" (components/ArenaHeadFit.tsx, #3823 "kept for the visit"), so it is 70 to 86 px,
   not the 54 px this cell judges. Fixture A's strategy is whatever an earlier spec left (a strategy pick is a real save). So the account row is read with
   arena_strategy null, the page is opened once (it caches "no strategy") and then loaded again: that load paints with html[data-strat-none]. */
async function openWithNoStrategy(page: import('@playwright/test').Page) {
  await page.route(/\/rest\/v1\/lhq_(dev_)?user_settings\?/, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch(); const body = await res.json().catch(() => null);
    if (body == null) return route.fulfill({ response: res });
    const patch = (r: Record<string, unknown>) => ({ ...r, arena_strategy: null });
    return route.fulfill({ response: res, json: Array.isArray(body) ? body.map(patch) : patch(body as Record<string, unknown>) });
  });
  await gotoSignedIn(page, '/arena?coin=btc&tf=15m');
  await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 30_000 });
  const none = await page.evaluate(() => document.documentElement.hasAttribute('data-strat-none'));
  if (!none) throw new Error('premise: the second load did not paint with data-strat-none (the no-strategy settings were not cached)');
}

test.describe('#3524 five unavailable cells on the phone verdict row', () => {
  test.describe.configure({ timeout: 180_000 });
  test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewports'); });

  for (const [w, h] of WIDTHS) test(`V1 ${w} px: five "N/A" cells on ONE row, inside the window`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await openWithNoStrategy(page);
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
      expect(bad, `five unavailable cells at ${w} px`).toEqual([]);
      if (w <= 360) expect(without.rows > 1 || without.lastRight > w + 0.5, `V1c control: the old row at ${w} px must run past the edge or wrap (it measured ${JSON.stringify(without)}), else V1 cannot go red`).toBe(true);
    } finally { await ctx.close().catch(() => {}); }
  });

  for (const [w, h] of WIDTHS.filter(([x]) => x <= 390)) test(`V3 ${w} px: N/A beside Loading, Pro and Not run (a mixed row), one row, inside the window`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme: 'dark' });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
    const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    try {
      await openWithNoStrategy(page);
      await expect(page.locator('[data-arena-part="verdict-row"] [data-verdict="strategy"]')).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(4000);
      /* the mixed row: N/A (the short word), Loading, Pro, Not run yet, N/A */
      const words: Array<[string, string]> = [[UNAV, NODATA], [L.ARENA_VERDICT_LOADING ?? 'Loading', ''], ['Pro', ''], [L.ARENA_VERDICT_NOT_RUN ?? 'Not run yet', ''], [UNAV, NODATA]];
      const m = await page.evaluate((ws) => {
        const IDS = ['ai', 'confluence', 'ema', 'timeframes', 'strategy'];
        const row = document.querySelector('[data-arena-part="verdict-row"]') as HTMLElement;
        const cell = (id: string) => row.querySelector(`[data-verdict="${id}"]`) as HTMLElement;
        const txt = (id: string) => cell(id).querySelector('.arena-verdict-text') as HTMLElement;
        IDS.forEach((id, i) => { const e = txt(id); e.textContent = ws[i][0]; if (ws[i][1]) e.setAttribute('data-short', ws[i][1]); else e.removeAttribute('data-short'); });
        const rects = IDS.map((id) => cell(id).getBoundingClientRect());
        return { rows: [...new Set(rects.map((r) => Math.round(r.top / 3)))].length, lastRight: Math.round(Math.max(...rects.map((r) => r.right)) * 10) / 10, W: innerWidth, cut: IDS.filter((id) => txt(id).scrollWidth > txt(id).clientWidth + 1), pageW: document.documentElement.scrollWidth };
      }, words);
      console.log(`[NODATA3524] ${w}px mixed row: ${JSON.stringify(m)}`);
      const bad: string[] = [];
      if (m.rows !== 1) bad.push(`${m.rows} rows`);
      if (m.lastRight > w + 0.5) bad.push(`last cell ends at ${m.lastRight} in a ${w} window`);
      if (m.cut.length) bad.push(`text cut in ${m.cut.join(',')}`);
      if (m.pageW > w + 0.5) bad.push(`page ${m.pageW} wide`);
      expect(bad, `a mixed row at ${w} px`).toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });

  test('V2 1280 px: the desktop prints the full word, never "N/A"', async ({ browser }) => {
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
