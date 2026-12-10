/* Liq layer pictures (QA): the Liquidation map page and the Arena chart with the Liq layer on, BTC, 390 and 1280, dark and light. SIDE = which build. Throwaway. Files: qa/.shots/liq-<side>-<page>-<w>-<theme>.png */
import { test } from '@playwright/test';
import { AUTH_READY, signedInContext } from './_auth';
import { installSyntheticSocket } from './_fixtures';
const SIDE: string = 'c3247';
const Q = (s: string) => console.log('[Q] ' + s);
const flat = (s: string, n = 500) => s.replace(/\s+/g, ' ').trim().slice(0, n);
test.describe.configure({ timeout: 900_000, retries: 0 });
test.skip(!AUTH_READY, 'no fixtures');
for (const width of [390, 1280]) for (const theme of ['dark', 'light'] as const) {
  test(`liq ${SIDE} ${width} ${theme}`, async ({ browser }) => {
    const ctx = await signedInContext(browser, 'a', { viewport: { width, height: width >= 768 ? 900 : 844 }, theme });
    await ctx.addInitScript(() => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', 'en'); if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('qa')); } catch { /* */ } });
    await ctx.route(/whop\.com|posthog|sentry|\/(ingest|monitoring)(\/|\?|$)/, (r) => r.abort());
    const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST', 'access-control-expose-headers': 'content-range' };
    /* Synthetic BTC liquidations around 69.7k (the stored table the Arena layer reads: 24 h events, and the bucket function for 3 and 7 day looks). Deterministic. */
    const levels: number[] = []; for (let p = 63000; p <= 76000; p += 250) levels.push(p);
    const usdAt = (i: number) => 40_000 + ((i * 7919) % 23) * 120_000 + (i % 11 === 0 ? 2_400_000 : 0);
    await ctx.route((u) => u.pathname.includes("/rest/v1/") && u.pathname.includes("liq_events"), (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS, body: '' }) : r.fulfill({ status: 200, contentType: 'application/json', headers: { ...CORS, 'content-range': '0-0/1' }, body: JSON.stringify(levels.map((p, i) => ({ coin: 'BTC', side: p < 69700 ? 'LONG' : 'SHORT', usd: usdAt(i), price: p, source: i % 2 ? 'BN' : 'BB', ts: Date.now() - (i * 977_000) % 82_000_000, per_token: true }))) }));
    await ctx.route((u) => u.pathname.includes("/rest/v1/rpc/") && u.pathname.includes("liq_buckets"), (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 204, headers: CORS, body: '' }) : r.fulfill({ status: 200, contentType: 'application/json', headers: CORS, body: JSON.stringify(levels.map((p, i) => ({ coin: 'BTC', source: i % 2 ? 'BN' : 'BB', price: p, long_usd: p < 69700 ? usdAt(i) * 3 : 0, short_usd: p >= 69700 ? usdAt(i) * 3 : 0, per_token: true }))) }));
    const page = await ctx.newPage(); page.setDefaultTimeout(8_000); await installSyntheticSocket(page);
    const tag = `${SIDE} ${width} ${theme}`;
    await page.goto('/liq', { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(14_000);
    Q(`${tag} /liq text: ${flat(await page.locator('main, body').first().innerText().catch(() => ''), 700)}`);
    Q(`${tag} /liq scrollWidth ${await page.evaluate(() => document.documentElement.scrollWidth)} of ${width}`);
    await page.screenshot({ path: `qa/.shots/liq-${SIDE}-liqpage-${width}-${theme}.png`, fullPage: false, timeout: 25_000 }).catch(() => Q(tag + ' liqpage shot failed'));
    for (const tf of ['1h', '4h']) {
      await page.goto(`/arena?coin=btc&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 }); await page.waitForTimeout(16_000);
      const sw = page.getByRole('switch', { name: /liq/i }).first();
      if (await sw.count()) { Q(`${tag} arena ${tf} rail switch checked ${await sw.getAttribute('aria-checked')} disabled ${await sw.isDisabled().catch(() => '?')}`); if ((await sw.getAttribute('aria-checked')) !== 'true' && !(await sw.isDisabled().catch(() => true))) await sw.click({ timeout: 6_000 }).catch(() => Q(tag + ' rail click failed')); await page.waitForTimeout(4_000); } else Q(`${tag} arena ${tf}: no Liq switch`);
      const btn = page.getByRole('button', { name: /^Liq/ }).first();
      const has = await btn.count();
      if (!has) { Q(`${tag} arena ${tf}: no chart Liq button`); } else {
        Q(`${tag} arena ${tf} button text "${flat(await btn.innerText().catch(() => ''), 80)}" title "${flat((await btn.getAttribute('title').catch(() => '')) ?? '', 260)}" pressed ${await btn.getAttribute('aria-pressed').catch(() => '?')}`);
        if ((await btn.getAttribute('aria-pressed').catch(() => 'false')) !== 'true') await btn.click({ timeout: 6_000 }).catch(() => Q(tag + ' click failed'));
        await page.waitForTimeout(5_000);
      }
      await page.screenshot({ path: `qa/.shots/liq-${SIDE}-arena${tf}-${width}-${theme}.png`, fullPage: false, timeout: 25_000 }).catch(() => Q(tag + ' arena shot failed'));
    }
    await ctx.close();
  });
}
