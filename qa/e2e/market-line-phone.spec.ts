/* PM, 26 Dec, measurement 4: the small market line under the Arena header (components/CoinMarketSnapshot.tsx, [data-testid="market-strip"]: VWAP, Open Interest, Funding) at 390 and 412 px: is it ONE row or two, and how far does the chart move?
 * English with BTC at a 6-digit price and a two-digit open interest change: the live DOM values are set in one synchronous step (VWAP "$123,456.78" with "▼ -12.34% vs VWAP", Open Interest "+12.34%"), the same way the #3524 verdict spec forces its words; Russian once per width with the values the page has (normal values). For each: the strip's row count (distinct tops of its items), its height, its right edge against the window, and the chart's top edge (data-arena-part="chart") before and after, so "how far the chart moves" is a number. Prints "[MLINE] ..." lines. Signed in as the Pro fixture; local stack only; dispatch-only. */
import { test, expect } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';
import { serveShippedWords, answerAccountLanguage } from './_shippedLabels';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name === 'mobile', 'sets its own viewport'); });
const say = (s: string) => console.log(`[MLINE] ${s}`);
type M = { rows: number; h: number; right: number; W: number; chartTop: number; pageW: number; items: string[]; hidden: string[] };

for (const [lang, forced] of [['en', true], ['ru', false]] as const) for (const W of [390, 412] as const) test(`market line at ${W} px (${lang}${forced ? ', 6-digit price, two-digit OI change' : ', normal values'})`, async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: 844 }, theme: 'dark' });
  await ctx.addInitScript((lg) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', lg); } catch { /* private */ } }, lang);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page); if (lang !== 'en') { await serveShippedWords(page, lang); await answerAccountLanguage(page, lang); }
  const measure = () => page.evaluate(() => {
    const strip = document.querySelector('[data-testid="market-strip"]') as HTMLElement | null; const chart = document.querySelector('[data-arena-part="chart"]') as HTMLElement | null; if (!strip) return null;
    const items = [...strip.querySelectorAll('.cms-strip-item')] as HTMLElement[]; const shown = items.filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0); const rects = shown.map((e) => e.getBoundingClientRect());
    return { rows: new Set(rects.map((r) => Math.round(r.top / 4))).size, h: Math.round(strip.getBoundingClientRect().height * 10) / 10, right: Math.round(Math.max(...rects.map((r) => r.right)) * 10) / 10, W: innerWidth, chartTop: Math.round((chart?.getBoundingClientRect().top ?? -1) * 10) / 10, pageW: document.documentElement.scrollWidth, items: shown.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()), hidden: items.filter((e) => !shown.includes(e)).map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()) };
  });
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=15m'); await expect(page.locator('[data-testid="market-strip"]')).toBeVisible({ timeout: 30_000 }); await page.waitForTimeout(6_000);
    const before = (await measure()) as M; say(`${lang} ${W}: AS DRAWN: ${before.rows} row(s), ${before.h} px, right edge ${before.right} of ${before.W}, chart top ${before.chartTop}, page ${before.pageW} wide; items ${JSON.stringify(before.items)}${before.hidden.length ? '; hidden ' + JSON.stringify(before.hidden) : ''}`);
    let after = before;
    if (forced) {
      await page.evaluate(() => { const strip = document.querySelector('[data-testid="market-strip"]') as HTMLElement; const items = [...strip.querySelectorAll('.cms-strip-item')] as HTMLElement[]; const vals = (e: HTMLElement) => [...e.querySelectorAll('.cms-strip-val')] as HTMLElement[]; const subs = (e: HTMLElement) => [...e.querySelectorAll('.cms-strip-sub')] as HTMLElement[];
        if (items[0]) { const v = vals(items[0])[0]; if (v) v.textContent = '$123,456.78'; const s = subs(items[0])[0]; if (s) s.textContent = '▼ -12.34% vs VWAP'; }
        if (items[1]) { const v = vals(items[1])[0]; if (v) v.textContent = '+12.34%'; }
        if (items[2]) { const v = vals(items[2])[0]; if (v) v.textContent = '-0.0123%'; } });
      await page.waitForTimeout(300); after = (await measure()) as M; say(`${lang} ${W}: FORCED (6-digit price, OI +12.34%): ${after.rows} row(s), ${after.h} px, right edge ${after.right} of ${after.W}, chart top ${after.chartTop} (moved ${(after.chartTop - before.chartTop).toFixed(1)} px), page ${after.pageW} wide; items ${JSON.stringify(after.items)}`);
    }
    const shot = await page.locator('[data-testid="market-strip"]').first().screenshot().catch(() => null); if (shot) await test.info().attach(`market-line-${lang}-${W}`, { body: shot, contentType: 'image/png' });
    expect(after.pageW, 'the page is wider than the window').toBeLessThanOrEqual(W + 0.5); expect(after.right, 'the line runs past the right edge').toBeLessThanOrEqual(W + 0.5);
    say(`${lang} ${W}: RESULT ${after.rows === 1 ? 'ONE ROW' : after.rows + ' ROWS'}; the chart moves ${(after.chartTop - before.chartTop).toFixed(1)} px against the line as drawn`);
  } finally { await ctx.close().catch(() => {}); }
});
