/* ROW 356 (release line "The News page and the AI read's data come back by themselves when you are back online"): the News page's read of /api/news/recent fails; the quiet retries (4 s, then 12 s) are spent; then the browser says "online" and the page reads AGAIN AT ONCE, without a reload and without waiting for a timer. Signed out, local stack, the only thing replaced is that one request (refused while the test says the network is down, then let through to the real route). Measures: the requests seen (initial + 2 quiet retries, none by itself afterwards), the wake: a new request within 3 s of the online event, and the page's main text before and after (printed). Dispatch-only. */
import { test, expect } from '@playwright/test';
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
test('N. News: the read fails, the quiet retries are spent, the browser comes back online: a new read at once', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); let down = true; const seen: number[] = []; const t0 = Date.now();
  /* the page falls back to a direct read of the news table when our own route cannot answer (#1651): while the network is 'down' that read is refused too, else the read is not a failed read and there is nothing to wake */
  const directReads: number[] = []; await page.route(/\/rest\/v1\/[a-z_]*news[a-z_]*\?/, async (r) => { directReads.push(Math.round((Date.now() - t0) / 1000)); if (down) return r.abort('internetdisconnected'); return r.fallback(); });
  await page.route(/\/api\/news\/recent/, async (r) => { seen.push(Math.round((Date.now() - t0) / 1000)); if (down) return r.abort('internetdisconnected'); return r.fallback(); });
  const text = async () => ((await page.evaluate(() => (document.querySelector('main') as HTMLElement | null)?.innerText ?? document.body.innerText)) || '').replace(/\s+/g, ' ').slice(0, 220);
  try {
    await page.goto('/news', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(34_000);   // initial read + the 4 s and the 12 s retries are spent
    const before = await text(); const nBefore = seen.length; console.log(`[NEWS] while down: reads at seconds ${JSON.stringify(seen)}, direct table reads ${JSON.stringify(directReads)}; page says ${JSON.stringify(before)}`);
    await page.waitForTimeout(20_000); console.log(`[NEWS] 20 s later, still down: ${seen.length - nBefore} more reads (none expected: the quiet retries are spent)`); expect(seen.length - nBefore, 'no read by itself after the retries are spent').toBe(0);
    down = false; const tOnline = Date.now(); const nNow = seen.length; await page.evaluate(() => window.dispatchEvent(new Event('online')));
    let woke = -1; for (let i = 0; i < 30; i++) { await page.waitForTimeout(100); if (seen.length > nNow) { woke = Date.now() - tOnline; break; } }
    await page.waitForTimeout(4000); const after = await text(); console.log(`[NEWS] online event: a new read ${woke >= 0 ? 'came after ' + woke + ' ms' : 'DID NOT COME within 3 s'}; page says ${JSON.stringify(after)}`);
    expect(woke, 'a new read within 3 s of the online event').toBeGreaterThanOrEqual(0); expect(woke).toBeLessThan(3000);
  } finally { await ctx.close().catch(() => undefined); }
});
