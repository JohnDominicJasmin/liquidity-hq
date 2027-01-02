/* THE LIVE DOT FOLLOWS THE FEED (Dev's branch fix/chart-live-dot-and-short-history, PM 2 Jan 2027): "the live dot goes off when the server feed fails". Every market socket is refused, so the chart runs on its last-resort feed (our server's 1-minute candles every 15 s); the test answers that one request and nothing else:
 *   D1  GOOD answers: the dot is live (class live, aria-label "Live") within 90 s            (CONTROL: the dot can be live in this set-up)
 *   D2  the answers turn BAD (HTTP 500) while the dot is live: after about 30 s (two steps) the dot is no longer live and says "connecting"; it never stays "live" on an old price
 *   D3  the answers are GOOD again: the next good step makes the dot live again
 * The dot is .klc-ws-dot (class live / err, aria-label from CHART_FEED_LIVE / CHART_FEED_CONNECTING). Red on the code before the fix: D2 (it stayed live). Local build on the runner; the sockets and that one request are the only things the test replaces. */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.skip(!(process.env.QA_SWEEP || /Local database e2e/i.test(process.env.GITHUB_WORKFLOW ?? '') || process.env.E2E_BASE_URL), 'dispatch-only: runs in the local-database workflow');
test.describe.configure({ retries: 0, timeout: 900_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough'); });
const say = (s: string) => console.log(`[DOT] ${s}`);
const dot = async (page: Page) => page.evaluate(() => { const e = document.querySelector('.klc-ws-dot'); return e ? { cls: e.className, label: e.getAttribute('aria-label') ?? '' } : null; });
const isLive = (d: { cls: string } | null) => !!d && /\blive\b/.test(d.cls);

test('D1-D3. the live dot goes off when the server feed fails and comes back with it', async ({ browser }) => {
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); } catch { /* private */ } });
  const page = await ctx.newPage(); await installPaidAiFence(page); let mode: 'good' | 'bad' = 'good'; let asked = 0, answeredBad = 0;
  await page.routeWebSocket(/.*/, (ws) => { void ws.close(); });
  await page.route(/\/api\/market\/klines\?[^#]*source=binance-futures[^#]*interval=1m[^#]*limit=2(&|$)/, async (r) => {
    asked += 1; if (mode === 'bad') { answeredBad += 1; return r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"stand-in"}' }); }
    const t = Math.floor(Date.now() / 60_000) * 60_000; const row = (ts: number) => [ts, 47000, 47010, 46990, 47005, 12.5];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([row(t - 60_000), row(t)]) });
  });
  const problems: string[] = [];
  try {
    await gotoSignedIn(page, '/arena?coin=btc&tf=1h');
    /* D1 */ let live = false; for (let i = 0; i < 45 && !live; i++) { await page.waitForTimeout(2000); live = isLive(await dot(page)); } const d1 = await dot(page); say(`D1 good answers: dot ${JSON.stringify(d1)}, asked ${asked} times`);
    expect(live, `CONTROL D1: the dot is live on good answers (asked ${asked}, dot ${JSON.stringify(d1)})`).toBe(true);
    /* D2 */ mode = 'bad'; const badFrom = Date.now(); let wentOff = -1; for (let i = 0; i < 40; i++) { await page.waitForTimeout(2000); if (!isLive(await dot(page))) { wentOff = Math.round((Date.now() - badFrom) / 1000); break; } }
    const d2 = await dot(page); say(`D2 answers failing (${answeredBad} refused so far): the dot went off after ${wentOff} s; dot now ${JSON.stringify(d2)}`);
    if (wentOff < 0) problems.push('D2: the dot stayed live for 80 s of failing answers'); else if (wentOff > 60) problems.push(`D2: the dot went off only after ${wentOff} s (two steps are about 30 s)`); if (d2 && !/connecting/i.test(d2.label)) problems.push(`D2: the label is ${JSON.stringify(d2.label)}, wanted the connecting text`);
    /* D3 */ mode = 'good'; let back = false; for (let i = 0; i < 25 && !back; i++) { await page.waitForTimeout(2000); back = isLive(await dot(page)); } say(`D3 good again: dot live ${back}`); if (!back) problems.push('D3: the dot did not come back after a good answer');
  } finally { await ctx.close().catch(() => undefined); }
  expect(problems, problems.join('\n')).toEqual([]);
});
