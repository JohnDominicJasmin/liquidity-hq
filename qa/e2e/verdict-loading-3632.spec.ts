/* #3632: on a phone, a verdict that is still loading shows "..." instead of the word, so the verdict row stays one line and nothing under it jumps. SAME DATA on dev and on the PR head: the candle reads the verdicts wait for (/api/market/klines*) are HELD for 12 s so the row is seen while it loads, then released.
 * 390 x 844, dark, in Russian and in English, signed in as the Pro fixture on the runner's local stack (nothing is sent to a real service):
 *   V1 the verdict row is one line while it loads (its height is the same as after the load)     V2 the chart below it does not move when the verdicts land (its top is the same before and after)     V3 the row's cells while loading show the short mark (data-short) in every cell
 * Prints "[V3632] ..." lines with the measured heights and tops; two pictures per language (loading, loaded) go into the run's report. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
const say = (s: string) => console.log(`[V3632] ${s}`);
const bad: string[] = [];
const check = (cell: string, ok: boolean, what: string) => { say(`${cell}: ${ok ? 'PASS' : 'FAIL'} ${what}`); if (!ok) bad.push(`${cell}: ${what}`); };
const r1 = (n: number) => Math.round(n * 10) / 10;

for (const lang of ['ru', 'en'] as const) {
  test(`${lang}: the verdict row on a 390 phone while it loads and after`, async ({ browser }) => {
    /* English is measured signed in (Pro fixture); Russian SIGNED OUT with the stored language and the language cookie (a signed-in account's saved language would override it), and the page is served the words the migrations ship for Russian (the local label table has none) */
    const ctx = lang === 'en' ? await signedInContext(browser, 'a', { viewport: { width: 390, height: 844 }, theme: 'dark', hasTouch: true, isMobile: true } as never) : await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', hasTouch: true, isMobile: true });
    await ctx.addInitScript((l) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); } catch { /* private */ } }, lang);
    const base = test.info().project.use.baseURL; if (base && lang !== 'en') await ctx.addCookies([{ name: 'lhq_lang', value: lang, url: base }]);
    const page: Page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
    if (lang !== 'en') await serveShippedWords(page, lang);
    let release: () => void = () => {}; const gate = new Promise<void>((res) => { release = res; });
    await page.route(/\/api\/market\/klines/, async (r) => { await Promise.race([gate, new Promise((res) => setTimeout(res, 60_000))]); await r.fallback(); });
    const row = page.locator('[data-arena-part="verdict-row"]').first(); const chart = page.locator('[data-arena-part="chart"]').first();
    const m = async () => ({ h: (await row.boundingBox())?.height ?? -1, chartTop: (await chart.boundingBox())?.y ?? -1, text: (await row.innerText().catch(() => '')).replace(/\s+/g, ' ').trim(), short: await row.evaluate((el) => [...el.querySelectorAll('[data-short]')].map((c) => (c as HTMLElement).dataset.short ?? '').join('|')).catch(() => '') });
    const shot = async (name: string) => { const b = await page.screenshot({ clip: { x: 0, y: 0, width: 390, height: 520 } }).catch(() => null); if (b) await test.info().attach(name, { body: b, contentType: 'image/png' }); };
    try {
      if (lang === 'en') await gotoSignedIn(page, '/arena?coin=btc&tf=1h'); else await page.goto('/arena?coin=btc&tf=1h', { waitUntil: 'domcontentloaded' }); await expect(row, 'the verdict row did not render').toBeVisible({ timeout: 60_000 }); await page.waitForTimeout(3000);
      const a = await m(); say(`${lang} LOADING: row ${r1(a.h)} px high, chart top ${r1(a.chartTop)}, text ${JSON.stringify(a.text.slice(0, 110))}`); await shot(`verdict-${lang}-loading`);
      release(); await page.waitForTimeout(15_000);
      const b = await m(); say(`${lang} LOADED: row ${r1(b.h)} px high, chart top ${r1(b.chartTop)}, text ${JSON.stringify(b.text.slice(0, 110))}`); await shot(`verdict-${lang}-loaded`);
      check(`V1 ${lang}`, Math.abs(a.h - b.h) < 2, `the row is ${r1(a.h)} px high while loading and ${r1(b.h)} px after the load`);
      check(`V2 ${lang}`, Math.abs(a.chartTop - b.chartTop) < 2, `the chart's top is ${r1(a.chartTop)} while loading and ${r1(b.chartTop)} after`);
      /* the word stays in the element for screen readers (font-size 0), so the check reads the short form the phone row shows: a mark in every loading cell */
      const loadingCells = (a.text.match(/Загрузка|Loading/g) ?? []).length; const marks = a.short.split('|').filter((x) => x === '…').length; check(`V3 ${lang}`, loadingCells === 0 ? marks > 0 : marks >= loadingCells, `the row shows a mark in each loading cell: ${marks} marks for ${loadingCells} loading words in the row text (the word stays in the element for screen readers)`);
    } finally { release(); await ctx.close().catch(() => {}); }
    expect(bad, 'the verdict row while loading').toEqual([]);
  });
}
