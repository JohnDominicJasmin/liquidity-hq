/* Liq layer pictures (QA): the Liquidation map page and the Arena chart with the Liq layer on, BTC, 390 and 1280, dark and light. SIDE = which build. Throwaway. Files: qa/.shots/liq-<side>-<page>-<w>-<theme>.png */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { installSyntheticSocket } from './_fixtures';
const SIDE: string = 'b3246';
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 500) => s.replace(/\s+/g, ' ').trim().slice(0, n);
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
for (const width of [390, 1280]) for (const theme of ['dark', 'light'] as const) {
  test(`liq ${SIDE} ${width} ${theme}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width >= 768 ? 900 : 844 }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* */ } });
    await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
    const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
    const tag = `${SIDE} ${width} ${theme}`;
    await page.goto('/liq', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(14_000);
    Q(`${tag} /liq text: ${flat(await page.locator('main, body').first().innerText().catch(() => ''), 700)}`);
    Q(`${tag} /liq scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)} of ${width}`);
    await page.screenshot({ path: `qa/.shots/liq-${SIDE}-liqpage-${width}-${theme}.png`, fullPage: false, timeout: 25_000 }).catch(() => Q(tag + ' liqpage shot failed'));
    for (const tf of ['1h', '4h']) {
      await page.goto(`/arena?coin=btc&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(16_000);
      const btn = page.getByRole('button', { name: /^Liq/ }).first();
      const has = await btn.count();
      if (!has) { Q(`${tag} arena ${tf}: no Liq button`); } else {
        Q(`${tag} arena ${tf} button text "${flat(await btn.innerText().catch(() => ''), 80)}" title "${flat((await btn.getAttribute('title').catch(() => '')) ?? '', 260)}" pressed ${await btn.getAttribute('aria-pressed').catch(() => '?')}`);
        if ((await btn.getAttribute('aria-pressed').catch(() => 'false')) !== 'true') await btn.click({ timeout: 6_000 }).catch(() => Q(tag + ' click failed'));
        await page.waitForTimeout(5_000);
      }
      await page.screenshot({ path: `qa/.shots/liq-${SIDE}-arena${tf}-${width}-${theme}.png`, fullPage: false, timeout: 25_000 }).catch(() => Q(tag + ' arena shot failed'));
    }
    await ctx.close();
  });
}
