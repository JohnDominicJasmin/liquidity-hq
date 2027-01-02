/* ROW 389 (owner, 2 Jan 2027, live): on /news the "Top stories" tab says 2 and shows 10 cards (the count left out the war and politics stories). THE CELL: every tab that carries a number (.ntab-btn with .ntab-count) is opened; the number equals the count of cards (article.ncard-grid) the tab shows once the feed has loaded. READ ONLY (GET page, tab clicks only). Signed out, 1280 and 390, English. It proves no unit test. Red on today's live (2 against 10 on Top stories); judged green on a build with the row 389 fix. */
import { test, expect } from '@playwright/test';
test.skip(!process.env.E2E_BASE_URL && !/Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? ''), 'hosted or local-database run');
test.describe.configure({ retries: 0, timeout: 300_000, mode: 'serial' });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[NEWS389] ${s}`);
const BASE = () => String(test.info().project.use.baseURL ?? process.env.E2E_BASE_URL ?? 'http://localhost:3000');
const problems: string[] = []; const table: string[] = [];
/* STAND-IN STORIES (PM, 2 Jan 2027: the test sites have none): /api/news/recent answers 22 made stories, crypto and market stories in red, amber and purple, war and politics stories with no severity, one of them two days old, so that more than 10 cards stand in Top stories. The page's own rules (ticker eligibility, the geo picker, the 12 h window, TOP_MARKET_MAX, the whale cap) decide what each tab counts and shows. The route is the browser's own fetch: nothing is written anywhere. */
const NOW = Date.now(); const mk = (i: number, head: string, severity: string | null, minsAgo: number) => ({ dedup_key: `qa389-${i}`, headline: head, source: 'QA stand-in', published_at: new Date(NOW - minsAgo * 60_000).toISOString(), severity, cat: severity ? 'crypto' : 'geo', link: null, image: null });
const ROWS = [
  mk(1, 'Bitcoin ETF outflows top $1 billion as the Fed rate decision nears', 'red', 5), mk(2, 'Ethereum liquidations pass $400 million as BTC drops below support', 'red', 12), mk(3, 'SEC delays the spot Ethereum ETF decision again', 'red', 25),
  mk(4, 'US CPI comes in hotter than expected, Treasury yields jump', 'amber', 35), mk(5, 'Bitcoin funding turns negative across major exchanges', 'amber', 48), mk(6, 'Solana network outage ends after two hours, SOL recovers', 'amber', 62),
  mk(7, 'Bitcoin miners sell 3,000 BTC as hashrate hits a new high', 'purple', 75), mk(8, 'Coinbase lists a new token, shares of COIN rise', 'purple', 88), mk(9, 'Binance reports record open interest in Bitcoin futures', 'purple', 101), mk(10, 'XRP jumps after a court ruling on the SEC case', 'purple', 114),
  mk(11, 'Ethereum staking inflows reach a monthly high', 'purple', 130), mk(12, 'Tether mints another $1 billion USDT', 'purple', 150),
  mk(13, 'Russia launches missile strikes on Ukrainian energy sites, oil prices rise', null, 20), mk(14, 'Iran and Israel exchange fire as sanctions talks collapse', null, 55), mk(15, 'US announces new tariffs on Chinese imports, markets fall', null, 95),
  mk(16, 'NATO leaders warn of escalation after a drone attack near the border', null, 130), mk(17, 'China holds military drills near Taiwan as the war of words grows', null, 200), mk(18, 'Strait of Hormuz tension lifts crude oil prices', null, 260),
  mk(19, 'Ceasefire talks stall as sanctions on Russia are extended', null, 330), mk(20, 'Middle East conflict widens as missiles hit a port city', null, 400), mk(21, 'Election result in a major economy shakes currency markets', null, 500),
  mk(22, 'Bitcoin dips as an old headline from two days ago', 'purple', 2 * 24 * 60),
];
for (const width of [1280, 390]) test(`N. /news ${width}: every tab's number equals the cards it shows`, async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: BASE(), viewport: { width, height: width < 500 ? 844 : 900 }, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage();
  await page.route(/\/api\/news\/recent/, async (route) => { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: ROWS, stale: false, readAt: Date.now() }) }); });
  try {
    const r = await page.goto('/news', { waitUntil: 'domcontentloaded', timeout: 60_000 }); if ((r?.status() ?? 0) !== 200) { problems.push(`${width}: /news answered HTTP ${r?.status()}`); return; }
    await page.locator('.ntab-btn').first().waitFor({ state: 'attached', timeout: 40_000 }); await page.waitForTimeout(15_000);
    const n = await page.locator('.ntab-btn').count(); let numbered = 0;
    for (let i = 0; i < n; i++) {
      const btn = page.locator('.ntab-btn').nth(i); const name = ((await btn.evaluate((e) => (e.firstChild?.textContent ?? '').trim())).trim()) || `tab ${i + 1}`;
      const badge = await btn.locator('.ntab-count').count() ? Number((await btn.locator('.ntab-count').first().innerText()).replace(/\D/g, '')) : null;
      await btn.click({ timeout: 8000 }).catch(() => undefined); await page.waitForTimeout(2500);
      const cards = await page.locator('article.ncard-grid').count();
      table.push(`${width} ${name}: number ${badge ?? '(none)'}, cards shown ${cards}`);
      if (badge != null) { numbered++; if (badge !== cards) problems.push(`${width} "${name}": the tab says ${badge} and shows ${cards} card(s)`); }
    }
    if (n === 0) problems.push(`${width}: no tabs on /news`); if (numbered === 0) problems.push(`${width}: NO tab carried a number and no card was shown (nothing to compare): the cell proves nothing on a build with no stories; run it where real stories are (the qa site after the promotion)`);   /* PM, 2 Jan 2027: a cell that compared nothing must fail, not pass */
  } finally { await ctx.close().catch(() => undefined); }
});
test('RESULT NEWS389', async () => { say('TABLE:\n' + table.join('\n')); const u = [...new Set(problems)]; say(`problems: ${JSON.stringify(u)}`); expect(u, u.join('\n')).toEqual([]); });
