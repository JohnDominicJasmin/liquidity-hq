/* qa a01c28f release checks (QA): wording tag, removed and size-limited addresses, outside links, coin icons, funding, plan panel, request ceiling (last).
 * Signed-in pages read only: writes answered by the test, service worker blocked. Dispatch with base_url = the qa site. */
import { test, expect } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site');
test.describe.configure({ timeout: 600_000, retries: 0, mode: 'default' });
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,DELETE' };
const quiet = async (ctx: import('@playwright/test').BrowserContext) => {
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('blocked by the test')); } catch { /* private */ } });
  await ctx.route(/\/(rest\/v1|api)\//, async (route) => { const r = route.request(); if (['GET', 'HEAD'].includes(r.method()) || /\/rpc\//.test(r.url())) return route.fallback(); return route.fulfill({ status: r.method() === 'OPTIONS' ? 204 : 200, headers: CORS, contentType: 'application/json', body: r.method() === 'OPTIONS' ? '' : '[]' }); });
};

test('the build under test', async ({ request }) => {
  const v = await (await request.get('/api/version')).json(); console.log(`[Q] build ${v.commit} ${v.branch}`);
});

test('wording: a second request with the tag is an empty 304, through the hosting edge', async ({ request }) => {
  for (const locale of ['en', 'ko']) {
    await request.get(`/api/labels?locale=${locale}`);
    const first = await request.get(`/api/labels?locale=${locale}`); const tag = first.headers().etag;
    const size = (await first.body()).length;
    const again = await request.get(`/api/labels?locale=${locale}`, { headers: tag ? { 'if-none-match': tag } : {} });
    console.log(`[Q] labels ${locale}: ${first.status()} ${size} bytes, tag ${tag ? 'present' : 'MISSING'}, with the tag back: ${again.status()} ${(await again.body()).length} bytes`);
    expect.soft(tag, `${locale}: no tag`).toBeTruthy(); expect.soft(again.status()).toBe(304);
  }
});

test('removed payment addresses answer 404; an over-size payment notice answers 413', async ({ request }) => {
  for (const path of ['/api/boomfi/webhook', '/api/lemonsqueezy/webhook', '/api/lemonsqueezy/cancel']) {
    const r = await request.post(path, { data: '{}' }); console.log(`[Q] removed ${path}: ${r.status()}`); expect.soft(r.status(), path).toBe(404);
  }
  const big = await request.post('/api/whop/webhook', { data: 'a'.repeat(1_000_001), headers: { 'content-type': 'application/json' } });
  const small = await request.post('/api/whop/webhook', { data: '{}', headers: { 'content-type': 'application/json' } });
  console.log(`[Q] whop notice over the limit: ${big.status()}; a small unsigned one: ${small.status()}`);
  expect.soft(big.status()).toBe(413); expect.soft(small.status()).not.toBe(413); expect.soft(small.status()).toBeLessThan(500);
});

test('funding history answers', async ({ request }) => {
  for (let i = 1; i <= 2; i++) {
    const start = Date.now(); const r = await request.get('/api/market/funding-rate?limit=200'); const body = await r.json().catch(() => ({}));
    console.log(`[Q] funding call ${i}: ${r.status()} in ${Date.now() - start} ms, ${body.ok}/${body.total} coins, data age ${body.ts ? Math.round((Date.now() - body.ts) / 1000) : '?'} s`);
    expect.soft(r.status()).toBe(200); expect.soft(body.ok).toBeGreaterThan(0);
  }
});

test('a story with a script link is not clickable; a web link is', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' }); await quiet(ctx);
  const row = (id: string, link: string) => ({ dedup_key: id, headline: `QA story ${id} bitcoin etf record inflows`, source: 'Reuters', published_at: new Date(Date.now() - 60_000).toISOString(), severity: 'red', cat: 'crypto', link, image: null });
  await ctx.route(/\/rest\/v1\/lhq_(dev_)?news\b/, (route) => route.fulfill({ status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify([row('qa-bad', 'javascript:alert(1)'), row('qa-good', 'https://example.test/good')]) }));
  const page = await ctx.newPage(); await installPaidAiFence(page);
  for (const path of ['/news', '/dashboard']) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(12_000);
    const m = await page.evaluate(() => ({ script: document.querySelectorAll('a[href^="javascript:" i]').length, good: document.querySelectorAll('a[href="https://example.test/good"]').length, shown: /QA story qa-bad/.test(document.body.innerText) }));
    console.log(`[Q] ${path}: story with a script link on screen ${m.shown}, script links ${m.script}, web link anchors ${m.good}`);
    expect.soft(m.script, path).toBe(0); if (path === '/news') expect.soft(m.good, 'CONTROL: the stubbed stories never drew').toBeGreaterThan(0);
  }
  await ctx.close();
});

