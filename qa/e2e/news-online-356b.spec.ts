/* ROW 356 (#3789): after a failed news read, the feed reads again AT ONCE when the browser is back online, one such read at a time. Runner build, signed out, stand-in news answers, nothing written.
 *   A   the news read is refused until the failed line and its "Try again" button show; then the connection is cut and restored (the page gets the `online` event) and the read is answered: the headline is on the page within 8 s, with NO click, the failed line is gone
 *       and the loader does not come back
 *   B   no earlier failure (the read was answered): cutting and restoring the connection makes NO extra read
 * Visible text only. Prints "[NEWS356] ..." lines. Red on the release (A: nothing until the 5-minute read), green on the PR head. */
import { test, expect } from '@playwright/test';

test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'sets its own window'); });
const say = (s: string) => console.log(`[NEWS356] ${s}`);
const HEADLINE = 'Bitcoin jumps after Fed rate decision, QA row 356';
const rows = () => [{ dedup_key: 'qa-356-0', headline: HEADLINE, source: 'CoinDesk', published_at: new Date(Date.now() - 2 * 60_000).toISOString(), severity: 'amber', cat: 'crypto', link: null, image: null }];

async function setup(browser: import('@playwright/test').Browser, baseURL: string | undefined, w: number, h: number, theme: 'dark' | 'light') {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, baseURL: baseURL ?? undefined });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme]);
  const page = await ctx.newPage();
  const state = { failing: true, recent: [] as number[], direct: [] as number[] };
  await page.route((u) => u.pathname === '/api/news/recent', (r) => {
    state.recent.push(Date.now());
    return state.failing ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'down' }) })
      : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ rows: rows(), readAt: new Date().toISOString(), stale: false }) });
  });
  await page.route((u) => u.href.includes('/rest/v1/') && /news\b/i.test(u.pathname), (r) => {
    state.direct.push(Date.now());
    return state.failing ? r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'down' }) })
      : r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(rows()) });
  });
  return { ctx, page, state };
}
const visibleText = (page: import('@playwright/test').Page) => page.evaluate(() => {
  const vis = (el: Element) => { const r = (el as HTMLElement).getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  if (!document.body) return ''; const out: string[] = []; const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) { const p = n.parentElement; const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim(); if (p && t && vis(p)) out.push(t); }
  return out.join(' | ');
});

for (const [w, h, theme] of [[1280, 900, 'dark'], [390, 844, 'light']] as const) test(`A ${w} ${theme}: after a failed read, back online reads at once, no click`, async ({ browser, baseURL }) => {
  const { ctx, page, state } = await setup(browser, baseURL, w, h, theme);
  try {
    await page.goto('/news', { waitUntil: 'commit' });
    await page.getByTestId('news-feed-retry').first().waitFor({ state: 'visible', timeout: 70_000 });   /* the provider asks again twice by itself (4 s, 12 s) before the failed line shows */
    const before = await visibleText(page); say(`A ${w} ${theme}: failed line shown: ${/Couldn.t load the news feed/i.test(before)}; reads so far: route ${state.recent.length}, direct ${state.direct.length}`);
    const shotFailed = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: w < 500 ? 640 : 720 } }).catch(() => null); if (shotFailed) await test.info().attach(`news-356-failed-${w}-${theme}`, { body: shotFailed, contentType: 'image/png' });
    expect(/Couldn.t load the news feed/i.test(before), 'the failed line shows before the connection comes back').toBe(true);
    /* the connection is cut and restored; from now on the read is answered. No click. */
    state.failing = false; const readsBefore = state.recent.length;
    await ctx.setOffline(true); await page.waitForTimeout(400); const t0 = Date.now(); await ctx.setOffline(false);
    let seenAt: number | null = null; let loaderBack = false;
    for (let i = 0; i < 80 && seenAt === null; i++) {
      const t = await visibleText(page); if (t.includes(HEADLINE)) { seenAt = Date.now() - t0; break; }
      if (/Loading feeds|Loading news/i.test(t) && !/Couldn.t load the news feed/i.test(t)) loaderBack = true;
      await page.waitForTimeout(100);
    }
    const after = await visibleText(page);
    say(`A ${w} ${theme}: headline on the page after ${seenAt === null ? 'NEVER (8 s)' : seenAt + ' ms'}; reads after the restore: route ${state.recent.length - readsBefore}; failed line still there: ${/Couldn.t load the news feed/i.test(after)}; loader text came back: ${loaderBack}`);
    const shot = await page.screenshot({ clip: { x: 0, y: 0, width: w, height: w < 500 ? 640 : 720 } }).catch(() => null); if (shot) await test.info().attach(`news-356-back-${w}-${theme}`, { body: shot, contentType: 'image/png' });
    expect(seenAt, 'the headline is on the page within 8 s of the connection coming back, without a click').not.toBeNull();
    expect(state.recent.length - readsBefore, 'one read (not a stream of them)').toBeLessThanOrEqual(2);
    expect(/Couldn.t load the news feed/i.test(after), 'the failed line is gone').toBe(false); expect(loaderBack, 'the loader does not come back').toBe(false);
  } finally { await ctx.close().catch(() => {}); }
});

test('B: no earlier failure, cutting and restoring the connection makes no extra read', async ({ browser, baseURL }) => {
  const { ctx, page, state } = await setup(browser, baseURL, 1280, 900, 'dark'); state.failing = false;
  try {
    await page.goto('/news', { waitUntil: 'commit' });
    await expect.poll(() => visibleText(page).then((t) => t.includes(HEADLINE)), { timeout: 40_000 }).toBe(true);
    await page.waitForTimeout(3_000); const n0 = state.recent.length + state.direct.length;
    await ctx.setOffline(true); await page.waitForTimeout(400); await ctx.setOffline(false); await page.waitForTimeout(6_000);
    const n1 = state.recent.length + state.direct.length;
    say(`B: news reads before the cut ${n0}, after the restore ${n1}`);
    expect(n1, 'no extra read after the connection came back').toBe(n0);
  } finally { await ctx.close().catch(() => {}); }
});
