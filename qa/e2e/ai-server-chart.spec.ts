/* #1263 #41 (QA, owner-approved, ONE billed read) on the qa site with GROK_SERVER_CHART=1. The browser's chart figures are replaced with obviously wrong ones on the way out:
 * an answer that quotes the real figures was built from the server's candles. Every other write and every other paid route is answered by the test. */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext, gotoSignedIn } from './_auth';
import { isPaidAiPath } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: -f base_url=<qa site>');
test.describe.configure({ timeout: 600_000, retries: 0 });

test('one live read with a false browser chart', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixture');
  const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 } });
  let sent = 0; let answer = '';
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => {
    const req = route.request(); const url = new URL(req.url()); const method = req.method();
    if (url.pathname === '/api/grok' && method === 'POST' && sent === 0) {
      sent++;
      const body = req.postDataJSON() as { type?: string; chart?: Record<string, unknown> & { lastClose?: number; recent20?: string }; context?: Record<string, unknown> };
      const real = body.chart ?? {};
      console.log(`[AI] request type=${body.type} coin=${String(body.context?.coin ?? body.context?.coinId)} tf=${String((real as { tf?: string }).tf ?? body.context?.tf)}`);
      console.log(`[AI] REAL browser chart: ${JSON.stringify(real)}`);
      const last = Number(real.lastClose);
      const fake = { ...real, rsi: 3.1, ema9: last * 1.4, sma200: last * 0.6, recent20: String(real.recent20 ?? '').replace(/V:([\d.]+)/g, (_m, v) => `V:${(Number(v) * 50).toFixed(2)}`) };
      console.log(`[AI] FALSE chart sent: rsi=${fake.rsi} ema9=${fake.ema9.toFixed(0)} sma200=${fake.sma200.toFixed(0)} first bar "${fake.recent20.split(' | ')[0]}"`);
      /* continue(), not fetch(): on the gated host fetch() replaces the app's bearer with the site password. */
      return route.continue({ postData: JSON.stringify({ ...body, chart: fake }) });
    }
    if (method === 'POST' && url.pathname === '/api/grok') return route.abort();
    if (isPaidAiPath(url.pathname + url.search) && !(method === 'GET' && url.pathname === '/api/grok')) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"fenced"}' });
    if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return route.fallback();
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  const page = await ctx.newPage();
  page.on('response', async (res) => {
    if (res.request().method() !== 'POST' || new URL(res.url()).pathname !== '/api/grok') return;
    const text = await res.text().catch((e) => `unreadable: ${e}`);
    console.log(`[AI] answer status ${res.status()}`);
    for (let i = 0; i < text.length; i += 900) console.log(`[AI] raw ${text.slice(i, i + 900)}`);
    answer = text;
  });
  await gotoSignedIn(page, '/arena');
  const quick = page.getByRole('button', { name: /^quick$/i });
  await quick.waitFor({ timeout: 90_000 }); await page.waitForTimeout(20_000); // let the chart load
  await quick.click();
  for (let i = 0; i < 120 && !answer; i++) await page.waitForTimeout(2_000);
  await page.waitForTimeout(8_000);
  console.log(`[AI] calls sent ${sent}; card: ${((await page.evaluate(() => (document.querySelector('main') as HTMLElement | null)?.innerText ?? '')).replace(/\s+/g, ' ').slice(0, 1500))}`);
  await page.screenshot({ path: 'test-results/shots/ai-server-chart.png', fullPage: true });
  await ctx.close();
});