test('coin icons draw on Markets and Dashboard', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' }); await quiet(ctx);
  const page = await ctx.newPage(); await installPaidAiFence(page);
  for (const path of ['/markets', '/dashboard']) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(10_000);
    const m = await page.evaluate(() => { const icons = Array.from(document.querySelectorAll('.coin-icon')); return { n: icons.length, broken: icons.filter((i) => i.tagName === 'IMG' && (i as HTMLImageElement).complete && !(i as HTMLImageElement).naturalWidth && (i as HTMLElement).getClientRects().length).length }; });
    console.log(`[Q] ${path}: ${m.n} coin icons, ${m.broken} broken`);
    await page.screenshot({ path: `qa/.shots/qa-icons-${path.slice(1)}.png` });
    expect.soft(m.n).toBeGreaterThan(5); expect.soft(m.broken).toBe(0);
  }
  await ctx.close();
});

test('plan panel and upgrade page for the Pro and the free test account', async ({ browser }) => {
  test.skip(!AUTH_READY, 'no fixtures');
  for (const who of ['a', 'b'] as const) {
    const ctx = await signedInContext(browser, who, { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await quiet(ctx);
    const page = await ctx.newPage(); await installPaidAiFence(page);
    await page.goto('/settings', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(9_000);
    const panel = await page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.split('\n').filter((l) => /\b(plan|pro|free|renew|cancel|subscription|billing|whop)\b/i.test(l)).slice(0, 8).join(' | '));
    console.log(`[Q] settings, account ${who === 'a' ? 'Pro' : 'free'}: ${panel}`);
    await page.goto('/upgrade', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(8_000);
    const up = await page.evaluate(() => ({ url: location.pathname, buttons: Array.from((document.querySelector('main') ?? document.body).querySelectorAll('a,button')).map((e) => ((e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim()).filter((t) => /pro|upgrade|subscribe|checkout|month|year/i.test(t)).slice(0, 6), whop: document.querySelectorAll('a[href*="whop" i], iframe[src*="whop" i]').length }));
    console.log(`[Q] upgrade, account ${who === 'a' ? 'Pro' : 'free'}: ends on ${up.url}, buttons ${JSON.stringify(up.buttons)}, whop links or frames ${up.whop}`);
    await ctx.close();
  }
});

test('request ceiling: past 3000 API requests in a minute the answer is 429 (runs last)', async ({ request }) => {
  let sent = 0; let first429: number | null = null; let retry: string | undefined; const start = Date.now(); const other: Record<number, number> = {};
  while (sent < 3300 && first429 === null && Date.now() - start < 58_000) {
    const batch = await Promise.all(Array.from({ length: 60 }, () => request.get('/api/version')));
    for (const r of batch) { sent++; if (r.status() === 429) { first429 ??= sent; retry ??= r.headers()['retry-after']; } else if (r.status() !== 200) other[r.status()] = (other[r.status()] ?? 0) + 1; }
  }
  console.log(`[Q] ceiling: ${sent} requests in ${((Date.now() - start) / 1000).toFixed(1)} s, first 429 at request ${first429 ?? 'never'}, retry-after ${retry ?? '-'}, other statuses ${JSON.stringify(other)}`);
  if (Date.now() - start < 58_000 || first429 !== null) { expect.soft(first429, 'never refused').not.toBeNull(); expect.soft(first429 ?? 0).toBeGreaterThan(2900); expect.soft(retry).toBe('60'); }
  else console.log('[Q] ceiling: the runner could not send 3000 within a minute, so this run does not test it');
});
