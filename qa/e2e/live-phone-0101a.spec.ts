import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';

/* LIVE CHECK, v2027.01.01 (PM, 1 Jan): the public pages at phone width, signed out, dark and light. READ ONLY: page loads (GET) on the live site, nothing typed, nothing sent, analytics blocked. Each cell saves a full-page picture into qa/pictures, attaches it to the report, and prints the page width against 390 (sideways scroll) and the first heading. Dispatch-only, run with a base_url. */
test.describe.configure({ retries: 0, timeout: 300_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the window is set here'); });
const DIR = 'qa/pictures'; mkdirSync(DIR, { recursive: true });
const BLOCK = /(posthog|google-analytics|googletagmanager|doubleclick|facebook|sentry|hotjar|clarity\.ms)/i;
const PAGES: Array<[string, string]> = [['/', 'home'], ['/upgrade', 'upgrade'], ['/login', 'login'], ['/refund', 'refund'], ['/changelog', 'changelog']];
for (const [path, name] of PAGES) for (const theme of ['dark', 'light'] as const) test(`live ${name} 390 ${theme}`, async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: baseURL!, colorScheme: theme, hasTouch: true, isMobile: true });
  await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [theme] as [string]);
  await ctx.route('**/*', (route) => { const u = new URL(route.request().url()); return BLOCK.test(u.hostname) ? route.abort() : route.continue(); });
  const page = await ctx.newPage();
  try {
    const res = await page.goto(path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(6000);
    const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h1: (document.querySelector('h1')?.textContent ?? '').trim().slice(0, 80), url: location.pathname, chip: document.querySelector('[data-testid="feed-status"]')?.textContent ?? null }));
    const p = `${DIR}/live-${name}-${theme}-390.png`; const buf = await page.screenshot({ fullPage: true, path: p });
    await test.info().attach(`live-${name}-${theme}-390`, { body: buf, contentType: 'image/png' });
    console.log(`[LIVEPHONE] ${path} ${theme}: status ${res?.status()}, ended on ${m.url}, scrollWidth ${m.sw} against ${m.cw} (window 390), h1 "${m.h1}", feed chip ${JSON.stringify(m.chip)}, picture ${p}`);
    expect(res?.status(), `${path} status`).toBe(200); expect(m.sw, `${path} ${theme}: the page is wider than the window (sideways scroll)`).toBeLessThanOrEqual(390);
  } finally { await ctx.close(); }
});
