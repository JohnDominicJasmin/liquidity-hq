/* v2026.12.08 owed checks (QA). Production, signed out, nothing typed there: analytics through our own address, redirects, the cookie bar, one footer, and layout shift on
 * Liq and News. The stalled sign-in runs on this ref's runner build (production's form needs a captcha, which a test does not complete). Writes other than analytics are
 * answered by the test. A few test visits will appear in the analytics. */
import { test, expect, type Browser } from '@playwright/test';
import { installPaidAiFence } from './_no-paid-ai';

const PROD = 'https://liquidity-hq.com';
test.describe.configure({ timeout: 600_000, retries: 0 });

async function open(browser: Browser, consent: 'granted' | 'denied' | null, extra: Record<string, unknown> = {}) {
  const ctx = await browser.newContext({ baseURL: PROD, viewport: { width: 1350, height: 900 }, serviceWorkers: 'block', ...extra });
  if (consent) await ctx.addInitScript((c) => { try { localStorage.setItem('lhq_analytics_consent_v1', c); } catch { /* private */ } }, consent);
  await ctx.route(/\/(rest\/v1|auth\/v1|api)\//, async (route) => { if (['GET', 'HEAD', 'OPTIONS'].includes(route.request().method())) return route.fallback(); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); });
  const page = await ctx.newPage(); await installPaidAiFence(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
  page.on('console', (m) => { if (m.type() === 'error' && /hydrat|#418|#423|#425/i.test(m.text())) errors.push(m.text().slice(0, 120)); });
  return { ctx, page, errors };
}

test('analytics goes through our own address, and only with consent', async ({ browser }) => {
  for (const consent of ['granted', 'denied'] as const) {
    const { ctx, page, errors } = await open(browser, consent);
    const own: string[] = []; const direct: string[] = []; const bad: string[] = [];
    page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/ingest')) own.push(`${r.method()} ${u.pathname}`); else if (/posthog\.com$/.test(u.hostname)) direct.push(u.hostname + u.pathname); });
    page.on('response', (r) => { if (new URL(r.url()).pathname.startsWith('/ingest') && r.status() >= 400) bad.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await page.goto('/about', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(8_000);
    await page.goto('/faq', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(10_000);
    console.log(`[PR] consent ${consent}: ${own.length} requests to /ingest (${[...new Set(own)].slice(0, 6).join(', ')}), ${direct.length} straight to the analytics host, errors from /ingest ${JSON.stringify(bad)}, page errors ${JSON.stringify(errors)}`);
    if (consent === 'granted') { expect.soft(own.length, 'no analytics request through /ingest').toBeGreaterThan(0); expect.soft(own.some((p) => /\/(e|i|capture|batch)\b/.test(p)), 'no event was posted').toBe(true); }
    else expect.soft(own, 'analytics requests after declining').toEqual([]);
    expect.soft(direct).toEqual([]); expect.soft(bad).toEqual([]); expect.soft(errors).toEqual([]);
    await ctx.close();
  }
});

test('redirects keep their address', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'denied');
  for (const [from, want] of [['/about/', '/about'], ['/arena/?coin=eth', '/arena?coin=eth']] as const) {
    await page.goto(from, { waitUntil: 'domcontentloaded', timeout: 150_000 });
    const u = new URL(page.url()); console.log(`[PR] ${from} ends at ${u.pathname}${u.search}`);
    expect.soft(`${u.pathname}${u.search}`).toBe(want);
  }
  await ctx.close();
});

test('cookie bar: there with the page, stays away after a choice, in the page language', async ({ browser }) => {
  for (const path of ['/', '/ru', '/ko', '/zh']) {
    const { ctx, page, errors } = await open(browser, null);
    await page.addInitScript(() => { const w = window as unknown as { __bar: number | null }; w.__bar = null; new MutationObserver((_m, o) => { if (document.querySelector('.consent-accept')) { w.__bar = performance.now(); o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
    await page.goto(path, { waitUntil: 'load', timeout: 150_000 }); await page.waitForTimeout(5_000);
    const m = await page.evaluate(() => ({ bar: (window as unknown as { __bar: number | null }).__bar, paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null, words: (document.querySelector('.consent-accept') as HTMLElement | null)?.innerText ?? null }));
    console.log(`[PR] bar on ${path}: appeared at ${m.bar === null ? 'never' : Math.round(m.bar)} ms, first paint ${m.paint === null ? '?' : Math.round(m.paint)} ms, accept button "${m.words}", errors ${JSON.stringify(errors)}`);
    expect.soft(m.words, `${path}: no cookie bar on a first visit`).not.toBeNull(); expect.soft(errors).toEqual([]);
    await page.locator('.consent-btn:not(.consent-accept)').first().click({ timeout: 20_000 });
    await page.reload({ waitUntil: 'load' }); await page.waitForTimeout(3_000);
    const again = await page.evaluate(() => (window as unknown as { __bar: number | null }).__bar);
    console.log(`[PR] bar on ${path} after Decline and reload: ${again === null ? 'never shown' : 'SHOWN at ' + Math.round(again) + ' ms'}`);
    expect.soft(again).toBeNull();
    await ctx.close();
  }
});

test('one footer per page', async ({ browser }) => {
  const { ctx, page } = await open(browser, 'denied');
  for (const path of ['/', '/ko', '/zh', '/ru', '/about', '/faq', '/dashboard', '/news', '/liq', '/privacy', '/terms']) {
    await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(3_500);
    const n = await page.evaluate(() => Array.from(document.querySelectorAll('footer')).filter((f) => { const r = f.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).length);
    console.log(`[PR] footers on ${path}: ${n}`);
    expect.soft(n, path).toBeLessThanOrEqual(1);
  }
  await ctx.close();
});

for (const path of ['/liq', '/news']) for (const width of [390, 1350] as const) {
  test(`layout shift ${path} ${width}`, async ({ browser }) => {
    const shifts: number[] = [];
    for (let load = 0; load < 3; load++) {
      const { ctx, page } = await open(browser, 'denied', { viewport: { width, height: width === 390 ? 844 : 900 }, ...(width === 390 ? { isMobile: true, hasTouch: true } : {}) });
      await page.addInitScript(() => { const w = window as unknown as { __cls: number }; w.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 95_000 });
      await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(20_000);
      shifts.push(Number((await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toFixed(3)));
      await ctx.close();
    }
    console.log(`[PR] layout shift ${path} ${width}: ${shifts.join(', ')} (limit 0.1)`);
    expect.soft(Math.max(...shifts)).toBeLessThanOrEqual(0.1);
  });
}

test('stalled sign-in on the runner build: a message after about 15 s and the form works again', async ({ browser }) => {
  const ctx = await browser.newContext({ serviceWorkers: 'block' });
  await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  let asked = 0;
  await ctx.route(/\/auth\/v1\//, async () => { asked++; /* never answered, never sent */ });
  const page = await ctx.newPage();
  await page.goto('/login', { waitUntil: 'domcontentloaded', timeout: 150_000 }); await page.waitForTimeout(3_000);
  await page.locator('#magic-email').fill('qa-nobody@example.test');
  const button = page.locator('form:has(#magic-email) button[type="submit"]');
  const start = Date.now(); await button.click({ timeout: 20_000 });
  await page.getByTestId('login-error').first().waitFor({ state: 'visible', timeout: 40_000 });
  const took = (Date.now() - start) / 1000;
  const text = await page.getByTestId('login-error').first().innerText();
  console.log(`[PR] stalled sign-in (runner build): ${asked} auth request(s) held, message after ${took.toFixed(1)} s: "${text}", button enabled ${await button.isEnabled()}`);
  expect.soft(asked).toBeGreaterThan(0); expect.soft(took).toBeGreaterThan(12); expect.soft(took).toBeLessThan(25);
  expect.soft(await button.isEnabled()).toBe(true);
  await ctx.close();
});
