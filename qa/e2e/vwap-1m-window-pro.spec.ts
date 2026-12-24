/* THE 1-MINUTE VWAP READS BACK TO 00:00 UTC, AS PRO (PM 2026-12-24/25: the signed-out live run could not show it, because a signed-out or Free visitor is moved from 1m to 30m once the plan is known: GATED_TFS 1m 5m 15m).
 * Runner build of the ref (the real exchanges are asked, as on the live site), signed in as the Pro fixture A: BTC and HYPE at /arena?tf=1m, the VWAP reclaim strategy picked in the page, every 1m candle request recorded, and the timeframe the page shows printed.
 *   [VWAPPRO] <coin>: {pageTf, urlTf, requests}  and  [VWAPPRO] signedout: {...}
 *   P1 (after 16:40 UTC) a Bybit request with start = today's 00:00 UTC, limit 500, end = start + 500 minutes - 1 ms; a second load a minute later asks the byte-identical request; BEFORE 16:40 UTC the first 1000 reach midnight and this is only printed
 *   P2 the page still shows 1m for Pro after VWAP is picked
 *   S1 signed out: the page moves from 1m to 30m (the plan rule), and no 1m request follows the pick
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=vwap-1m-window-pro -f project=desktop */
import { test, expect, type Page } from '@playwright/test';
import { signedInContext, gotoSignedIn, AUTH_READY, AUTH_SKIP_REASON } from './_auth';
import { installPaidAiFence } from './_no-paid-ai';

test.skip(!AUTH_READY, AUTH_SKIP_REASON);
test.describe.configure({ retries: 0 });
const DAY = 86_400_000, MIN = 60_000;
const param = (u: string, k: string) => new URL(u, 'https://x').searchParams.get(k);
const is1m = (u: string) => /kline|candlestick|candles/i.test(u) && /(interval=1(m)?\b|interval=1&|1m)/i.test(u);

async function pickVwap(page: Page, coin: string, tf: string) {
  const urls: Array<{ t: number; u: string }> = []; const t0 = Date.now();
  page.on('request', (r) => { const u = decodeURIComponent(r.url()); if (is1m(u)) urls.push({ t: Date.now() - t0, u }); });
  await page.goto(`/arena?coin=${coin}&tf=${tf}`, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.locator('.arena-ws, .arena-term-wrap').first().waitFor({ state: 'attached', timeout: 60_000 });
  await page.waitForTimeout(6000);
  const pick = page.locator('[data-arena-part="strategy-picker"] [data-arena-strategy="vwap_reclaim"]').first();
  await expect(pick, 'the VWAP reclaim chip is not in the strategy picker').toBeVisible({ timeout: 30_000 });
  const pickAt = Date.now() - t0; await pick.click({ timeout: 10_000 }); await page.waitForTimeout(10_000);
  const shown = await page.evaluate(() => ({ url: location.search, on: Array.from(document.querySelectorAll('[data-arena-part="chart-controls"] .klc-tool-btn.on')).map((e) => (e.textContent ?? '').trim()), strategy: document.querySelector('[data-arena-part="chart"]')?.getAttribute('data-strategy') ?? null }));
  return { urls, pickAt, shown, pressed: await pick.getAttribute('aria-pressed') };
}

for (const coin of ['btc', 'hype']) {
  test(`P1/P2 Pro: the 1m VWAP window reaches 00:00 UTC: ${coin}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const now = Date.now(), midnight = Math.floor(now / DAY) * DAY, minutes = Math.ceil((now - midnight) / MIN);
    const once = async () => { const ctx = await signedInContext(browser, 'a', { viewport: { width: 1280, height: 900 }, theme: 'dark' }); await ctx.addInitScript(() => { try { localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }); const page = await ctx.newPage(); await installPaidAiFence(page); try { await gotoSignedIn(page, '/arena?coin=' + coin + '&tf=1m'); return await pickVwap(page, coin, '1m'); } finally { await ctx.close().catch(() => {}); } };
    const a = await once();
    const short = (u: string) => u.replace(/^https?:\/\/[^/]+/, '').replace(/&(symbol|category)=[^&]*/g, '').slice(0, 150);
    console.log(`[VWAPPRO] ${coin}: ${JSON.stringify({ utcNow: new Date(now).toISOString(), minutesSinceMidnight: minutes, picked: a.pressed, shown: a.shown, pickedAtMs: a.pickAt, requests: [...new Set(a.urls.map((x) => `${x.t > a.pickAt ? 'AFTER-PICK ' : 'before-pick '}${short(x.u)}`))].slice(0, 16) })}`);
    expect(a.pressed, 'VWAP reclaim was not picked').toBe('true');
    expect(a.shown.on.some((x) => x === '1m'), `the page does not show 1m for Pro after the pick (shows ${JSON.stringify(a.shown.on)}, ${a.shown.url})`).toBe(true);
    const win = a.urls.filter((x) => /bybit/i.test(x.u) && param(x.u, 'start') !== null);
    if (minutes > 1000) {
      expect(win.length, `no Bybit day-window request (start/limit) after ${minutes} minutes of the day: the first 1000 candles do not reach 00:00 UTC; requests: ${a.urls.map((x) => short(x.u)).join(' | ')}`).toBeGreaterThan(0);
      const u = win[0].u; expect(param(u, 'start'), 'the Bybit window does not start at today\'s 00:00 UTC').toBe(String(midnight)); expect(param(u, 'limit')).toBe('500'); expect(param(u, 'end')).toBe(String(midnight + 500 * MIN - 1));
      await new Promise((r) => setTimeout(r, 62_000));
      const b = (await once()).urls.filter((x) => /bybit/i.test(x.u) && param(x.u, 'start') !== null);
      expect(b.length ? b[0].u : null, 'a minute later the second page is not the byte-identical request').toBe(u);
    } else console.log(`[VWAPPRO] ${coin}: before 16:40 UTC (${minutes} minutes since midnight): the first 1000 candles reach midnight on their own; printed only`);
  });
}

test('S1 signed out: the page moves from 1m to 30m (the plan rule) and no 1m request follows the pick', async ({ browser }) => {
  test.setTimeout(200_000);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
  await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } });
  const page = await ctx.newPage();
  try {
    const a = await pickVwap(page, 'btc', '1m'); const short = (u: string) => u.replace(/^https?:\/\/[^/]+/, '').slice(0, 120);
    console.log(`[VWAPPRO] signedout: ${JSON.stringify({ shown: a.shown, pickedAtMs: a.pickAt, requests: [...new Set(a.urls.map((x) => `${x.t > a.pickAt ? 'AFTER-PICK ' : 'before-pick '}${short(x.u)}`))].slice(0, 12) })}`);
    expect(a.shown.on.some((x) => x === '30m') || /tf=30m/.test(a.shown.url), `a signed-out visitor is not moved to 30m (page shows ${JSON.stringify(a.shown.on)} ${a.shown.url})`).toBe(true);
    expect(a.urls.filter((x) => x.t > a.pickAt).length, 'a 1m candle request was made after VWAP was picked on a signed-out page').toBe(0);
  } finally { await ctx.close().catch(() => {}); }
});
