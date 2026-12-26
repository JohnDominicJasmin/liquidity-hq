/* #3639 (row 210): the News page's All tab shows every story the page has, and "Stories loaded" counts that same list. SAME DATA on dev and on the PR head: the page's own feed (/api/news/recent) is answered by this spec with a fixed list: market-moving stories (ticker alerts), war and politics stories (the page's "War & Geo" stories),
 * and one headline that is both (an alert carries it, so it must not appear twice). Times are relative to now so nothing is older than the page's own windows.
 *   A1 the cards in All, in order, are exactly: every alert plus every war/politics story no alert carries, newest first (the expected list is computed here from the fixture, not read from the page)
 *   A2 "Stories loaded: N" says the number of cards in All
 *   A3 every story of the Top stories tab (apart from whale transfers) is also in All
 * Prints "[NEWS3639] ..." lines; the pictures (desktop 1280 and 390 wide, dark and light) go into the run's report. Local stack only; dispatch-only. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';
import { installSyntheticSocket } from './_fixtures';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 600_000 });
const say = (s: string) => console.log(`[NEWS3639] ${s}`);
const init = () => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } };
/* minutes ago, headline, severity (null = geo keyword only) */
const FIX: Array<[number, string, string | null]> = [
  [4, 'Bitcoin ETF inflows turn positive for the third day in a row', 'purple'],
  [9, 'Ceasefire talks resume after overnight missile strikes on the capital', null],
  [16, 'SEC files a lawsuit against an offshore exchange over listed tokens', 'red'],
  [23, 'Sanctions on Russia widen as NATO leaders meet on Ukraine support', null],
  [31, 'Trump tariff ruling by a federal court moves markets', 'amber'],   // both an alert (court) and a war/politics story (trump, tariff): carried by the alert
  [44, 'Iran nuclear talks stall as the deadline for a deal passes', null],
  [58, 'Exchange halted withdrawals after a hack, funds frozen', 'red'],
  [75, 'Hamas and Israel agree a short truce, mediators say', null],
];
const rows = () => FIX.map(([min, headline, severity], i) => ({ dedup_key: `qa-3639-${i}`, headline, source: 'QA wire', published_at: new Date(Date.now() - min * 60_000).toISOString(), severity, cat: 'news', link: null, image: null }));
const MARKET = /(etf|sec\b|lawsuit|exchange|hack|halted|withdrawals|court|ruling|regulation)/i;   // the ticker's market words that this fixture uses (lib/classify.ts MARKET_KW)
const GEO = /(ceasefire|missile|sanctions|nato|ukraine|russia|iran|nuclear|hamas|israel|trump|tariff|truce)/i;

async function open(browser: import('@playwright/test').Browser, W: number, H: number, theme: 'dark' | 'light') {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: W, height: H }, theme, hasTouch: W < 800, isMobile: W < 800 } as never); await ctx.addInitScript(init);
  const page = await ctx.newPage(); await installPaidAiFence(page); await installSyntheticSocket(page);
  await page.route(/\/api\/news\/recent/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), stale: false, readAt: new Date().toISOString() }) }));
  await gotoSignedIn(page, '/news'); await page.waitForTimeout(6000);
  return { ctx, page };
}
const cardsOf = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.nfeed > *')].map((el) => (el as HTMLElement).innerText.replace(/\s+/g, ' ').trim().slice(0, 140)));
const clickTab = async (page: Page, re: RegExp) => { await page.locator('button.ntab-btn').filter({ hasText: re }).first().click(); await page.waitForTimeout(1200); };

for (const [W, H, theme] of [[1280, 900, 'dark'], [1280, 900, 'light'], [390, 844, 'dark'], [390, 844, 'light']] as const) {
  test(`All tab ${W}x${H} ${theme}: every story, newest first, counted`, async ({ browser }) => {
    const { ctx, page } = await open(browser, W, H, theme);
    try {
      await clickTab(page, /^All\b/i); const cards = await cardsOf(page);
      const fix = FIX.map(([min, headline, sev]) => ({ min, headline, sev })); const alerts = fix.filter((f) => MARKET.test(f.headline)); const geo = fix.filter((f) => GEO.test(f.headline) && !alerts.some((a) => a.headline.slice(0, 50) === f.headline.slice(0, 50)));
      const expected = [...alerts, ...geo].sort((a, b) => a.min - b.min).map((f) => f.headline);
      const found = expected.map((h) => cards.findIndex((c) => c.includes(h.slice(0, 40)))); const order = found.every((x, i) => x >= 0 && (i === 0 || x > found[i - 1]));
      say(`${W}x${H} ${theme}: All shows ${cards.length} cards; expected ${expected.length} stories; positions ${JSON.stringify(found)}`);
      const counter = await page.locator('body').innerText().then((t) => /(\d+)\s+stories loaded|stories loaded[^0-9]{0,6}(\d+)/i.exec(t)); const shown = counter ? Number(counter[1] ?? counter[2]) : null;
      say(`${W}x${H} ${theme}: "Stories loaded" says ${shown}`);
      const shot = await page.screenshot({ fullPage: true }).catch(() => null); if (shot) await test.info().attach(`news-all-${W}x${H}-${theme}`, { body: shot, contentType: 'image/png' });
      expect(order, `A1: every expected story is in All, newest first: ${JSON.stringify(found)}`).toBe(true);
      expect(found.length, 'A1 CONTROL').toBe(expected.length); expect(cards.length, 'A1: no story twice and nothing else in the list').toBe(expected.length);
      expect(shown, 'A2: "Stories loaded" counts the list All shows').toBe(expected.length);
      await clickTab(page, /top stories|for you|catalyst/i); const top = (await cardsOf(page)).join(' | ');
      const missing = geo.filter((g) => top.includes(g.headline.slice(0, 40)) && !cards.some((c) => c.includes(g.headline.slice(0, 40)))).map((g) => g.headline.slice(0, 50)); say(`${W}x${H} ${theme}: stories in Top stories but not in All: ${JSON.stringify(missing)}`);
      expect(missing, 'A3: every Top stories story is also in All').toEqual([]);
    } finally { await ctx.close().catch(() => {}); }
  });
}
