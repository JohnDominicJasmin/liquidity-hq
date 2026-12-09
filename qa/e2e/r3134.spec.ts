/* #3134 (QA): the sign-in captcha hint with Cloudflare's public test keys. alwaysfails = interactive (3x...FF) or always-fails (2x...AB), baked into this runner build. Prints [A] lines, shoots the three forms. */
import { test } from '@playwright/test';

test.describe.configure({ timeout: 600_000, retries: 0 });
const log = (t: string) => console.log(`[A] alwaysfails ${t}`);
const clean = (s: string) => s.replace(/\s+/g, ' ').trim();
for (const [w, theme] of [[390, 'dark'], [390, 'light'], [1280, 'dark'], [1280, 'light']] as const) {
  test(`captcha ${w} ${theme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, colorScheme: theme, serviceWorkers: 'block' });
    await ctx.addInitScript(([t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('theme', t); } catch { /* private */ } }, [theme]);
    await ctx.route(/\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
    await ctx.route(/\/auth\/v1\//, (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"stubbed by the test"}' }));
    const page = await ctx.newPage(); page.setDefaultTimeout(8_000);
    for (const [name, url, click] of [['magic-link', '/login', ''], ['password', '/login', 'password'], ['forgot', '/forgot-password', '']] as const) {
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 }).catch(() => {}); await page.waitForTimeout(3_000);
      if (click) { const b = page.locator('body button:visible').filter({ hasText: new RegExp(click, 'i') }).first(); if (await b.count()) await b.click().catch(() => {}); }
      const samples: string[] = [];
      for (const t of [4_000, 6_000, 8_000]) { await page.waitForTimeout(t); const txt = clean(await page.locator('body').innerText().catch(() => '')); samples.push(`${/did not load|couldn.t load|security check/i.test(txt) ? 'RED-LINE' : 'no-red'}|${/tick the box/i.test(txt) ? 'TICK-LINE' : 'no-tick'}`); }
      const hint = clean(await page.locator('[role="alert"], .captcha-stuck, [data-testid*="captcha"]').allInnerTexts().then((a) => a.join(' / ')).catch(() => ''));
      const frames = await page.evaluate(() => ({ iframes: document.querySelectorAll('iframe[src*="challenges.cloudflare.com"]').length, hosts: Array.from(document.querySelectorAll('[id^="cf-turnstile"]')).map((e) => `${e.id}:${Math.round(e.getBoundingClientRect().height)}h`), scroll: document.documentElement.scrollWidth, vw: window.innerWidth }));
      log(`${w} ${theme} ${name}: samples(4s,10s,18s) ${JSON.stringify(samples)}; hint="${hint.slice(0, 160)}"; ${JSON.stringify(frames)}`);
      await page.screenshot({ path: `qa/.shots/a3134-alwaysfails-${name}-${w}-${theme}.png`, timeout: 15_000 }).catch(() => {});
    }
    await ctx.close();
  });
}
